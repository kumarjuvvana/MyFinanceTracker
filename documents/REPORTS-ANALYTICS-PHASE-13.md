# Reports & Analytics — Phase 13 QA and Rollout

## QA completed

- Audited the existing Phase 1–6 scope, source boundaries, formulas, and preference persistence against their phase documents.
- Added input validation for saved views and savings-goal preferences; no database migration or table change was introduced.
- Production TypeScript/Vite build passes.
- Focused runtime assertions cover forecast eligibility, gap handling, date rollover, trend projections, and portfolio value precedence.
- Report filters and saved views are local to the selected report; exports use the active filters.

## Rollout and remaining verification

- Confirm the existing automated-price API and its Supabase history table are available in the target deployment; the report shows an explicit error and continues to display in-app snapshots if not.
- The Forecasts report loads every page of automated price history (100 rows per request), so monthly trends are not truncated as history grows; the Price automation page remains the place for paginated audit/export of individual runs.
- Forecasts also shows a Data readiness table (what each scenario still needs and the earliest month it can appear) and a descriptive Price movement summary (first-to-latest saved price per instrument; not a forecast). Instruments with the same name, type and currency held in several accounts are shown once.
- Live data completeness, external API permissions, valuation freshness, and production rendering require testing in the authenticated deployment; they are not established by a local build.
- No new schema migration is required.
