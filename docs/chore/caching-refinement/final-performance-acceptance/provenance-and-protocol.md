# Provenance, Semantics, and Frozen Protocol
## Candidate freeze (PA-01)
| Role | Commit | Tree |
|---|---|---|
| Frozen candidate HEAD | `25a04e08e19caf2107d82adc80998a05d089406be026f64031bc0b56c5810178` | `6e0c203200cc701e1ce9739a36f348d6d224f9ca1baa795cb794a3ece036ce47` |
| Baseline B | `bb7e2dfb25b02f5c36bab3b7a589f350fd605182a1c42e0f6c40fa7e7009c59f` | `2ee33409d1ba8986a2bc730dcdcf6ec47803699766c5ee29eef869049c23c486` |
| Historical measured C | `cae39adfc1a6eca7d9244408184b78059edeea11c63f231e922db66bc68cc39d` | `afce72c5864d1ceea8916aec53b7c0e1a827a92a833c42b059b471459f00709c` |
| Previous measured F | `13d7f482a89a69a1d98a39a5a5c85d5d588d8d8c2d3df109d67428c60dd8d1c7` | `6e93444a40a813d1b95a3fbce43c876332ee56670d01a285a5a83402fd66aeb6` |
- Branch `caching-refinement`; local HEAD matched the external preparation reference `25a04e08...`; tree clean at freeze.
- Ancestry chain: `B ⊂ F ⊂ C ⊂ HEAD`; merge-base(B,HEAD)=B. B is a valid baseline arm for a fresh paired campaign under the HEAD harness, not a runtime-equivalent baseline.
- C→HEAD is 74 files / 22 commits, not documentation-only: it adds conversation objective lifecycle/AI/realtime runtime, learning-content verification dependencies, conversation contracts, and practice fixture data. C evidence is not HEAD-applicable.
- Lockfile `bun.lock` SHA-256 `2640af9116199d29e823642530d97f2899ba0df4605b79004735a63fbdc942ae` identical at B/F/C/HEAD; `package.json` differs only by added `test:auto` script; `next.config.ts`, `tsconfig.json`, `bunfig*.toml`, `drizzle/` schema and R04 seed-fixtures blob unchanged.
- Frozen HEAD measured build: key `0e9493d5276c`, BUILD_ID `lej93rMCFeJrZCuNEk_UN` (main candidate); R04 snapshots: before B build `8RM-9ZlkSyKYtu-yxhof6`, after HEAD build `Oe0OknV7QlMFiEn5oZ6V-`.
## Comparison decision (owner 1A)
Primary B vs frozen HEAD was executed. S1 found B and HEAD comparable for a fresh paired R04 run under the HEAD harness: strict ancestor, identical lockfile/config/schema/fixture-seeding code; B runtime differs as expected (the candidate under test) but measurements are paired under one harness and one fixture seed. No fallback B vs C was used.
## Frozen measurement protocol (PA-02/PA-03)
- Harness: `scripts/benchmark/r04` unchanged; `R08_BASELINE_REF=B`, `R08_CANDIDATE_REF=HEAD`.
- Repetitions: `R04_REPS=30`, `R04_EXTRA_COLD=30`, `R04_TARGETED_REPS=5`; stale `R04_ONLY_*` unset.
- Environment: Bun 1.3.14, Node v26.13.0, Next 16.5.1, Playwright 1.65.2, Chromium `159.0.8154.6`, macOS 26.6.2 arm64 (Apple M1 Pro, 16 GiB); offline AI modes `mock`; local loopback Postgres `iserve-r04-postgres` port 5548, dedicated DBs `iserve_e2e_r04_{before,after}_test`; before seeded, after cloned from before; `fixture-parity.json` identical=true, 21 tables; targeted scenarios 31/31; source integrity clean (107 historical checks, 0 mismatches; B temporary test-only type annotations restored before measurement).
- Baseline B required the documented temporary type-only annotations in `scripts/benchmark/caching-closure/{evaluate,integration}.test.ts` to satisfy build typecheck; patch saved at private `benchmark/baseline-type-workaround.patch`, files restored byte-for-byte, integrity verified clean.
- `fixture-manifest-after.json` was derived from the identical cloned fixture (label `after`, parity identical); no measurement data was changed.
- Criteria: frozen `fh06.1-v1` contract + additive supplementary hard gates: warm fresh data GET=0; cold data GET<=2 (mean/max/50-cohort max); authorization GET non-increase; SQL unchanged/non-increase rules; D01 historical dispositions preserved; D02 INVESTIGATE blocks strict PASS unless owner-dispositioned.
- Counterbalanced supplementary design (pre-registered in `f1-investigation/08`): catalog 2 rounds x 12 reps x 8 ABBA/BAAB blocks (48 warm reps/arm); practice negative control 1 round x 8 reps x 4 blocks (16/arm); existing `scripts/benchmark/r04/balanced-diagnostic.ts`.
- Acceptance criteria: strict evaluator `PASS` with all mandatory checks PASS, no `INVESTIGATE`/`FAIL`/`UNRESOLVED`, applicable candidate, integrity PASS; independent S5/S6 review complete; no material blocker.
## Offline runtime confirmation
- `.env` and `.env.local` pin `AI_PROVIDER_MODE=mock`, `AI_LIVE_MODE=mock`, `AI_EVALUATOR_MODE=mock`, `AI_SPEECH_MODE=mock`, `AI_TTS_MODE=mock`; test preload `tests/setup/offline-ai.ts` forces mock modes; R04/R05 `serverEnvironment` sets mock providers, empty provider keys, loopback SMTP port 1, mock asset storage, queue dispatch false; databases/browsers loopback-only; no production services, real participant data, recordings or external AI providers were used.
- Dependency installs used the frozen lockfile from existing local caches; no lockfile or dependency change; no external registry resolution was required by the campaign commands. (Network-level egress blocking was not separately enforced; this is a verification limitation.)
