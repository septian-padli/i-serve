**Repo state:** clean `caching-refinement` HEAD `6504afe4b84e409d4717eaf049de96d67f21d6324ae1de2f98455567de3f7b0c`. Read-only audit; no files edited, no tests/builds/servers run.

## (a) RV-06 — F3 Late-Mount DOM Coverage

**Verdict: coverage gap, not a confirmed application defect.** Static audit shows the hook gates cached data and validates on mount/revalidation; the missing piece is a real-browser regression test for late-mount revalidation on `validateBeforeFetch` views.

**Code evidence**

- `src/lib/query/scoped-queries.ts:89-100` — `isValidationSettled(validation, key, trigger)` reusable only for matching key+trigger and non-idle/pending state; error state is settled (`foundation.test.ts:51-58`).
- `src/lib/query/scoped-queries.ts:344-357` — mount/key/resume effect skips only when settled; reads cached envelope from query cache.
- `src/lib/query/scoped-queries.ts:468-478` — effect deps include `validationSettled` and `query.dataUpdatedAt` (late cache-commit trigger).
- `src/lib/query/scoped-queries.ts:500-538` — cached envelope with mismatched validation renders derived `pending`; hook returns `status:'loading', data:null`, so cached restricted data is hidden.
- `src/lib/query/scoped-queries.ts:268-287` — `validateBeforeFetch` path validates access before the data fetch; unavailable snapshot throws before fetcher.
- Callers: `src/features/student/unit-detail-view.tsx:286-295` (`validateBeforeFetch: true`), `src/features/student/use-practice-content.ts:59-83` (unit + scenario both `validateBeforeFetch: true`). `src/features/student/learning-catalog.tsx:302-314` uses `accessFor` + `consistency`, not `validateBeforeFetch`.
- Existing coverage: pure predicate `src/lib/query/foundation.test.ts:42-58`; catalog delayed validation `e2e/r02-catalog.spec.ts:365-388`; catalog validation failure/retry `:390-413`; unit first-load validate-before-fetch `:415-441`; unit revisit cache reuse `:199-256`.

**Exact missing behavior**

`e2e/r02-catalog.spec.ts:415-441` tests the **first** unit load (`validateBeforeFetch` in `queryFn`). `:199-256` reopens cached unit detail but with normal access timing and asserts only reuse; it does not delay/fail `/api/v1/me/access*` on unit-detail remount. No test verifies that a client remount with a cached unit envelope hides the unit heading/content while access revalidation is pending, issues zero new unit data GETs, then renders cached data after success, and hides/evicts on failure. Catalog delayed/failure tests exercise the shared hook via the `accessFor` catalog query, not unit-detail/practice `validateBeforeFetch` paths.

**DOM test layer check**

`package.json` devDependencies contain `@playwright/test`, no `jsdom`/`happy-dom`/`@testing-library`. Existing component `.test.tsx` files use `renderToStaticMarkup` (e.g., `src/components/layout/shell-spacing.test.tsx:4`), which does not run effects. Real DOM test = Playwright E2E; no new dependency needed.

**Smallest deterministic regression test**

Recommend one new Playwright test in `e2e/r02-catalog.spec.ts` near line 415, using existing `signInStudent`/`gotoCatalog`/`track`/`EXTRA_UNIT_*` helpers and route latch (no fixed sleeps):

1. Sign in, open catalog, click unit link → await unit heading (populate unit envelope).
2. Navigate back to `/app/learning` → await cards.
3. `page.route('**/api/v1/me/access*', async route => { await gate.promise; await route.continue(); })` with `Promise.withResolvers`; `track(page)`.
4. Click unit link again (late mount with cached envelope).
5. Assert unit heading/restricted content has count 0; `poll` access log length ≥ 1; `log.detail` empty.
6. Resolve gate; assert heading visible; `log.detail` remains empty (cache reused after fresh validation).
7. Optional second arm or variant: abort access on remount → heading stays hidden, readable error + retry; after unroute, retry renders cached unit with `log.detail` empty.

This directly covers pending-gating + late-mount validation effect + zero data GET. E2E needs ready `t1` slot; runs serially.

## (b) RV-07 — Skipped Test Inventory

Unit run `G07-unit-t1.log` = 2175 pass / 4 skip across 195 files. Integration `G08`/`G09` = 57 pass / 2 skip each. Only source skip gates in `tests/` + `src/`: the three files below.

