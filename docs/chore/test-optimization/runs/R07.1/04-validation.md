# R07.1 — Validation

**Scope:** targeted validation only. Full `test:unit`, `test:integration`, `test:e2e`, `test:fast`, Playwright, production build, contracts verification, evidence gate, image builds, package installs and benchmarks were not run. Runtime validation was owned by the main agent; no worker executed Docker, DB or test commands.

## V0 — Baseline

Captured at `2026-12-21T21:31:42Z` before t1 creation: 8 logical CPUs / 16 GiB M1 Pro; system memory free 49%; swap 3939.00/5120.00 MiB used/free value 1181.00 MiB; `/` avail 37 GiB; Docker allocation 4 CPU / 3.825 GiB; existing development containers healthy (`iserve-foundation-postgres-dev-1` 5434, `iserve-foundation-garage-dev-1` 3900/3903, `iserve-ui-refinement-postgres-dev-1` 5534, `iserve-ui-refinement-postgres-test-1` 5533, `iserve-ui-refinement-garage-dev-1` 3910/3913), total observed developer container memory ~608 MiB; no t1 state root or 5600–5605 listeners. No developer databases were queried or mutated.

## V1 — Pure logic

| Invocation | Result |
|---|---|
| `bun test tests/test-env` before final review corrections | 59 pass / 0 fail / 180 expect |
| Final `bun test tests/test-env` after all corrections and added negative tests | **68 pass / 0 fail / 221 expect across 12 files** (0.991 s tool wall) |
| `bun run test:fast -- tests/test-env/config.test.ts tests/test-env/runner.test.ts tests/test-env/regression-negative.test.ts` | **18 pass / 0 fail / 86 expect**; fast allowlist eligibility verified |

Failure/retry: initial manifest entries were inserted into `KNOWN_EXCLUDED_TEST_FILES` instead of `FAST_TEST_FILES` and a targeted fast invocation rejected them; corrected classification, formatted, and reran targeted fast successfully.

## V2 — Initial t1 startup

First generation (`abec1f1b`): `bun run test:env:up t1` exited 0 in **7.112 s**. Compose project `iserve-testenv-t1-fd4ffe57`; container `iserve-testenv-t1-fd4ffe57-postgres-1`; volume `iserve-testenv-t1-fd4ffe57-pgdata-abec1f1b`; binding `127.0.0.1:5600->5432/tcp`; PostgreSQL healthy; `doctor` verified ownership, labels, loopback binding, secret/slot/generation parity and cluster identity `7721889407382487083`; no secrets printed. `status` showed `ready` and `lease: none`.

Failure/retry: an independent validation helper used the OMP executable path as if it were Bun, so its lease holder did not run and its subsequent `down`/`reset --confirm` commands removed the first run-created generation. No developer resource was touched; this was a guarded reset of run-created state. A fresh generation (`c7ec3c1e`) was created and used for the remaining checks; final post-review regression created generation `85a007fb`.

## V3 — Idempotent reuse

Second `bun run test:env:up t1` on `abec1f1b` returned `ready unchanged` in **1.446 s**. Container ID before/after identical (`1d0cddc60c6e`), volume name identical, no restart or recreation. `status`/`doctor` remained ready with lease none. Later, after a `down`/`up` cycle on `c7ec3c1e`, restart reuse took **7.454 s**, retained the same generation and all three volume names, recreated the PostgreSQL container, and retained cluster identity `7721890621833117739` (proving persisted volume/credential reuse).

## V4 — Targeted DB runner smoke

`ISE_TEST_ENV=t1 bun run test:unit -- tests/banners/banners-service.test.ts tests/banners/banner-image-service.test.ts`:
- **11 pass / 0 fail / 58 expect** in **3.102 s** tool wall; Bun internal 2.26 s.
- Preflight reported ephemeral database `iserve_qa_unit_mxxus4edau2y_test`; child ran `bun test ... --parallel=1`; mock storage and SMTP behavior retained.
- After invocation: only `postgres`, `iserve_testenv_t1_test`, `template0`, `template1` remained; lease file absent; status `lease: none`; PostgreSQL container reused.

Second minimal invocation: `ISE_TEST_ENV=t1 bun run test:unit -- tests/database/guard.test.ts`:
- **14 pass / 0 fail / 28 expect** in **0.857 s**; ephemeral database `iserve_qa_unit_mxxuscl3diw3_test` distinct from the banner database; cleanup verified again; same PostgreSQL container.

Additional DB-backed measurement invocation: `ISE_TEST_ENV=t1 bun run test:unit -- tests/database/fk-indexes.test.ts`:
- **4 pass / 0 fail / 15 expect** in **1.898 s** (Bun internal 724 ms); ephemeral database `iserve_qa_unit_mxxuz8c8rok4_test`; cleanup verified; PostgreSQL container cgroup `memory.peak` rose from 120,705,024 to 132,370,432 bytes during this invocation.

## V5 — Garage lazy startup and storage smoke

Ordinary DB executions above did not start Garage; status showed `garage: disabled` and only the PostgreSQL container existed. Explicit `bun run test:env:up t1 --garage` on `abec1f1b` took **8.856 s**; Garage became `running/healthy`, bound only `127.0.0.1:5601->3900/tcp` and `127.0.0.1:5602->3903/tcp`; volumes labeled and unique; `doctor` verified admin health and bucket identity; no development endpoint 3900/3903 or credential was used.

