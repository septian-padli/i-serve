9router/opg/subq-savant-1.4-free

# R06.0 measurement methodology (Worker E)

Static-only review. I could not execute anything (no shell, no tests, no hashing); all run-time
procedures below are specified for the main agent to execute.

Prior environment context (R04/R05 validation records): Bun 1.3.14, macOS arm64, local PostgreSQL
on loopback port 5434, ephemeral QA/E2E databases created and dropped by `run-suite.ts`.
Observed baselines: `test:fast` ~6-7 s, grouped DB-backed unit run ~12 s, Playwright E2E
~1.9 min, production build ~41 s. R06 should reuse the same wrapper and environment, not a
different database or server.

## 1. Clock model and event format

Two processes, two clocks:

- **Wrapper clock** (`run-suite.ts` process): `performance.now()` (monotonic, ms float).
- **Child clock** (`bun test` or Playwright process): `performance.now()` (monotonic, ms float).

`performance.now()` origins are process-local and unrelated. Never subtract a child timestamp
from a wrapper timestamp, and never subtract timestamps across child pids: `bun test --parallel>1`
runs several worker processes, each with its own clock. Each record carries
`clock: "wrapper" | "child"` and `pid`; the child inherits a `R06_RUN_ID` and `R06_ROLE=child`
env marker so records can be joined by run id and aggregated per pid.

Event shape (one JSON object per line, `.tmp/r06/instrumentation/events.jsonl`):

```json
{"ts":0,"runId":"r06-<stamp>","clock":"wrapper","pid":123,"phase":"D","event":"start|end|mark",
 "durMs":0,"inclusive":true,"parent":"A","testFile":null,"testName":null,"meta":{}}
```

Rules: buffer records in memory, flush on `process.on('exit')` and in the wrapper `finally`;
append-only JSONL; no query text, no URLs with passwords, no SMTP credentials, no email addresses.
Gate on `R06_PROFILE=1`. `R06_PROFILE_OUT` overrides the directory. Off by default: zero behavior
change beyond one env check.

## 2. Phase map (A–T)

| ID | Phase | Where measured | How | Clock | Inclusive? |
|---|---|---|---|---|---|
| A | wrapper wall | `run-suite.ts:103` entry → `:222` return | `t0` first line of `runSuite`, `t1` before `return exitCode`; `A0` process-start mark at module top gives full wrapper process wall | wrapper | inclusive root |
| B | runner init | `:103` → `:136` | mark after template/dev URL checks and `assertIsolatedTestDatabase` | wrapper | yes |
| C | env prep (target) | `:136` → `:138` | `replaceDatabase` + `createDatabaseName` + `new SQL` | wrapper | yes |
| D | DB creation | before role query `:154` → after `:173`/`:174` | span around role probe + `CREATE DATABASE`; split `D1 role-probe`, `D2 create-db` | wrapper | yes |
| E | SMTP init | `:176` | span around `startTestSmtpServer()` | wrapper | yes |
| F | preflight | `:183` | span around `runPreflight(...)`; sub-marks `F1 files`, `F2 probe` inside `preflight.ts:269`, `:311` | wrapper | yes |
| G | child startup | `:175` → `:194` | `G0` child env at `:175-182`; `G1` spawn at `:186-193`; `G2` exit wait at `:194` | wrapper + child | yes (wrapper side) |
| H | module/preload init | child preload start → first test module | child marks in `test-smtp.ts:21`, `offline-ai.ts` import already evaluated | child | yes |
| I | schema reset | `helpers.ts:35-37` | span around the three `DROP SCHEMA` statements | child | yes |
| J | first migration | `helpers.ts:38` → `migrate.ts:19` first call | span around first `runMigrations`; nested `J1 lock`, `J2 drizzle migrate` | child | yes |
| K | replay | `helpers.ts:39` | span around second `runMigrations` | child | yes |
| L | seed | seed helper calls (`createProfile` `helpers.ts:42`, sealed fixtures) | automatic span per exported helper | child | yes |
| M | auth/account fixture | signUp/signIn/markVerified calls in auth tests | per-test span via hook wrapper or helper instrumentation | child | yes |
| N | domain fixture | `createSealed*`, `createConversation*`, `createReadyAudioAsset` | same helper wrapper | child | yes |
| O | test body | per `test()` callback | hook/test wrapper (section 4) | child | yes |
| P | teardown | `afterEach`/`afterAll` callbacks | hook wrapper | child | yes |
| Q | connection shutdown | child hooks + `:217` | `Q1` `client.close()` / `sql.close()` in `afterAll` (e.g. `banners-service.test.ts:77`, `banner-image-service.test.ts:88`, `accounts-uniqueness.test.ts:60`); `Q2` `admin.close()` at `:217` | child + wrapper | yes |
| R | SMTP shutdown | `run-suite.ts:218` | span around `smtp.close()` | wrapper | yes |
| S | DB drop | `:201-215` | span around drop attempts; mark `S1 force`, `S2 plain`, `S3 failed` | wrapper | yes |
| T | unattributed | `A − (B..F, G, R, S, Q2)` and `CW − (H..Q1)` | computed, not measured | derived | remainder |

