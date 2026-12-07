"""Verify expanded analyses and the Power BI fact handoff against committed evidence."""
import csv
import hashlib
import json
from decimal import Decimal
from pathlib import Path

import pytest

from dashboard.analysis import denial_exposure, payer_month_cells, provider_risk
from dashboard.model import parse_claims, read_json, summarize
from src.exports.powerbi_csv import DEFAULT_SOURCE, export_powerbi


@pytest.fixture
def committed_claims():
    return parse_claims(read_json(DEFAULT_SOURCE))[1]


def test_extended_claim_analyses_reconcile(committed_claims):
    claims = committed_claims
    metrics = summarize(claims)
    provider = provider_risk(claims)
    assert sum(r["claims"] for r in provider) == metrics.count == 4737
    assert sum(r["denied"] for r in provider) == metrics.denied == 426
    assert all(r["small"] == (r["claims"] < 30) for r in provider)
    reasons = denial_exposure(claims)
    assert sum(r["claims"] for r in reasons) == 426
    assert sum(r["billed"] for r in reasons) == Decimal("1495593.80")
    months, payers, cells = payer_month_cells(claims)
    assert len(cells) == len(months) * len(payers)
    assert sum(r["claims"] for r in cells.values()) == 4737
    assert sum(r["denied"] for r in cells.values()) == 426
    assert all((r["rate"] is None) == (r["claims"] == 0) for r in cells.values())


def test_empty_analyses():
    assert provider_risk([]) == []
    assert denial_exposure([]) == []
    assert payer_month_cells([]) == ([], [], {})


def test_powerbi_export_exact_totals_and_privacy(tmp_path):
    destination = tmp_path / "powerbi"
    manifest = export_powerbi(DEFAULT_SOURCE, destination)
    fact = destination / "fact_claims.csv"
    with fact.open(encoding="utf-8", newline="") as stream:
        rows = list(csv.DictReader(stream))
    assert len(rows) == len({r["claim_id"] for r in rows}) == 4737
    assert sum(Decimal(r["billed_amount"]) for r in rows) == Decimal("18033949.84")
    assert sum(Decimal(r["payer_paid_amount"]) for r in rows) == Decimal("7938924.10")
    assert sum(int(r["is_denied"]) for r in rows) == 426
    assert not {"patient_id", "patient_name", "encounter_id", "address"}.intersection(rows[0])
    assert manifest["files"][0]["sha256"] == hashlib.sha256(fact.read_bytes()).hexdigest()
    assert json.loads((destination / "manifest.json").read_text()) == manifest
    with pytest.raises(FileExistsError):
        export_powerbi(DEFAULT_SOURCE, destination)
