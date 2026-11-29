"""Prepare a local Power BI fact table from the validated synthetic claim export.

No database connection is required for this handoff. It is not a new SQL
reconciliation and does not export patient data or QA defect records.
"""
import argparse
import csv
import hashlib
import json
import shutil
from pathlib import Path
from tempfile import mkdtemp

from dashboard.model import AMOUNT_FIELDS, parse_claims, summarize, ZERO

ROOT = Path(__file__).resolve().parents[2]
DEFAULT_SOURCE = ROOT / "dashboard" / "data" / "claims.json"
DEFAULT_OUTPUT = ROOT / "data" / "processed" / "powerbi"
FIELDS = (
    "claim_id", "submission_date", "payer", "provider_id", "encounter_type",
    "status", *AMOUNT_FIELDS, "denial_reason", "submission_to_payment_days",
    "is_denied", "is_paid", "is_pending",
)


def export_powerbi(source: Path, output: Path) -> dict:
    if output.exists():
        raise FileExistsError(f"Choose a new output directory: {output}")
    raw = source.read_bytes()
    metadata, claims = parse_claims(json.loads(raw))
    if not claims:
        raise ValueError("Cannot build a Power BI model from an empty claim export")
    totals = summarize(claims)
    output.parent.mkdir(parents=True, exist_ok=True)
    stage = Path(mkdtemp(prefix=".rcm360-powerbi-", dir=output.parent))
    try:
        fact = stage / "fact_claims.csv"
        with fact.open("w", encoding="utf-8", newline="") as handle:
            writer = csv.DictWriter(handle, fieldnames=FIELDS)
            writer.writeheader()
            for claim in sorted(claims, key=lambda item: item.claim_id):
                row = {field: getattr(claim, field) for field in FIELDS if hasattr(claim, field)}
                row["submission_date"] = claim.submitted_at.date().isoformat()
                for status in ("denied", "paid", "pending"):
                    row["is_" + status] = int(claim.status == status)
                for field in (*AMOUNT_FIELDS, "submission_to_payment_days"):
                    value = row[field]
                    row[field] = format(value, "f") if value is not None else ""
                writer.writerow(row)
        # Verify the actual written file at claim grain with exact decimal sums.
        from decimal import Decimal
        with fact.open(encoding="utf-8", newline="") as handle:
            check = list(csv.DictReader(handle))
        if len(check) != len(claims) or len({r["claim_id"] for r in check}) != len(claims):
            raise ValueError("Power BI fact grain does not reconcile")
        for field in AMOUNT_FIELDS:
            expected = sum((getattr(c, field) for c in claims), ZERO)
            observed = sum((Decimal(r[field]) for r in check), ZERO)
            if observed != expected:
                raise ValueError(f"Power BI fact total differs: {field}")
        if any(sum(int(r["is_" + status]) for r in check) != sum(c.status == status for c in claims)
               for status in ("paid", "denied", "pending")):
            raise ValueError("Power BI status totals differ")
        manifest = {
            "schema_version": 1,
            "source_export_sha256": hashlib.sha256(raw).hexdigest(),
            "source_archive_sha256": metadata.source_sha256,
            "source_generated_at": metadata.generated_at.isoformat(),
            "source_reconciliation_reported": metadata.reconciled_with_postgres,
            "record_grain": "one row per synthetic claim",
            "record_count": len(claims),
            "files": [{"filename": fact.name, "sha256": hashlib.sha256(fact.read_bytes()).hexdigest()}],
            "totals": {
                "claims": totals.count, "denied": totals.denied, "pending": totals.pending,
                "paid": totals.count - totals.denied - totals.pending,
                "billed_amount": str(totals.billed), "allowed_amount": str(totals.allowed),
                "payer_paid_amount": str(totals.payer_paid), "patient_responsibility": str(totals.responsibility),
                "denied_billed_amount": str(totals.denied_billed),
            },
            "notes": "Validated existing export; no new database execution. No currency field, observation cutoff, remittance or patient-payment ledger.",
        }
        (stage / "manifest.json").write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")
        stage.rename(output)
        return manifest
    finally:
        if stage.exists():
            shutil.rmtree(stage)


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source", type=Path, default=DEFAULT_SOURCE)
    parser.add_argument("--output", type=Path, default=DEFAULT_OUTPUT)
    args = parser.parse_args()
    try:
        manifest = export_powerbi(args.source, args.output)
    except (OSError, ValueError) as error:
        parser.exit(1, f"Power BI export failed: {error}\n")
    print(f"Prepared {manifest['record_count']:,} reconciled claim rows in {args.output}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