`resetAndMigrate` is one inclusive span `RM`; report `RM = I + J + K` and list children
separately. `J` is the first `runMigrations` call only; `K` is the replay. Do not count `J`/`K`
under `L`. `CW` starts when the first preload runs, so it excludes process spawn and exec.
Per-test-file module import cost cannot be separated from the first hook/test of that file
without instrumenting the loader; mark it UNMEASURED and report file order instead.
`L` covers helper fixtures only. Tests that call seed modules directly (for example
`tests/database/seed.test.ts`, `tests/auth/seed-accounts.test.ts`) stay inside `O` unless the
specific exported seed function is wrapped; mark `L` partial for those files. `M` is partial for
the same reason: auth API calls (`signUp`, `signIn`, `markVerified`) are only separable if the
auth test's local helpers are instrumented; otherwise mark `M` UNMEASURED and let it sit in `O`.

## 3. Nesting and accounting rules

1. Every span is **inclusive** by default. Exclusive duration is computed:
   `exclusive = inclusive − sum(direct children)`. Report both.
2. Parent/child relations are explicit in the record (`parent`), never inferred by timestamp
   overlap alone.
3. Wrapper phases B–F, G, Q2, R and S are children of A. The child process has its own root
   `CW` (child wall: preload start → exit flush). H, RM (I+J+K), L, M, N, O, P and Q1 are
   children of CW. They are **not** subtracted from A. Compute `G_wrapper` (spawn → exit) and
   `CW` separately, and report `process overhead = G_wrapper − CW` (includes exec/exit, so it is
   an upper bound). M/N nest under O when they run inside a test body.
4. Preflight overlap: `runPreflight` probes the ephemeral DB after it was created (D). F is a
   sibling of D, never nested inside it. F's probe (`F2`) opens a second connection; it is not
   part of D.
5. Hook timing includes every awaited call inside the hook (fixtures, `resetAndMigrate`, close).
   It never includes framework scheduling before/after the callback.
6. Test body `O` includes queries and business logic; pure `expect()` assertion cost is not
   separated unless a per-assertion hook exists (it does not). Mark assertion-only cost
   UNMEASURED.
7. Teardown `P` includes `afterEach` and `afterAll`; `Q` is a child of `P` when close happens in
   a hook. Cleanup in the wrapper `finally` (`S`, `R`, `admin.close`) is a child of A.
8. Failed or interrupted runs keep the same tree; mark `meta.status = "failed" | "interrupted"`.
9. Do not double count: a phase appears once as a span and once as a child of its parent. Sums
   are computed from the tree, not from a flat list.
10. Unattributed `T` is a remainder only. If `T` is negative, clocks or parent links are wrong;
    report it, do not clamp silently.

## 4. Per-test and hook timing in Bun

`bun:test` exposes `beforeAll/beforeEach/afterAll/afterEach` but no public per-test start/end
event. Safest mechanisms, in order:

- **Preferred (O, P, M, N):** a test-only instrumentation module imported at the top of a
  selected file that wraps `test` and the four hook functions before declarations run:
  `wrap('test', cb)`, `wrap('beforeEach', cb)` … Each wrapper records start/end around
  `await cb()`, rethrows the same error, and returns the callback's value. Hook order and
  registration order are unchanged because wrapping happens at import time and each call is
  still registered exactly once.
- Bun may also accept `test(name, { timeout }, cb)`; the wrapper must preserve the overload by
  passing all original arguments through (`(...args) => { const cb = args.at(-1); ... }`).
- **Alternative (lower risk, coarser):** instrument only `tests/database/helpers.ts` and the
  auth/seed helpers. This yields fixture and migration cost but cannot separate O from P.
- If a file is not in the instrumented set, mark O/P UNMEASURED for it rather than guessing.
- E2E (`bun --bun playwright test`) does not use `bun:test` hooks. For E2E, H–Q are UNMEASURED
  except app-server startup visible in Playwright output; measure the wrapper phases only.
- `test:fast` goes through `run-fast.ts` and `bunfig.fast.toml`, not `run-suite.ts`. Its child
  phases are UNMEASURED unless `run-fast.ts` gets the same temporary instrumentation.

