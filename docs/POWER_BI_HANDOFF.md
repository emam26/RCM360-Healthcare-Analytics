# RCM360 Power BI handoff — Phase 1

The Power BI report will complement the existing Streamlit dashboard. This phase
provides a reproducible, locally generated claim-level CSV, not a completed
Power BI report or new PostgreSQL execution. The source is the committed,
privacy-minimized synthetic claim JSON whose metadata reports reconciliation.

## Generate the fact table (Windows PowerShell)

From your confirmed RCM360 repository checkout, after this branch is merged:

```powershell
git pull --ff-only
.\.venv\Scripts\python.exe -m src.exports.powerbi_csv
```

The default output is `data/processed/powerbi/fact_claims.csv` with
`manifest.json`. Both are Git-ignored. If that directory exists, use
`--output data/processed/powerbi_v2` instead. No database credentials, real
patient identifiers, original-source QA issue records, or injected defects
are included. The exporter verifies unique claim keys and exact decimal totals.
Do not infer a currency, aging, collection rate, patient receipts, or loss.

## Report model

Import fact_claims.csv as **Fact Claims** (one row per synthetic claim).
Set submission_date to Date, claim_id/payer/provider_id/encounter_type/status/
denial_reason to Text, monetary columns to Fixed decimal number,
submission_to_payment_days to Decimal number (blank for nonpaid claims),
and is_denied/is_paid/is_pending to Whole number.

Create a Date dimension:

```dax
Date = CALENDAR(MIN('Fact Claims'[submission_date]), MAX('Fact Claims'[submission_date]))
```

Create year/month and year-month labels, sort by month start, and mark the
dimension as a date table. Connect Date[Date] 1:* to Fact Claims[submission_date]
with single-direction filtering. Use payer, provider, encounter type and date
as slicers; dimension tables may be added if needed. Do not join clinical
child tables directly to claim money.

## Core DAX measures

```dax
Total Claims = DISTINCTCOUNT('Fact Claims'[claim_id])
Denied Claims = SUM('Fact Claims'[is_denied])
Paid Claims = SUM('Fact Claims'[is_paid])
Pending Claims = SUM('Fact Claims'[is_pending])
Observed Denial Rate = DIVIDE([Denied Claims], [Total Claims])
Billed Amount = SUM('Fact Claims'[billed_amount])
Allowed Amount = SUM('Fact Claims'[allowed_amount])
Payer Payments = SUM('Fact Claims'[payer_paid_amount])
Assigned Patient Responsibility = SUM('Fact Claims'[patient_responsibility])
Denied Billed Amount = CALCULATE([Billed Amount], KEEPFILTERS('Fact Claims'[status] = "denied"))
Payment to Allowed Ratio = DIVIDE([Payer Payments], [Allowed Amount])
Mean Paid Days = CALCULATE(AVERAGE('Fact Claims'[submission_to_payment_days]), KEEPFILTERS('Fact Claims'[status] = "paid"))
```

Format rates as percentages and amounts as decimal numbers without inventing
currency. Reconcile all-unfiltered cards to the export manifest. For the current
pinned dataset expect 4,737 claims, 426 denied, 4,122 paid, 189 pending,
18,033,949.84 billed, and 7,938,924.10 source-reported payer payments.
Do not use a status slicer that unintentionally changes a denial-rate
denominator; label the selected cohort. For median/P90 use observed-value
discrete percentile semantics if comparing to PostgreSQL Q17, not the
interpolating default without disclosure.

## Proposed report pages

1. Executive overview — claim status, monthly cohorts, billed and payer payment.
2. Denials — reasons, counts, billed exposure, payer-month rate matrix.
3. Payer and provider — volume-rate scatter, sample sizes and comparisons.
4. Financial reconciliation — separate source amount measures and paid-subset timing.
5. Quality — separate import of rule-level QA evidence in a later step; do not
   relate injected errors to actual claims.

The report layout and refresh in Power BI Desktop still require implementation
and manual verification. The existing Streamlit site remains the public app.