| Scope / env | Test name | File:line | Skip condition | Historical justification | Alternative coverage | Classification | Proposed disposition |
|---|---|---|---|---|---|---|---|
| Unit + Integration t1/t2 (2 tests; duplicated env runs are same 2) | `default list stays constant across page sizes` | `tests/integration/catalog-api.test.ts:845-856` | `test.skipIf(!statementInstrumentation)`; module-load probe `SELECT 1 FROM pg_extension WHERE extname='pg_stat_statements'` (`:57-68`) | Probe comment `:57-58`: `skipIf` evaluated at collection before hooks. Test-env Postgres `compose.test-env.yaml:15-25` has no `shared_preload_libraries=pg_stat_statements`; only benchmark profile preloads/creates extension (`scripts/benchmark/r0/ensure-postgres.ts:56`, `scripts/benchmark/r0/init-db.ts:90`) | R04/R05 benchmark harness SQL metrics; other catalog API tests still run | `ENVIRONMENT_CONDITIONAL` (also leaves SQL-count coverage gap in QA slots) | Keep guard; document. Do not force pass. If slot SQL assertions wanted later: approved test-env compose preload/create extension in isolated DB, or dedicated profile. |
| Unit + Integration t1/t2 (same 2) | `card page never fans out per card` | `tests/integration/catalog-api.test.ts:858-870` | same `!statementInstrumentation` | same | same | `ENVIRONMENT_CONDITIONAL` | same |
| Unit only (2 tests) | `rejects a corrupted completed Conversation score without rewriting it` | `tests/database/full-seed-integrity.test.ts:35-92` (`test` at `:36`) | `describe.skipIf(!enabled)`, `enabled = SEED_INTEGRITY_QA === '1'` (`:16`); also requires `COMPOSE_PROJECT_NAME='iserve-seed-qa'` (`:21-24`) | Deliberate opt-in destructive corruption test; runs only against isolated local full-seed Compose project, not ephemeral QA DB | `tests/database/seed-statistics-integrity.test.ts` (pure `compareSeedStatistics` checks); `scripts/database/seed-verify.ts:575-576`; `db:seed:verify` script | `ENVIRONMENT_CONDITIONAL` (intentional opt-in guard) | Keep guard; do not enable in routine CI/QA. Run only explicit isolated Compose job if owner schedules. |
| Unit only (same) | `rejects corrupted aggregate counts and remains read-only` | `tests/database/full-seed-integrity.test.ts:94+` (`test` at `:94`) | same | same | same | `ENVIRONMENT_CONDITIONAL` | same |

No `UNJUSTIFIED_SKIP`, `OBSOLETE_SKIP`, or `test.todo` in unit/integration. E2E skips are conditional (`e2e/audio-player.spec.ts:559`, `e2e/sign-in-methods.spec.ts:60`) and final `G13` was 158 passed / 0 skipped.

## (c) RV-08 — Lint and Contract Warnings

**ESLint (`G02-lint.log`, exit 0, 2 warnings)**

1. `scripts/benchmark/r06/media-reuse-bench.ts:126:5` — `'now' is assigned a value but never used` (`@typescript-eslint/no-unused-vars`). Declaration `let now = 1_000_000;` at `:87`; only use is `now += 1000;` at `:126` inside `measureTtsReuse` (the other `now` at `:30-63` is live).
   - **Safe narrow fix:** delete line `:87` and line `:126`. Dead variable; zero behavior change.
2. `src/features/student/activity-practice.tsx:454:6` — missing deps `copy.activity.resumeNoticeBody`, `copy.activity.resumeNoticeTitle`, `syncSessionIdentity` (`react-hooks/exhaustive-deps`). Effect body `:351-454` uses `syncSessionIdentity` at `:369` and copy strings at `:380-383`; `copy` from `:176`; `syncSessionIdentity` memoized `:318-336`.
   - **Option A (recommended, behavior-preserving):** latest-ref pattern, no rule disable. Add refs after `copy` / `syncSessionIdentity`:
     ```ts
     const activityCopyRef = React.useRef(copy.activity);
     activityCopyRef.current = copy.activity;
     const syncSessionIdentityRef = React.useRef(syncSessionIdentity);
     syncSessionIdentityRef.current = syncSessionIdentity;
     ```
     Use refs at `:369` and `:380-382`; keep deps array unchanged. Effect still triggers only on existing deps; always reads latest locale/toast text and callback.
   - **Option B:** append `syncSessionIdentity, copy.activity.resumeNoticeTitle, copy.activity.resumeNoticeBody` to deps. Simpler lint fix, but a live locale-copy change would rerun recovery and could re-fetch/reset restored session; not zero-behavior-change. Do not use unless verified.
   - **Option C:** leave as documented pre-existing warning (no app source change). Recommended if campaign must preserve measured app build identity.

**Redocly (10 warnings in `G04-contracts-verify.log`, exit 0)**