Do not monkey-patch `bun:test` internals, do not reorder hooks, do not alter assertions, do not
add sleeps, do not change timeouts.

## 5. Database safety and isolation

- Wrapper already enforces: test-named DB, distinct from `DATABASE_URL`, loopback unless
  explicitly allowed (`guard.ts` `assertIsolatedTestDatabase`). Record the normalized target
  (`host:port/database`) without credentials in the event meta.
- Each run gets a fresh, run-owned ephemeral DB named by `run-suite.ts:137-139`
  (`iserve_qa_<mode>_<stamp>_test` / `iserve_e2e_<stamp>_test`). Never reuse.
- SMTP is loopback-only (`test-smtp-server.ts:98` binds `127.0.0.1:0`); no external calls.
  Events record port only, never SMTP user/password.
- Pre-run check: `SELECT datname FROM pg_database WHERE datname = '<planned>'` must be empty
  (the name is generated inside the wrapper; log it as a mark).
- Post-run check (main agent, outside the wrapper):
  `SELECT datname FROM pg_database WHERE datname LIKE 'iserve_qa_%_test' OR datname LIKE 'iserve_e2e_%_test'`
  must return only pre-existing templates, never this run's name.
  `lsof -nP -iTCP:<smtpPort> -sTCP:LISTEN` and the E2E ports 3100/3101 must be empty.
  No leftover `bun test` / Playwright / Next server children of the run.
- Cleanup is deterministic: drop in `finally`, force first then plain, close admin and SMTP in
  nested `finally`. Record failures as events, never hide them.

## 6. Source restoration evidence

Instrumentation is temporary and reversible.

1. Before edits: `git status --porcelain=v1` and `shasum -a 256` (or `sha256sum`) of every
   touched file into `.tmp/r06/instrumentation/hashes-before.txt` (main agent runs this; I
   cannot).
2. Edits are additive and env-gated, each marked `// R06-INSTRUMENT`.
3. After the campaign: hash again into `hashes-after.txt`;
   `git diff --stat` and `git diff -- <each file>` saved as evidence.
4. Restoration: remove only the marked hunks, or `git checkout -- <explicit file list>`.
   Never `git reset --hard`, never `git clean`, never stash/restore unrelated work.
5. Prove restoration: `hashes-after-restore.txt` must equal `hashes-before.txt`, and
   `git status --porcelain` must show no touched file.

## 7. Risks

- **Timing distortion:** wrapper spans and JSONL flushes add overhead. Buffer in memory, flush
  once at exit; keep spans coarse. Record `overheadMs` for the flush itself.
- **Tiny samples:** per-test spans can be sub-ms. Need ≥5 repetitions per test file and report
  median + p95 + n; do not rank on a single run.
- **Warm vs cold:** first migration (`J`) is cold; replay (`K`) is warm. Label them, never merge.
  First file in a process pays module init; later files do not. Report per-file position.
- **Competing workloads:** never run the profile beside dev servers, other agents' tests, or the
  E2E app. Record `--parallel` mode; the wrapper defaults to `--parallel=1`.
- **SQL logging:** do not log query text or parameters. If needed, log only a fingerprint
  (statement tag + duration). Prefer span timing over SQL logging.
- **Privacy:** no emails, tokens, cookies, passwords, or DB URLs with credentials in events.
  Synthetic fixture ids only.
- **Cross-clock math:** any number that subtracts child from wrapper timestamps is invalid.
- **Hook wrapper risk:** if wrapping changes overload behavior, fall back to helper-level
  instrumentation and mark O/P UNMEASURED.

## 8. Exact temporary edit list

All edits are additive, marked `// R06-INSTRUMENT`, and removed after the campaign.

1. **New temporary module** `scripts/test/r06-profile.ts` (delete after): exports
   `r06Start(phase, parent, meta?) -> end`, `r06Mark(phase, parent, meta?)`,
   `r06Flush()`, and `r06WrapHook(name, cb)`. No imports from app code. Reads
   `R06_PROFILE === '1'` once; otherwise every function is a no-op returning the callback
   unchanged. Uses `performance.now()` and `process.pid`; buffers in an array; flushes JSONL on
   `process.on('exit')` and when `r06Flush()` is called explicitly.
