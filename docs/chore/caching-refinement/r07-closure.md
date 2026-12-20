# R07 Closure — Intent-driven navigation and route data prefetch
Status: COMPLETE
## Scope delivered
- Delayed intent prefetch for student unit navigation triggers only after meaningful hover, focused keyboard intent, or touch intent. Hover is cancelled when pointer leaves before the delay, so accidental passes do not issue requests.
- Catalog unit links and unit-detail scenario links prefetch the same authorized query keys used by the destination pages. Prefetched results consume the shared access-batch validation path and are bounded by the existing TTL policy.
- Prefetched unit/scenario data is consumed once by the destination query hook, keeping the normal fresh validation, error, and access-revocation paths intact.
- Active queries denied with 403/404 are no longer evicted while still observed; eviction previously caused an observer refetch loop on denied resources. Authorization errors still hide cached data and evict on later unobserved validation failure.
## Evidence
- `docs/chore/caching-refinement/r07-evidence/measurement.json`: 20 paired repetitions per workload on isolated snapshots before (`1e924d5`) and after (`e00a2ee`), plus `no_intent`, `mixed_wrong_short`, hidden-tab, slow-network, save-data, keyboard, touch, revocation and warm-revisit probes.
- Intent workload p50 intent-to-settled: `405.97 → 386.46 ms`; click-to-settled p50: `113.63 → 100.09 ms`; p95: `160.35 → 125.75 ms`.
- Mean requests before click: `1 → 2`; mean total requests: `7 → 6.5`; failed requests: `0 → 0`.
- Wrong/short intent workload stayed flat (`click-to-settled p50 115.00 → 116.51 ms`, requests before click `0 → 0`), confirming the delay suppresses accidental-preview traffic.
- Revoked access between intent and click produced 2 access checks (initial denied batch plus one settled access refresh), showed zero scenario links, and rendered the unavailable state rather than prefetched data.
- First unit open remains `1` unit data GET; warm revisit performs `0` unit data GETs and `1` access check.
## Tests run
- `bun test src/lib/query/intent-prefetch.test.ts` — 10 pass, 0 fail.
- `bun test src/lib/query/foundation.test.ts` — 32 pass, 0 fail (includes active 403 no-loop regression).
- `bun test src/features/student/learning-catalog.test.tsx src/features/student/unit-detail-view.test.tsx` — 20 pass, 0 fail.
- `bunx tsc --noEmit` — clean.
- `bun run scripts/benchmark/r07/measure.ts` — 20 paired repetitions complete.
## Limits
- Local synthetic fixture clone on loopback Postgres with mock storage; no CDN, external provider, or production telemetry.
- Browser latency reflects local production build; absolute values are not production budgets.

## Verdict, trade-offs, rollback and residual
- **Verdict:** **PASS** for R07 scope; delayed intent prefetch and active-403 no-loop regression tests/paired benchmark passed.
- **Diff:** `246757e` adds delayed prefetch; `7dad452`/`d16c9c6` harden benchmark probes; `e00a2ee` fixes active 403 eviction loops; `6992724` records closure/evidence.
- **Tests:** intent-prefetch (`10`), foundation (`32`), catalog/unit-view (`20`) tests and the 20-pair serial benchmark passed as listed above.
- **Trade-off:** optimistic prefetch adds mean requests before click `1 → 2` but lowers total requests `7 → 6.5` and click-to-settled p95 `160.35 → 125.75 ms`; only meaningful intent triggers and TTL/fresh validation remain in force.
- **Rollback:** revert prefetch commits (`246757e`, `7dad452`, `d16c9c6`, `6992724`) and keep `e00a2ee` if only prefetch is rolled back; no schema migration or dependency change.
- **Residual:** local synthetic fixture and mock storage; no CDN/production telemetry; absolute latency is not a production budget.
