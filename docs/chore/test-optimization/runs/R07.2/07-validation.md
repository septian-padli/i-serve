# R07.2 — Validation

## V0/V1/V2

Baseline: t1 absent; three developer containers healthy/untouched; no 5600–5799 listeners; swap 2837.94/4096 MiB used; ~33 GiB free; Chromium headless shell present.

Pure/infrastructure regressions: final grouped command `bun test tests/test-env tests/verification/artifact-boundary.test.ts tests/verification/docker-image-packaging.test.ts`: **181 pass / 0 fail / 718 expect across 21 files**. Focused correction tests: 36 pass / 147 expect. Coverage includes unchanged/edit/untracked/deleted/renamed/lockfile, Next env precedence/dotenv expansion, repeated-call env baseline isolation and production-mode env selection, build/runtime env split, docs/test-only edits, public hash separation, missing/malformed/cross-root/corrupt manifest, input mutation, lock contention, static/server chunk corruption and deletion, managed ports/credentials/output/overrides/cookie prefix, Docker runner copies guarded start dependencies.

## V3/V4

- Final t1 up: **6.76 s**, generation `965dd11e`, PostgreSQL 127.0.0.1:5600, Garage disabled.
- Production builds: initial pre-review 10.38 s (`ed10b3ba2656`); post-first-review rebuild 8.55 s (`57bde6d37e5a`, BUILD_ID `MAnXbjmqr_CPcYqSJMPxr`); final rebuild after artifact-tree expansion to `.next/server`: **8.66 s internal / 8.83 s wall** (`57bde6d37e5a`, BUILD_ID `6nt24hGtR9KpL-PpziDsR`, builtAt `2026-12-22T01:06:38.821Z`). Each rebuild was required by a manifest schema/package change, not relocation. Final `test:artifacts`: 8 checks passed.
- Final fingerprint 106 ms; manifest + 2088-file artifact-tree verification 361.5 ms.

## V5/V6 targeted E2E

Selection: `e2e/banners.spec.ts -g "Lecturer creates"` (real Next start, Lecturer auth, DB CRUD/upload; realtime started and identity-probed).

- Fresh managed final: **1 passed (18.8 s Playwright; 19.08 s child; 21.79 s total)**. Setup: create-db 43 ms, preflight 133 ms, migrate 340 ms, bootstrap 1240 ms, direct seed 173 ms; startup-to-setup 1383 ms; app identity 174 ms; HTTP fixtures 13548 ms; realtime probe 142 ms.
- Build-reuse final: **1 passed (18.7 s Playwright; 18.96 s child; 21.81 s total)**. Setup: 33/135/1675 ms (329/1222/124); startup-to-setup 1405 ms; identity 182 ms; HTTP fixtures 13505 ms; realtime probe 141 ms.
- Reuse proof: manifest before/after identical (`57bde6d37e5a…`, `6nt24hGtR9KpL-PpziDsR`, same builtAt, tree fileCount 2088, roots `.next/static,.next/server`); no build ran.
- Final cleanup: t1 reset absent; no lease/listener/managed processes; `.tmp/e2e-runs` removed; developer containers unchanged.

## Failed attempts / extra invocations

Pre-review: duplicate fixture sign-in hit 10s limiter; realtime probe targeted finished fixture session (409); Node HTTP 101 delivered via response event; fixed. First review correction run: extra probe sign-up/sign-in caused 429; fixed by single fixture session prerequisite before realtime probe. Reviewer re-review required two rounds: fixed missing server chunks/server-root artifacts, Docker start wrapper inclusion, and env-loader global baseline/production-mode issues. Three production builds occurred; second and third were required by manifest schema/package changes, not relocation. Resource-sampling invocation was extra only to capture Next/Chromium RSS.

## V7 negatives

Deterministic isolated coverage: stale/missing/corrupt/cross-root manifest; static/server chunk corruption and missing files; input mutation; concurrent lock; port exhaustion; unsafe URL/command/realtime-URL/reuse/queue overrides; same-port rejection; unique credentials/cookie prefix; direct artifact guard; Docker packaging copy assertions. Existing R07.1.1 locking/recovery/ownership/ports tests remain green. No owner artifact damaged.

## Static

Final after last edit: typecheck 0 errors; targeted ESLint 0 errors/0 warnings; targeted Prettier pass (CSV excluded); `git diff --check` pass.
