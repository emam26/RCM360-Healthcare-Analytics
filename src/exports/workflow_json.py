"""Export PostgreSQL encounter-to-submission summaries after source reconciliation."""

import argparse
import json
import os
import sys
from collections import defaultdict
from pathlib import Path

import psycopg
from psycopg.rows import dict_row

from dashboard.model import CLAIM_FIELDS, parse_claims, read_json
from dashboard.workflow import claims_digest, parse_workflow
from src.etl.load_postgres import verify_loaded_snapshot
from src.etl.source import SOURCE_SHA256, TABLE_COLUMNS, read_snapshot
from src.exports.reconcile import source_claims

ROOT = Path(__file__).resolve().parents[2]
WORKFLOW_SQL = """
WITH linked AS (
    SELECT c.encounter_type,
           extract(epoch FROM (c.submitted_at - e.admit_at))::bigint AS seconds,
           c.submitted_at < e.discharge_at AS before_discharge
    FROM rcm360.claim_analytics AS c
    JOIN rcm360.encounters AS e USING (encounter_id)
)
SELECT encounter_type,
       count(*) AS claim_count,
       count(*) FILTER (WHERE before_discharge) AS submitted_before_discharge,
       percentile_disc(0.50) WITHIN GROUP (ORDER BY seconds) AS p50_seconds,
       percentile_disc(0.90) WITHIN GROUP (ORDER BY seconds) AS p90_seconds
FROM linked
GROUP BY encounter_type
ORDER BY encounter_type
"""


def source_workflow(snapshot: dict, expected_claims: dict) -> list[dict]:
    """Independently compute exact durations and discrete ranks from the pinned source."""
    encounter_fields = TABLE_COLUMNS["encounters"]
    admitted = encounter_fields.index("admit_at")
    discharged = encounter_fields.index("discharge_at")
    encounter_times = {row[0]: (row[admitted], row[discharged]) for row in snapshot["encounters"]}
    durations = defaultdict(list)
    before_discharge = defaultdict(int)
    for claim in expected_claims.values():
        admit, discharge = encounter_times[claim["encounter_id"]]
        submitted = claim["submitted_at"]
        elapsed = submitted - admit
        kind = claim["encounter_type"]
        durations[kind].append(elapsed.days * 86400 + elapsed.seconds)
        before_discharge[kind] += submitted < discharge

    groups = []
    for kind, values in sorted(durations.items()):
        values.sort()
        count = len(values)
        groups.append({
            "encounter_type": kind,
            "claim_count": count,
            "submitted_before_discharge": before_discharge[kind],
            "p50_seconds": values[(count + 1) // 2 - 1],
            "p90_seconds": values[(9 * count + 9) // 10 - 1],
        })
    return groups


def export_workflow(database_url: str, raw_dir: Path, claims_path: Path, output: Path) -> list[dict]:
    snapshot = read_snapshot(raw_dir)
    source = source_claims(snapshot)
    claims_payload = read_json(claims_path)
    meta, claims = parse_claims(claims_payload)
    if meta.source_sha256 != SOURCE_SHA256 or set(source) != {claim.claim_id for claim in claims}:
        raise ValueError("The claims export does not match the pinned source keys and provenance.")
    for claim in claims:
        if any(getattr(claim, name) != source[claim.claim_id][name] for name in CLAIM_FIELDS):
            raise ValueError("A public claim record differs from the pinned source.")

    expected = source_workflow(snapshot, source)
    dsn = database_url.replace("postgresql+psycopg://", "postgresql://", 1)
    with psycopg.connect(dsn) as connection:
        connection.execute("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY")
        with connection.cursor() as cursor:
            verify_loaded_snapshot(cursor, snapshot)
        with connection.cursor(row_factory=dict_row) as cursor:
            groups = cursor.execute(WORKFLOW_SQL).fetchall()
    if groups != expected:
        raise ValueError("PostgreSQL workflow groups differ from the independently computed source values.")

    payload = {
        "schema_version": 1,
        "source_sha256": SOURCE_SHA256,
        "claims_sha256": claims_digest(claims_payload),
        "groups": groups,
    }
    parse_workflow(payload, claims_payload, claims)
    output.write_text(json.dumps(payload, indent=2) + "\n", encoding="utf-8", newline="\n")
    return groups


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--raw-dir", type=Path, default=ROOT / "data" / "raw")
    parser.add_argument("--claims", type=Path, default=ROOT / "dashboard" / "data" / "claims.json")
    parser.add_argument("--output", type=Path, default=ROOT / "dashboard" / "data" / "workflow.json")
    args = parser.parse_args()
    database_url = os.environ.get("DATABASE_URL")
    if not database_url:
        parser.error("Set DATABASE_URL to a PostgreSQL connection string.")
    try:
        groups = export_workflow(database_url, args.raw_dir, args.claims, args.output)
    except (OSError, ValueError) as exc:
        print(f"Workflow export failed: {exc}", file=sys.stderr)
        return 1
    except psycopg.Error as exc:
        print(f"PostgreSQL workflow export failed: {type(exc).__name__} ({exc.sqlstate or 'connection error'}).",
              file=sys.stderr)
        return 1
    print(f"Verified {sum(row['claim_count'] for row in groups):,} claims across {len(groups)} workflow groups.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
