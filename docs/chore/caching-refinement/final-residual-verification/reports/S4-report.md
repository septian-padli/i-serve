**State:** HEAD `6504afe` clean, branch `caching-refinement`. Read-only audit done. No edits, no test runs, no providers touched.

# RV-07 — Skipped-test audit

Evidence basis: log counts (G07 line 206 `4 skip`; G08/G09 `2 skip` each) + skip markers in source. Logs do not name skipped tests, so name mapping is decomposition inference `[INFERENCE]`; the only decomposition that fits the counts is below. Cross-confirmed by `docs/chore/test-optimization/audit-a01-a02/01-executive-summary.md:172` (F-012: exactly 2 full-seed + 2 catalog opt-in tests).

| ID | Test name | File:line | Skip condition | Required environment | Affected behavior | Historical justification | Alternative coverage | Classification | Disposition |
|---|---|---|---|---|---|---|---|---|---|
| S1 | `rejects a corrupted completed Conversation score without rewriting it` | `tests/database/full-seed-integrity.test.ts:36` | `describe.skipIf(!enabled)` at `:35`, `enabled = process.env.SEED_INTEGRITY_QA === '1'` at `:16` | `SEED_INTEGRITY_QA=1`, full-seeded isolated `iserve-seed-qa` Compose DB (`COMPOSE_PROJECT_NAME`, `DATABASE_URL`; guards at `:17-31`) | Assessment integrity: deterministic Conversation score must be rejected read-only, no rewrite | Added 2026-12-17 `bb45565` seeder remediation; passed 2/2 in isolated env per `docs/chore/full-local-database-seeder/final-verification.md:60` | `bun run db:seed:verify` uses same verifiers (`scripts/database/seed-verify.ts:575-576`) in seeder workflow; no automated suite coverage | ENVIRONMENT_CONDITIONAL | KEEP. Documented opt-in. No mock/fixture substitute: depends on full-seed rows keyed `local-full-seed:v1:conversation:001` (`:40-44`) |
| S2 | `rejects corrupted aggregate counts and remains read-only` | `tests/database/full-seed-integrity.test.ts:94` | Same describe gate | Same | Student statistics aggregate consistency, read-only rejection | Same `bb45565`; same final-verification evidence | Same: `db:seed:verify` | ENVIRONMENT_CONDITIONAL | KEEP |
| S3 | `default list stays constant across page sizes` | `tests/integration/catalog-api.test.ts:845-846` | `test.skipIf(!statementInstrumentation)`; probe at `:59-70` checks `pg_stat_statements` in `pg_extension` | Postgres with `pg_stat_statements` preloaded and extension created | N+1 guard: SQL statement count constant for unit list across page sizes 1..100 | Added 2026-12-20 `5424a20`; documented F-012 as protected conditional gate | Benchmark SQL-count evidence (`scripts/benchmark/r0/*`, `r05` rows in `quality-gate-results.md`); no automated regression guard | ENVIRONMENT_CONDITIONAL | KEEP. Cannot enable by fixture: `compose.test-env.yaml:15-25` Postgres has no `shared_preload_libraries`; CI service `postgres:18.3-trixie` (`.github/workflows/quality.yml:62-72`) does not preload it either. Client-side SQL wrapper possible but not equivalent; follow-up only |
| S4 | `card page never fans out per card` | `tests/integration/catalog-api.test.ts:858-859` | Same | Same | N+1 guard for card page; one card must not cost less SQL than six | Same | Same | ENVIRONMENT_CONDITIONAL | KEEP |

Unique cases: **4** (S1-S4). No double counting.

Per-env occurrence:

| Run | Skips | Cases |
|---|---:|---|
| G07 unit t1 (`quality-gate-results.md:11`) | 4 | S1, S2, S3, S4 |
| G08 integration t1 (`:12`) | 2 | S3, S4 |
| G09 integration t2 (`:13`) | 2 | S3, S4 |
| G13 E2E (`:17`) | 0 | conditional `test.skip` at `e2e/audio-player.spec.ts:559`, `e2e/sign-in-methods.spec.ts:60` not taken |

Garage tests (`tests/garage/audio-pipeline.test.ts:70`, `tests/garage/lifecycle.test.ts:47`) ran in G07, not skipped: Docker `29.8.0` and image `dxflrs/garage:v2.6.0` present now, and 4 total skips leaves no room for their 5 tests `[INFERENCE]` for run time. No obsolete or unjustified skip found.

# RV-08 — Warnings

