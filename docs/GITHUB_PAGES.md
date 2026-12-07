# GitHub Pages dashboard

The static browser application replaces the public hosted Python process, not
the Python/PostgreSQL ETL or SQL reconciliation pipeline. The previous Streamlit
app remains an optional local/hosted fallback. GitHub Pages is the primary public deployment.

## Publish

1. In repository **Settings → Pages**, set Build and deployment / Source to
   **GitHub Actions**. The repository must have Pages enabled before deploying.
2. Merge the tested PR into main or run the **Validate and deploy RCM360 Pages**
   workflow manually on main.
3. Confirm the workflow's build, Chromium checks and deployment succeed. Open
   https://emam26.github.io/RCM360-Healthcare-Analytics/ and check the report.
4. The README now links to the deployed static dashboard. Keep the repository
   homepage aligned with the Pages URL. The Streamlit version is optional.

## Local preview

From the repo root with runtime dependencies installed:

```powershell
.\.venv\Scripts\python.exe -m scripts.build_static_site
.\.venv\Scripts\python.exe -m http.server 8000 --directory build/rcm360-pages
```

Open http://localhost:8000/ (not a file URL). Use a fresh --output directory
or remove only the generated build directory before rebuilding.

## Design and scope

The site uses the existing indigo design direction, five report pages,
native SVG and HTML charts, responsive layout, filters, claim-level search,
pagination, detail dialog and CSV export. No third-party browser library or
runtime database connection is required. Cohort comparisons preserve counts;
zero denominators remain unavailable. Table status/search filters do not
change analytical denominators. Monetary calculations use integer cents;
currency is unspecified. All data are synthetic. Original source QA and
injected-defect tests remain separate. Non-claim issue record references
are excluded from the public artifact.

The Python builder validates the claims, quality, and aggregate workflow exports,
then produces a single snapshot with exact money/count totals and reconciled
encounter-type timing. The build uses committed exports without a database
connection. GitHub Actions checks calculation
parity, privacy fields and the exact build allowlist, then runs Chromium
on desktop and mobile at the repository subpath before publishing. Asset
revision hashes keep HTML, script, CSS and snapshot requests synchronized.