- `info-license`: `docs/contracts/generated/openapi.bundle.yaml:1` `#/info`; source `docs/api-spec.yaml:2-5` lacks `license`. No repo `LICENSE` file; adding a license is owner/legal decision. No safe narrow correction without inventing license metadata; changing rule to off is prohibited. **Disposition: documented residual; owner decides license.** If owner supplies license, add under `info` in `docs/api-spec.yaml`, regenerate bundle (`bun run contracts:bundle:write`), check generated types drift.
- `no-unused-components` x9 on `openapi.bundle.yaml:1`: `Decimal`, `IdempotencyKey`, `Empty`, `AnswerType`, `ProviderJudgment`, `VocabFeedbackOnly`, `ClientEvent`, `ServerEvent`, `NormalizedSpeechEvidence`. Canonical sources: `docs/contracts/common/{Decimal,IdempotencyKey,Empty}.schema.json`; `docs/contracts/schemas/{practice/AnswerType,assessment/ProviderJudgment,assessment/VocabFeedbackOnly,assessment/NormalizedSpeechEvidence,realtime/ClientEvent,realtime/ServerEvent}.schema.json`; registered in `docs/contracts/schema-registry.json:8,12,16,109,122,123,141,152,161`. All registry schemas are emitted into bundle by `scripts/contracts/lib/contracts.ts:210-231`; `scripts/contracts/check.ts:151` fixes count 168, `:179-184` requires exact bundle equality; generated `src/contracts/generated/api-types.ts` includes them. `redocly.yaml:4-5` intentionally sets `no-unused-components: warn` because WS schemas are consumed by `docs/contracts/realtime/conversation.yaml`, not HTTP ops. Removing/pruning components would change generated public contract artifact and contract build logic; adding fake HTTP refs would alter API surface.
  - **Disposition: documented residual; no safe narrow edit preserving public API and rules.** Do not edit generated bundle manually (`docs/contracts/README.md:7`).

## (d) Phase 3/4 Targeted Verification Plan

**Phase 3 (after minimal edits, if H0 approves them)**

- If benchmark dead-code edit: `bun run typecheck`, `bun run lint` (expect 0 warnings if activity-practice also fixed).
- If activity-practice ref edit: `bun run test:fast -- src/features/student/activity-practice.test.tsx`, plus `bun run typecheck`, `bun run lint`, `bun run format:check`.
- If new E2E added: check `bun run test:env:status t1` / `bun run test:env:doctor`, then `ISE_TEST_ENV=t1 bun run test:e2e -- e2e/r02-catalog.spec.ts` (serialized; wrapper runs preflight; no Garage).
- If contract/docs edited: `bun run contracts:verify` (expect existing 10 warnings unless owner fixes license/bundle design); `bun run contracts:test`; `bun run contracts:bundle` drift check.
- Docs-only residual updates: content/link/static consistency review only (per AGENTS); no application tests.

**Phase 4 (acceptance/freeze escalation only)**

- `bun run typecheck && bun run lint && bun run format:check`
- `bun run test:fast`
- `bun run contracts:verify && bun run contracts:test`
- Targeted E2E spec first; full gate only if H0 requires: `ISE_TEST_ENV=t1 E2E_REQUIRE_CROSS_BROWSER=1 bun run test:e2e`
- If `src/` app code changed, production build identity changes: `bun run build` then `bun run test:artifacts` (exclusive). If no app source change, do not claim a new build key. Avoid full regression/evidence rerun unless closure gate specifically demands it.

## (e) Risks / Limitations

- **Provenance risk:** editing `src/features/student/activity-practice.tsx` changes app source/build identity relative to measured candidate `25a04e08…`; any edit to scripts/tests is also a non-doc tree delta. Owner must accept test/script delta or authorize rebuild/remeasure. Safest low-risk set: do not touch app source in this phase; fix only dead benchmark variable if tree delta accepted; document remaining warning.
- **SQL skip residual:** t1/t2 ephemeral Postgres lacks `pg_stat_statements`, so two SQL-constant assertions never run in integration; only benchmark profile has extension. No fake passing or service enablement.
- **Redocly residual:** 10 warnings remain valid fail-open advisories, not errors. License warning cannot be resolved safely without owner license choice.
- **No DOM unit harness:** without new dependency, late-mount coverage must use Playwright and a ready `t1` slot; SSR `renderToStaticMarkup` tests cannot cover effects/query lifecycle.
- **Activity warning fix risk:** adding deps directly can rerun recovery on locale changes; latest-ref pattern preserves behavior but adds small ref plumbing. Leaving warning is behavior-safe but lint not warning-clean.
- **Read-only phase:** findings are source/log evidence only; no test or runtime reproduction was executed.