ESLint (G02, exit 0; `quality-gate-results.md:5` calls them pre-existing):

| # | Location | Rule | Relevance | Safe minimal correction | Contract impact |
|---|---|---|---|---|---|
| E1 | `scripts/benchmark/r06/media-reuse-bench.ts:126` (`now += 1000`; declared `:87`) | `@typescript-eslint/no-unused-vars` | Dead variable in benchmark only; no behavior | Delete `:87` and `:126` (diff A) | None |
| E2 | `src/features/student/activity-practice.tsx:454` | `react-hooks/exhaustive-deps` | Effect `:351-454` uses `copy.activity.resumeNoticeTitle/Body` (`:380,382`) and `syncSessionIdentity` (`:369`) but omits them. Potential stale capture; not proven user-visible | Add three deps (diff B). `copy` values are stable strings from module constant (`src/features/student/student-copy.ts:2179-2181`); `syncSessionIdentity` changes only when `profile.slug` changes (`activity-practice.tsx:318-332`, stable callbacks `:295-307`, `:266-271`) | None |

Redocly (G04, exit 0; `quality-gate-results.md:6`):

| # | Location | Rule | Assessment |
|---|---|---|---|
| R1 | `docs/api-spec.yaml:2-5` info lacks `license` | `info-license` | Metadata only; no API behavior. No `LICENSE` file and `package.json:4` only `"private": true`, so naming a license is an owner/legal decision. Residual unless approved (diff C) |
| R2-R10 | bundle components `Decimal`, `IdempotencyKey`, `Empty`, `AnswerType`, `ProviderJudgment`, `VocabFeedbackOnly`, `ClientEvent`, `ServerEvent`, `NormalizedSpeechEvidence` | `no-unused-components` | Structural, not a defect. All 9 are registry schemas (`docs/contracts/schema-registry.json:8,12,16,109,122,123,141,152,161`) injected into components by `scripts/contracts/lib/contracts.ts:211,229`. `ClientEvent`/`ServerEvent` are used by realtime docs (`docs/contracts/realtime/conversation.yaml:24-25`); several feed runtime DTO parity (`G04` log: `answerType`, `providerJudgment`, `normalizedSpeechEvidence`, `clientEvent`, `serverEvent`). Rule already intentionally `warn` with rationale (`redocly.yaml:4-5`). Removal would change generated types/bundle surface. KEEP as documented residual |

No incorrect runtime behavior found in any warning.

# Exact minimal diffs

**A. `scripts/benchmark/r06/media-reuse-bench.ts`** (no behavior change)
```diff
@@ -86,7 +86,6 @@
 async function measureTtsReuse() {
-  let now = 1_000_000;
   const generator = new MockTtsGenerator();
@@ -124,7 +123,6 @@
     if (scopeMiss) throw new Error('cross-unit TTS reuse accepted');
     latencies.push(performance.now() - started);
-    now += 1000;
   }
```

**B. `src/features/student/activity-practice.tsx:454`**
```diff
-  }, [storageKey, unitSlug, scenarioSlug, recoveryNonce]);
+  }, [
+    storageKey,
+    unitSlug,
+    scenarioSlug,
+    recoveryNonce,
+    copy.activity.resumeNoticeBody,
+    copy.activity.resumeNoticeTitle,
+    syncSessionIdentity,
+  ]);
```

**C. `docs/api-spec.yaml:4-5`** — only after owner picks license text
```diff
   version: 1.0.0
+  license:
+    name: Proprietary
   description: Contract-first proposed implementation baseline. Academic/PoC dependencies remain gated. See contracts/README.md.
```
Then regenerate bundle: `python verification/validate_contracts.py --write-bundle` (canonical writer, `scripts/contracts/README.md:48`) or `bun run contracts:bundle:write`. Bundle is one canonical line, so its diff is large by construction; no other generated file should change.

# Verification commands for H0

After A+B:
```bash
bun run lint
bun run typecheck
bun run test:fast -- src/features/student/activity-practice.test.tsx
bun run test:fast -- src/features/student/student-views.test.tsx
bun run format:check
```

After C (owner-approved only):
```bash
python verification/validate_contracts.py --write-bundle
bun run contracts:verify
bun run contracts:test
bun run format:check
```

# Residuals

- 4 conditional skips: keep. Enabling S3/S4 needs Postgres preload change, not a fixture; enabling S1/S2 needs the isolated seeded QA stack.
- 9 unused-component warnings: intentional registry-wide bundling; keep.
- `info-license`: owner decision; no safe autonomous edit.
