"""Additional claim-grain analyses shared by dashboard and offline tests."""

from decimal import Decimal

from dashboard.model import ZERO, group_by, ratio, summarize

MIN_COHORT = 30


def provider_risk(claims):
    """Return one point per provider; retain counts and flag small cohorts."""
    rows = []
    for provider, group in sorted(group_by(claims, "provider_id").items()):
        m = summarize(group)
        rows.append({
            "provider": provider, "claims": m.count, "denied": m.denied,
            "rate": m.denial_rate, "denied_billed": m.denied_billed,
            "small": m.count < MIN_COHORT,
        })
    return rows


def denial_exposure(claims):
    """Gross billed amount and denied count by recorded reason, not lost revenue."""
    groups = {}
    for claim in claims:
        if claim.status == "denied":
            groups.setdefault(claim.denial_reason or "(Unrecorded)", []).append(claim)
    rows = []
    for reason, group in groups.items():
        rows.append({
            "reason": reason, "claims": len(group),
            "billed": sum((c.billed_amount for c in group), ZERO),
        })
    return sorted(rows, key=lambda row: (-row["billed"], row["reason"]))


def payer_month_cells(claims):
    """Month and payer matrix; absent cohorts are null, not zero rates."""
    rows = tuple(claims)
    months = sorted(group_by(rows, "month"))
    payers = sorted(group_by(rows, "payer"))
    grouped = {}
    for claim in rows:
        key = (claim.payer, claim.submitted_at.date().replace(day=1))
        grouped.setdefault(key, []).append(claim)
    cells = {}
    for payer in payers:
        for month in months:
            group = grouped.get((payer, month), [])
            count = len(group)
            denied = sum(claim.status == "denied" for claim in group)
            cells[payer, month] = {
                "claims": count, "denied": denied,
                "rate": ratio(denied, count), "small": 0 < count < MIN_COHORT,
            }
    return months, payers, cells
