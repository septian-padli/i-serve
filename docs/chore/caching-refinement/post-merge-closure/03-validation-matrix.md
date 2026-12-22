# Validation Matrix

Candidate C: `cae39adfc1a6eca7d9244408184b78059edeea11c63f231e922db66bc68cc39d`
Build: key `11db4f55fa09`, BUILD_ID `7rznX_12XOUqerk7P6oXB` (production build + 8 artifact checks passed).

| Gate / check | Result | Scope |
|---|---|---|
| `bun test src/lib/query scripts/benchmark/caching-closure/supplementary.test.ts` | **85 pass / 0 fail** | Query/cache/security and supplementary gate unit coverage |
| `bun test scripts/benchmark/caching-closure` | **114 pass / 0 fail / 503 expects** | Evaluator/pointer/integration/cohort/supplementary lane |
| `bun run typecheck` | **PASS** (exit 0) | Full repository |
| `bunx eslint <changed files>` | **PASS** (exit 0) | Changed source, E2E and benchmark files |
| `bunx prettier --write <changed files>` | **PASS** | Changed files formatted |
| `bun run test:fast` | **1322 pass / 0 fail / 8923 expects / 103 files** | Additive infrastructure-free suite |
| `bun run build` | **PASS**, key `11db4f55fa09` | Production build + `test:artifacts` (8/8) |
| `ISE_TEST_ENV=t1 bun run test:auto -- --max-workers 2 e2e/fh13-banner-refresh.spec.ts` | **PASS** (exit 0) | Banner load/discard/retry/delete/save request counts |
| `ISE_TEST_ENV=t1 bun run test:auto -- --max-workers 2 e2e/audio-player.spec.ts` | **PASS** (exit 0); one prior webkit-desktop 60s timeout, immediate targeted rerun **PASS** (21.8s) | Audio variants + cross-browser engines |
| `ISE_TEST_ENV=t1 bun run test:auto -- --max-workers 2 e2e/auth-guards.spec.ts e2e/r01-caching.spec.ts e2e/r02-catalog.spec.ts e2e/fh14-session-isolation.spec.ts` | **PASS** (exit 0) | Auth guards, cache reuse/revocation, session isolation |
| Re-run after review follow-ups: `e2e/auth-guards.spec.ts e2e/fh13-banner-refresh.spec.ts` | **PASS** (exit 0) | Sign-out on 403 denial; standalone banner save count |
| Evaluator replay with hardened supplementary gate | **strict PASS**, 3/3 supplementary checks | F manifest remains reproducible; C not measured |
| Full mandatory quality gates on C (G07–G19) | **NOT EXECUTED** | Candidate acceptance blocked by F1/F4 measurement gap |
| F1 controlled paired benchmark B→C | **NOT EXECUTED** | No new benchmark result claimed |
| R05 replacement measurement | **NOT EXECUTED** | Historical R05 remains UNVERIFIED |

## TEST-03 command classification

| Command | Classification | Notes |
|---|---|---|
| `bun run test:fast` | Safe additive | No DB/Docker/server; allowlisted |
| `bun run test:auto` | Scheduler-managed | Admission, slots, leases, host-global caps |
| `bun run test:unit` / `test:integration` / `test:e2e` | Slot-aware legacy runner | `ISE_TEST_ENV=t1|t2` acquires/releases lease; without it runs standalone direct path. Kept for compatibility; not wrapped to avoid recursive scheduler invocation. |
| `bun scripts/test/preflight.ts` (`test:preflight`) | Standalone diagnostic | Already invoked by suite wrappers; not meant to precede them |
| `bun run test:evidence` | Explicit evidence generation/check | Milestone-only usage documented |
| `bun test <file>` | Low-level internal | No admission; documented direct legacy path |
| `bun run build` / `test:artifacts` | Exclusive build boundary | Verified standalone; scheduler treats as exclusive when invoked by auto |
| Benchmark scripts (`scripts/benchmark/r04`, `r05`) | Exclusive resource lane | Isolated containers/databases; not run concurrently with tests |

No wrapper recursion, argument behavior or exit-code contract was changed.