2. `scripts/test/run-suite.ts`:
   - add `import { r06Start, r06Mark, r06Flush } from './r06-profile';` after `:12`;
   - in `childEnvironment` (`:46`), set `R06_ROLE: 'child'` and forward `R06_RUN_ID` /
     `R06_PROFILE` / `R06_PROFILE_OUT` (the loop already copies existing env; add the role);
   - `:103` `const endA = r06Start('A', undefined, { mode });`
   - `:103` `const endB = r06Start('B', 'A');` … end after `:136`;
   - `:136` `const endC = r06Start('C', 'A');` … end after `:138`;
   - `:154` `const endD1 = r06Start('D1', 'A');` … end after role query;
   - before `:173` `const endD2 = r06Start('D2', 'A');` … end after `:174`;
   - `:176` `const endE = r06Start('E', 'A');` … end after `startTestSmtpServer`;
   - `:175-182` `r06Mark('G0', 'A')` around `replaceDatabase`/`childEnvironment`;
   - `:183` `const endF = r06Start('F', 'A');` … end after `runPreflight`;
   - `:186` `const endG = r06Start('G1', 'A');` … end after `Bun.spawn`;
   - `:194` `const endG2 = r06Start('G2', 'A');` … end after `child.exited`;
   - `:201` `const endS = r06Start('S', 'A');` … end after drop attempts;
   - `:217` `const endQ2 = r06Start('Q2', 'A');` … end after `admin.close`;
   - `:218` `const endR = r06Start('R', 'A');` … end after `smtp.close`;
   - in `finally`, after the last close: `r06Flush(); endA();` (end after flush so flush cost is
     inside `meta.overheadMs`, not T).
3. `scripts/test/preflight.ts`: after `:269` `r06Mark('F1', 'F')`; around `:311`
   `const endF2 = r06Start('F2', 'F');` … end after `probeDatabase`.
4. `tests/database/helpers.ts`:
   - `:12` `databaseUrl()` is called many times; count calls with `r06Mark('L:databaseUrl', 'L')`
     instead of a span.
   - `:34` `const endRM = r06Start('RM', 'CW');`
   - `:35-37` `const endI = r06Start('I', 'RM');` … end;
   - `:38` `const endJ = r06Start('J', 'RM');` … end; `:39` `const endK = r06Start('K', 'RM');` … end;
   - end `RM` last.
   - Wrap each exported fixture helper body (`:42` `createProfile`, `createSealed*`,
     `createConversation*`, `createReadyAudioAsset`) with `r06Start('<phase>', 'CW')`:
     `M` for `createProfile`, `N` for the rest. If hook wrapping is on, they nest under O.
5. `scripts/database/migrate.ts`: `:18` `J1 lock`, `:19` `J2 migrate`, `:22` `J3 unlock`,
   `:24` `J4 close`, all children of `J`.
6. Child root `CW`: in `tests/setup/offline-ai.ts:1` (first preload, so earliest child point)
   `const endCW = r06Start('CW', undefined, { pid: process.pid });` gated on
   `R06_ROLE === 'child'`, and `process.on('exit', () => { r06Mark('CW end'); r06Flush();
   endCW(); })`. `run-suite.ts` imports this file too, so the role gate is required.
7. `tests/setup/test-smtp.ts`: `:21` `r06Mark('H1 preload-smtp-decision', 'H')`; `:30`
   `const endSmtpLocal = r06Start('H2 smtp-local-start', 'H');` … end after server start.
   In runner-owned mode (`:26-28`) mark `H2 reuse-parent` with port only.
8. Selected test files (only if hook wrapping is approved): replace the `bun:test` import with
   `import { test, beforeAll, beforeEach, afterAll, afterEach } from '../../scripts/test/r06-test'`
   and keep `describe`/`expect` from `bun:test`. `scripts/test/r06-test.ts` re-exports wrapped
   functions; when `R06_PROFILE !== '1'` it re-exports the originals by identity.

Hashes: before/after via `shasum -a 256` (or `sha256sum`) into
`.tmp/r06/instrumentation/hashes-*.txt` (main agent).

## 9. Repetition and reporting protocol

- One warmup run per mode (discarded), then at least 5 measured runs per selected suite.
- Fixed environment: same Bun version, same machine, no dev server, no other agent tests,
  `--parallel=1` unless the parallel path is the thing measured.
- Record metadata once: Bun version, commit SHA, mode, test file order, `R06_PROFILE_OUT`.
- Report per phase: `n`, median, p95, min/max, and share of parent. Report per test file:
  hook total, test-body total, fixture total, and count of tests.
- Keep cold (`J`, first file module init) separate from warm (`K`, later files).
- Acceptance: the phase tree sums to A within the measured flush overhead, and T is small and
  explained. If T > 10% of A, investigate before drawing conclusions.
- Raw JSONL and the summary stay under `.tmp/r06/instrumentation/`; nothing is committed.
