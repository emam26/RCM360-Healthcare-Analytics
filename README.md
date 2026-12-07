# RCM360

**Healthcare Revenue Cycle, Financial & Operational Analytics**

[![Python](https://img.shields.io/badge/Python-3.11%2B-3776AB?logo=python&logoColor=white)](https://www.python.org/)
[![PostgreSQL](https://img.shields.io/badge/Database-PostgreSQL-4169E1?logo=postgresql&logoColor=white)](https://www.postgresql.org/)
[![Healthcare data](https://img.shields.io/badge/Healthcare%20data-Misata%20synthetic-0F766E)](https://www.misata.studio/datasets/hospital-encounters-claims)
![What I learned](https://img.shields.io/badge/What_I_learned-SQL_%26_healthcare_analytics-198754?style=flat-square)

### [**Live Dashboard ↗**](https://emam26.github.io/RCM360-Healthcare-Analytics/)


> **Dataset:** Misata Hospital Encounters, Diagnoses and Claims. The source is fully synthetic; the project contains no real patient or payer records.

## Overview

RCM360 examines claim status, denial patterns, source-reported financial fields, payer/provider cohorts, and relational data quality. It uses Python for loading and exports, PostgreSQL for relational analysis and reconciliation, and HTML, CSS, and JavaScript for an interactive dashboard hosted on GitHub Pages.

> [!TIP]
> **I learned to analyze healthcare claims with SQL, check financial totals, and avoid double counting.**
>
> **I built:** an interactive dashboard with filters, denial and payer analysis, payment timing, claim search, data quality checks, and CSV export.

## Explore the dashboard

| Page | What it shows |
| --- | --- |
| **Executive Overview** | Claim volume, billed amount, payer payments, observed denials, and linked QA findings. |
| **Claims & denials** | Denial reasons, submission cohorts, and a quarter comparison that separates encounter mix from changes within encounter types. |
| **Revenue & payments** | Financial reconciliation, payer payment timing, and source-wide admission-to-submission timing by encounter type. |
| **Payer & provider** | Cohort comparisons with explicit denial numerators, denominators, and small-sample cautions. |
| **Data quality & QA** | Original-source checks and separate injected-defect test evidence. |

Shared filters cover reporting period, payer, provider, and encounter type. The claim investigation view supports search, sorting, pagination, drilldown, and filtered CSV export.

## Data coverage and verification

These profile values were computed from the pinned CSV source using Python and exact `Decimal` arithmetic. All 4,737 claim export rows match the pinned source. The source and exported QA evidence includes 32/32 original checks passed with zero findings, plus 64/64 expected injected defects detected across 32 test rules. All 28 analytical queries executed in a PostgreSQL 17.12 scratch database loaded from the verified archive.

| Measure | Source-profile value |
| --- | ---: |
| Rows across seven tables | 39,946 |
| Claims | 4,737 |
| Paid / denied / pending claims | 4,122 / 426 / 189 |
| Observed denied share | 8.99% (426 / 4,737) |
| Billed amount | 18,033,949.84 |
| Allowed amount | 9,172,905.62 |
| Recorded payer payments | 7,938,924.10 |
| Assigned patient responsibility | 7,779,126.53 |
| Billed amount on denied claims | 1,495,593.80 |

The most frequent recorded denial reasons are `not_medically_necessary` (123), `missing_authorization` (96), and `out_of_network` (88). These are source labels, not verified root causes. Denied billed amount is descriptive exposure, not confirmed loss or recoverable revenue.

Interpretation limits:

- The snapshot has no observation cutoff or maturity window. Monthly denial shares describe observed status by submission cohort, not mature cohort outcomes.
- `paid_amount` is the source's payer-payment field. It includes 606,755.02 recorded under the `self_pay` label in this synthetic dataset.
- Patient responsibility is an assigned amount; there are no patient-payment transactions, remittance ledger, or adjustment history.
- The source has no currency field. Do not infer total collections, collection rates, aging, overdue balances, or denial recovery.
- Diagnoses, labs, and prescriptions are one-to-many encounter tables. Aggregate these before joining to claim-level financial measures.

See the [dataset profile](docs/dataset_profile.md), [data contract](docs/data_contract.md), and [business questions](docs/business_questions.md) for provenance, definitions, and limitations.

## Engineering highlights

- **Reproducible source checks:** the loader verifies the pinned source archive and its table structure before importing.
- **Relational analysis:** PostgreSQL schema and views retain explicit table grains; the repository includes the existing 28 SQL queries.
- **Financial reconciliation:** exact decimal checks protect claim counts and source financial totals from join multiplication or rounding drift.
- **Separate QA evidence:** original-source findings are distinct from deliberately injected test defects.
- **Privacy-minimized exports:** the dashboard reads validated JSON and does not connect to PostgreSQL. Public claim exports omit direct patient identifiers and injected issue details.
- **Analytical context:** payer payment timing reports discrete P50/P90 for paid claims with recorded durations. Denial rates show their numerator and denominator. Neither is presented as a broader outcome than the source supports.
- **Consistent dashboard KPIs:** automated tests compare committed JSON exports with the production Executive Overview KPI calculations.

### Architecture

```mermaid
flowchart LR
    ZIP[Verified Misata archive] --> ETL[Typed Python loader]
    ETL --> PG[(Local PostgreSQL)]
    PG --> SQL[28 SQL analyses and QA rules]
    SQL --> CHECK[Source and financial reconciliation]
    CHECK --> JSON[Validated dashboard JSON]
    JSON --> BUILD[Validated static site build]
    BUILD --> APP[GitHub Pages dashboard]
```

## KPI definitions and SQL crosswalk

| Dashboard measure | Definition | SQL or evidence |
| --- | --- | --- |
| Total claims | Unique `claim_id` rows in the filtered cohort | Q03; Q26 reconciliation |
| Billed amount | Sum of source `billed_amount` | Q11; Q26 reconciliation |
| Payer payments | Sum of source `paid_amount`; not total collections | Q11; Q26 reconciliation |
| Denied claims | Claim rows with observed `status = 'denied'` | Q03; Q04 payer groups; Q05 provider groups |
| Observed denial rate | Denied claims divided by all claims in the cohort | Q03–Q05; Q28 by submission month |
| Denial reason frequency | Denied claims with a recorded reason; no root cause is inferred | Q07; Q08 |
| P50/P90 payment timing | Discrete percentiles of recorded `submission_to_payment_days` for paid claims, by payer | Q17 |
| Claims with QA findings | Unique filtered claim IDs with linkable original-source QA issues; injected test issues excluded | `quality.json` original section and data contract |

Payment percentiles use PostgreSQL `percentile_disc` semantics: they select observed values and do not interpolate. The results describe the paid subset, not cohort-wide turnaround or claim aging.

## Expanded analysis and Power BI workflow

The dashboard adds a provider volume-versus-denial-rate scatter plot, a payer-by-submission-month denial-rate heatmap, and denial-reason billed exposure. All are derived at claim grain from the same filtered synthetic export, with explicit denominators and small-cohort cautions.

The quarterly comparison uses the selected full submission quarters and the report cohort filters. For example, the observed denial rate fell from **9.78% (49 of 501)** in Q3 2025 to **8.51% (47 of 552)** in Q4 2025. The change was concentrated within encounter types. This is a descriptive result from a synthetic snapshot without a documented follow-up cutoff.

The encounter workflow panel reports the median and P90 time from encounter admission to claim submission, and the number and share submitted before discharge. It describes the full source population independently of the report filters. The verified source contains **278 pre-discharge submissions across 4,737 linked claims**.

The Power BI analysis and visualizations were completed before findings were presented in the public web dashboard. The [Power BI handoff](docs/POWER_BI_HANDOFF.md) documents how to reproduce the local fact CSV and reconciliation manifest and defines the core DAX measures.

## Technology stack

| Area | Technologies |
| --- | --- |
| Data loading and exports | Python 3.11, Pandas, NumPy |
| Relational analysis | PostgreSQL, SQL, SQLAlchemy, Psycopg |
| QA and reconciliation | PostgreSQL checks, deterministic injected cases, Python `Decimal` |
| Public dashboard | HTML, CSS, JavaScript, SVG, JSON, GitHub Pages |
| Business intelligence and exploratory analysis | Power BI, DAX, reconciled claim dataset export |
| Exploratory analysis | Jupyter, Matplotlib, Seaborn |
| Tests and SQL parsing | Pytest, Pglast |

## Run locally

### Open the populated dashboard

The committed, validated JSON exports let you run the dashboard without a database connection.

```powershell
git clone https://github.com/emam26/RCM360-Healthcare-Analytics.git
cd RCM360-Healthcare-Analytics

py -3.11 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe -m scripts.build_static_site
.\.venv\Scripts\python.exe -m http.server 8000 --directory build/rcm360-pages
```

Open `http://localhost:8000/` in your browser. Choose a fresh build output directory when rebuilding.

### Rebuild the data and exports

For the full data workflow, use a local PostgreSQL installation and the approved source archive. Place the source ZIP and its seven CSV members in `data/raw/`; see the [raw-data instructions](data/raw/README.md) for the pinned hash and placement rules. Raw inputs and database credentials are excluded from Git.

Set `DATABASE_URL` in your local PowerShell session. Never commit `.env` files or share database credentials.

```powershell
$env:DATABASE_URL = "postgresql://<local-user>:<local-password>@localhost:5432/rcm360"
```

Load the source tables and execute the analyses using the [SQL query catalog](sql/queries/README.md):

```powershell
.\.venv\Scripts\python.exe -m src.etl.load_postgres
```

Run the [QA audit](sql/quality_checks/README.md), review the reconciliation queries, and generate exports only after PostgreSQL and source totals reconcile:

```powershell
.\.venv\Scripts\python.exe -m src.exports.dashboard_json
.\.venv\Scripts\python.exe -m src.exports.workflow_json
```

The exporters validate the archive hash and source rows against PostgreSQL. The workflow exporter checks Q19/Q24 semantics against independent source calculations and adds only encounter-type aggregates to the Pages build.

## Validation

```powershell
.\.venv\Scripts\python.exe -m pytest -q
.\.venv\Scripts\python.exe -m pip check
```

Latest local result: **54 tests and 48 subtests passed**. The static dashboard tests check exact financial totals, quarterly denial contributions, workflow timing aggregates, and export privacy. The 28-query pack also ran against PostgreSQL 17.12. See the [reconciliation examples](docs/data_contract.md#new-analysis-reconciliation-example).

Local desktop and mobile Chromium checks passed, including quarter selection and the workflow results.

## Repository map

| Path | Purpose |
| --- | --- |
| `dashboard/` | Validated JSON exports, dashboard contract, and analytical helpers |
| `site/` | Static five-page GitHub Pages dashboard |
| `scripts/build_static_site.py` | Validated static artifact builder |
| `docs/` | Dataset profile, business questions, and data contract |
| `notebooks/` | Aggregate-only exploratory analysis |
| `sql/` | PostgreSQL schema, views, 28 queries, and QA rules |
| `src/` | Source verification, loader, audits, and JSON exporter |
| `tests/` | Data, export, QA, and dashboard tests |

Raw source files, local audit reports, credentials, the HTML design reference, and internal planning files are not included in the public Git tree.

