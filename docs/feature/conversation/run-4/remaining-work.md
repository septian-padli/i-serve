# RUN 4 Remaining Work

## Engineering gaps

1. **Dedicated browser journeys (P16/P17/P10/P11):** existing targeted H5R browser spec and full Playwright suite were executed, but no new dedicated browser specs were added in this run for:
   - student result withheld/failed/not-applicable state transitions and polling refresh;
   - navigation/abort/stale-response behavior in a real browser;
   - lecturer monitoring filter/pagination UI reconciliation;
   - export download interaction (headers/download behavior covered by route tests; no browser download test).
2. **Cross-domain J4-01–J4-25 matrix:** many items are covered by existing full unit/integration/Playwright + new P10/P11/P16/P17 tests, but the explicit one-test-per-J4 matrix was not authored; see [acceptance.md](acceptance.md) for per-domain status.
3. **Consent user-facing flow:** only server ledger + enforcement exists. No HTTP route or UI records/withdraws consent because consent wording/scope/withdrawal policy is unapproved (O-07). Do not add a client-side consent flag.
4. **Real-session consent in activity/vocab lifecycles:** gate is wired identically in all three creation paths; only conversation + API tests (`b04`, `vocab-api`, `results-statistics-api`) exercise the gate end-to-end. Add dedicated activity/vocab lifecycle assertions if future changes touch those files.
5. **Activity/vocab result browser journeys** and non-synthetic-policy artificial session browser evidence remain Track A residual gaps (see `../final-acceptance-3-1/`).
6. **I2-07 provider-lock contention** remains DEFERRED_WITH_JUSTIFICATION (LOW) as documented in Run 3.1; no reservation redesign was attempted.
7. **Full report/G18 independent review** scope: review was performed read-only against the working diff; final candidate should be re-reviewed by a fresh reviewer at release gate if required. See [review.md](review.md).

## Decision blockers (external)

All items in [academic-and-privacy-decisions.md](academic-and-privacy-decisions.md), especially O-07 consent/retention/provider/deletion and O-08 real export schema. These block real participant processing, real export, real provider activation, transcript persistence and permanent audio retention — not safe disabled-by-default engineering commits.

## Next recommended run

- Obtain O-07/O-08 decisions; implement consent recording/withdrawal UI and retention/deletion jobs only after approval.
- Add dedicated browser specs for FA02–FA05 and J4 journeys using deterministic delayed/mock server behavior.
- Complete G18 fresh independent review at release/freeze gate and rerun full gates once on final candidate.