Storage smoke first attempt failed (0.674 s) with `did not round-trip the exact bytes written`: implementation compared a UTF-8 returned string to a hex string. Fixed the read conversion to UTF-8; retry passed in **0.672 s** (unique key `test-env-smoke/t1/abec1f1b/ce277a6c-fbe3-464f-ba18-d3b0b8812f5f.txt`). Current generation smoke later passed in **0.752 s** with key `test-env-smoke/t1/c7ec3c1e/4d02054f-743b-4068-b5a0-c63f05a1c098.txt`. Each smoke put/read/delete/verified absent, and left no synthetic object.

## V6 — Ownership and lease

Controls used actual t1 state but no destructive mutation by refused commands:
- Active lease holder PID 7629: status showed `classification: ready; lease: active`; `down t1` refused exit 1 (`Cannot stop ... leased by "v6-runtime-lease"`); `reset t1 --confirm` refused exit 1; competing `acquireLease` failed with `Test environment t1 is already leased`; after holder release status showed `lease: none`.
- `bun run test:env:reset t1` without `--confirm` exited **2** with `reset requires --confirm`.
- `bun run test:env:up t2` exited **2** with `Unsupported test environment slot "t2"`.
- A concurrent doctor invocation during an active lease correctly reported `active lease exists` and non-ok rather than silently ignoring it.
- Pure negative fixtures cover foreign labels, foreign project, foreign volume/network, missing labels, malformed metadata, non-loopback/untrusted Garage identity, development ports, occupied ports and reset guard.

## V7 — Failure recovery

- Failed child invocation: `ISE_TEST_ENV=t1 bun run test:unit -- tests/database/does-not-exist-r071.test.ts` exited 1 in **1.314 s**; ephemeral database was dropped, only template DB remained, lease file absent, PostgreSQL container reused. Repeated after review fixes: exit 1 in **0.733 s**, cleanup/lease verified again.
- Stale lease runtime check: injected valid lease record with dead PID 999999; status showed `lease: stale`, doctor returned non-ok with stale-lease issue; `up t1` cleared the proven-stale lease and returned ready; status `lease: none`, doctor ok, lease file absent.
- Stopped-environment fail-closed: after `down t1`, `ISE_TEST_ENV=t1 bun run test:unit -- tests/database/guard.test.ts` exited 1 with `Test environment is not ready (status stopped)` and did not fall back to development infrastructure or create a DB.
- Signal handling was statically corrected to abort setup and preserve unrelated listeners; no live SIGINT/SIGTERM kill was required because deterministic unit coverage plus code review covers the failure branches.

## V8 — Guarded reset and shutdown

- `down t1` on generation `c7ec3c1e` exited 0 in **2.138 s**, classified `stopped`, retained metadata/secrets and all three owned volumes, removed owned containers/network. Repeated `down t1` exited 0 with `unchanged` in **0.377 s**.
- Restart after down retained generation/volumes/cluster identity and took **7.454 s**; Garage remained lazy-disabled for plain `up t1`.
- `reset t1 --confirm` on owned generation `c7ec3c1e` exited 0 in **1.220 s**; owned containers, volumes, network, metadata and secrets were removed; status reported `absent` exit 1; repeated `down` exited **0 unchanged** in **0.119 s**.
- Final post-review live regression (generation `85a007fb`): `up t1` 7.222 s; doctor ready; guard DB invocation 14 pass in 0.909 s; failed invocation exit 1 in 0.733 s with clean DB/lease; `reset t1 --confirm` and final `down t1` completed; final status `absent`, down unchanged. Only empty `locks/` and `leases/` directories remain under the 0700 state root.

## V9 — Static validation

| Check | Result |
|---|---|
| `bun run typecheck` | 0 errors (final run 7.14 s tool wall). Earlier errors fixed: lease slot narrowing in `locking.ts`; test metadata literal typing. |
| Targeted ESLint (`scripts/test-env`, runner, tests/test-env, fast-suite) | 0 errors, 0 warnings after removing unused parameter. |
| Targeted Prettier check | All matched files pass. |
| Compose validation | `docker compose -f compose.test-env.yaml -p iserve-testenv-t1-validate config --quiet` exited 0 with synthetic validation-only values; no secrets in output. |
| `git diff --check` | Pass. |

## V10 — Final resource and cleanup audit

Final audit at `2026-12-21T22:41:42Z`: no t1 containers, volumes, networks, listeners on 5600–5602, leases, processes, metadata or secret files. State root exists only with empty `locks/` and `leases/` directories (0700). All pre-existing development containers remain healthy with unchanged identities/ports; Docker local volume total remained 38 / 4.079 GB; development containers ~608 MiB unchanged. Host free memory was 45%, swap used 3109.94/4096 MiB, disk available 35 GiB. Docker image count/size changed externally during the session (48/22.33 GB → 51/22.48 GB; a new unrelated `9routerx-sec005` image was observed); R07.1 pulled no images and removed all its own resources. No temporary instrumentation remains.

## Not run / not claimed

Full `test:unit`, `test:integration`, `test:e2e`, full `test:fast`, Playwright, production build, contracts verification, `test:evidence`, Docker image builds, package installs, template cloning, t2/t3, app/realtime standby, parallel worker experiments and historical benchmark reruns were not run. Runtime CLI signal injection was not run; static and unit coverage is recorded.
