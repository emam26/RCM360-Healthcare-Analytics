"""Build the static Pages artifact from the validated, synthetic public exports."""
import argparse
import hashlib
import json
import shutil
from decimal import Decimal
from pathlib import Path
from tempfile import mkdtemp

from dashboard.model import AMOUNT_FIELDS, parse_claims, read_json, summarize
from dashboard.quality import parse_quality
from dashboard.workflow import parse_workflow

ROOT = Path(__file__).resolve().parents[1]
FILES = ("index.html", "assets/styles.css", "assets/app.mjs", "assets/metrics.mjs")


def cents(value):
    scaled = value * Decimal(100)
    if scaled != scaled.to_integral_value() or abs(scaled) > 2**53 - 1:
        raise ValueError("Source amounts must fit exact integer cents")
    return int(scaled)


def build(output):
    c = read_json(ROOT / "dashboard/data/claims.json")
    q = read_json(ROOT / "dashboard/data/quality.json")
    meta, claims = parse_claims(c)
    quality = parse_quality(q, meta, claims)
    workflow = parse_workflow(read_json(ROOT / "dashboard/data/workflow.json"), c, claims)
    for key in ("source_sha256", "generated_at", "schema_version", "reconciled_with_postgres"):
        if c["metadata"][key] != q["metadata"][key]:
            raise ValueError(f"Mismatched export provenance: {key}")
    if not claims or q["injected_test"]["issues"]:
        raise ValueError("Empty claims or injected record details")
    for claim in claims:
        for field in AMOUNT_FIELDS:
            cents(getattr(claim, field))
    m = summarize(claims)
    totals = {"count": m.count, "denied": m.denied, "pending": m.pending,
              "paid": m.count - m.denied - m.pending,
              "denied_billed": cents(m.denied_billed),
              "billed_amount": cents(m.billed), "allowed_amount": cents(m.allowed),
              "payer_paid_amount": cents(m.payer_paid),
              "patient_responsibility": cents(m.responsibility)}
    original = dict(q["original"])
    original["issues"] = [i for i in quality.original_issues if i["record_ref"]]
    payload = {"schema_version": 1, "metadata": c["metadata"], "records": c["records"],
               "totals": totals, "quality": {"original": original, "injected_test": q["injected_test"]},
               "workflow": workflow}
    encoded = json.dumps(payload, ensure_ascii=False, separators=(",", ":"), allow_nan=False).encode()
    files = {p: (ROOT / "site" / p).read_bytes() for p in FILES}
    revision = hashlib.sha256(encoded + b"".join(files.values())).hexdigest()[:20].encode()
    if output.exists():
        raise FileExistsError(f"Choose a new build directory: {output}")
    output.parent.mkdir(parents=True, exist_ok=True)
    stage = Path(mkdtemp(prefix=".rcm-pages-", dir=output.parent))
    try:
        for path, content in files.items():
            dest = stage / path
            dest.parent.mkdir(parents=True, exist_ok=True)
            dest.write_bytes(content.replace(b"__REV__", revision))
        (stage / "data").mkdir()
        (stage / "data/snapshot.json").write_bytes(encoded)
        (stage / ".nojekyll").touch()
        stage.rename(output)
    finally:
        if stage.exists():
            shutil.rmtree(stage)
    return totals


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, default=ROOT / "build/rcm360-pages")
    print(json.dumps(build(parser.parse_args().output), indent=2))
