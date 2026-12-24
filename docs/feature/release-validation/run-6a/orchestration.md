# RUN 6A Orchestration, Models, Subagents and Checkpoints

## 1. Actual model routes

| Role | Requested route | Observed route (`model_change`) | Fallback |
| --- | --- | --- | --- |
| M0 | `9router/opg/deepseek-v4.1-flash` | `9router/opg/deepseek-v4.1-flash` (initial session context had inherited `9router/fr/deepseek/deepseek-v4.1-flash` before explicit Run 6A route override) | `false` for observed override; inherited context documented |
| H1–H4 | `9router/opg/hy4-flash` | `9router/opg/hy4-flash` in each OMP session JSONL | `false` |
| H5 | `9router/opg/hy4-flash` | `9router/opg/hy4-flash` | `false` |
| All subagents / reviewers (M0-S*, H1-S*, H2-S*, H3-S*, H4-S*, H5-I*) | `9router/opg/subq-savant-1.4-free` | `9router/opg/subq-savant-1.4-free` via explicit Orca agent launch; H5-I1/I2 initial sessions failed upstream `410 ModelDeprecated`, recovery reviewers used H5 authorized route `9router/opg/hy4-flash` (explicit deviation, no silent substitution) | `false` |

No alternative provider, automatic fallback or paid fallback was used. OMP `task` tool
routing for subagents was rejected by the session's `agentModelOverrides` configuration
(model conflict); it was not silently bypassed with another model. Subagent roles were
launched through explicit Orca `agent launch --model 9router/opg/subq-savant-1.4-free
--surface chat` in the read-only WT0 workspace, which succeeded and was verified in each
session's `model_change` record.

## 2. Harness sessions and readiness records

| Harness | Orca session | Worktree / branch | Ready record | Model verified |
| --- | --- | --- | --- | --- |
| M0 | `term_a5a8d0e3-6b16-4e10-8a39-f692b5de907c` (parent terminal session) | WT0 `offline-pre-validation` | run context | yes (route override recorded above) |
| H1 | `4883637b-ec59-4fcd-be7c-acb55ef18c9c` | WT1 `Run6A-Speech` / `validation-r6-speech` | `.local/run6a/ready-H1.json` | yes |
| H2 | `3968b238-a9c3-47d7-bfc7-744811e1be1a` | WT2 `Run6A-Cost` / `validation-r6-cost` | `.local/run6a/ready-H2.json` | yes |
| H3 | `29430e53-ef35-4666-85ea-2cc13493bd81` | WT3 `Run6A-Capacity` / `validation-r6-capacity` | `.local/run6a/ready-H3.json` | yes |
| H4 | `4aec599c-3b21-441c-82c2-8e9338e06682` | WT4 `Run6A-UAT` / `validation-r6-uat` | `.local/run6a/ready-H4.json` | yes |
| H5 | see `review.md` (read-only WT0) | WT0 `offline-pre-validation` | read-only brief | yes |

Each ready record was written before that harness's first repository edit and recorded
the requested/observed model, worktree path, branch, HEAD `423cbc4...`, assigned files,
first concrete step, planned tests and shared dependencies.

## 3. Subagent role assignments

All implementation subagent sessions were launched with Orca on WT0 in read-only mode,
model `9router/opg/subq-savant-1.4-free`, and output their findings under
`.local/run6a/roles/` (external to git). They did not edit tracked repository files.
H5-I1 and H5-I2 initial sessions were launched with the same required model but both
terminated with upstream `410 ModelDeprecated: Model subq-savant-1.4-free has been
deprecated` and produced no report. Recovery reviewers were launched with the H5
harness authorized route `9router/opg/hy4-flash` (`5a2322c9-fe9d-4ceb-be67-e864fd55fc28`
and `49f856d0-5030-426a-bcdc-d2c0af47c3e2`); H5 coordinator `cf2c0db0-9b22-4b8e-bd9e-4ea0796dffdb`
also ran on `hy4-flash`. This is an explicit deviation, not a silent substitution.

| Role | Assignment | Session id | Output / result |
| --- | --- | --- | --- |
| M0-S1 | Concurrent-run resource isolation and dependency inventory | `430b579e-055c-47a5-a12d-b2460c915dad` | `roles/M0-S1-concurrent-isolation.md` — 12 i-serve worktrees; 16 GiB RAM, swap ~5 GiB, disk 95%; shared fast-suite/doc collision map |
| M0-S2 | Cross-domain validation contracts and release-readiness matrix | `c2fbfca9-9e04-43e9-8bad-4f45d44e843f` | `roles/M0-S2-contracts-matrix.md` — J6 mapping skeleton, contract surfaces and dependency matrix |
| H1-S1 | Speech adapter and response contract verification | `1730847e-c569-4632-a272-9f5383de64ac` | `roles/H1-S1.md` — found ID drift + test gaps (silence claim, 8-bit fixture, MIME/oversize reason, NaN classification, A12/A13/A16/A17 gaps); fixes sent and re-verified in `93ba161` |
| H1-S2 | Synthetic audio fixtures and evidence-quality matrix | `a5d5119c-0a4d-4af2-bded-beb9cba81da1` | `roles/H1-S2.md` — found ID drift and missing A19 matrix; fixes incorporated in `421d55c`/`93ba161` |
| H1-S3 | Offline failure, timeout and scoring-boundary regression | `8188b81c-12fa-4023-9880-c8bdb49bcce6` | `roles/H1-S3.md` — found hardcoded statuses, tautological J6-02, nonexistent cited files, missing A12/A13/A16 tests; fixes incorporated |
| H2-S1 | Usage-event inventory and accounting completeness | `a2508842-38c5-4221-aa5c-d03bc353cc01` | `roles/H2-S1.md` — found correlationKey wrongly treated as replay, partial usage/report hygiene gaps; fixes in `e7731a6` |
| H2-S2 | Independent cost arithmetic oracle and scenario simulations | `0b534a6e-181a-47ef-99de-8184189fe143` | `roles/H2-S2.md` — found missing speech_assessment activity, cohort assumption mismatch, oracle coverage gaps; fixes in `e7731a6` |
| H2-S3 | Budget configuration, limits and privacy-safe reporting | `bdec05c4-5777-4599-b60d-e84248ef8d5c` | `roles/H2-S3.md` — found partial usage zero-pricing, blocked unconfigured telemetry, unknown-cost budget gap, free-text report hygiene; fixes in `e7731a6` |
| H3-S1 | Bounded local capacity simulation and measurement tooling | `5d953639-f7e0-4104-9820-585aba9c5db6` | `roles/H3-S1.md` — found p95/per-session metrics, non-idempotent cleanup, unguarded API bounds, listener leak, CLI gaps; fixes in `349c2da` |
| H3-S2 | Defensive security readiness and established controls | `30e6d0b9-9e06-4f50-9103-274c5f9cd660` | `roles/H3-S2.md` — found dependency count/path/claim accuracy gaps; fixes in `35463d5` |
| H4-S1 | Student and lecturer UAT journeys | `e69a8e01-ea33-41bf-b002-27bebf3d06ca` | `roles/H4-S1.md` — found scenario-to-P24 mapping gaps, missing A15 export scenario, device checklist gap, Indonesian typos, Run 4/5 dependency labels; fixes in `55de9b0` |
| H4-S2 | Acceptance traceability, evidence templates and pilot readiness | `7e388733-a165-475e-b238-121f2db6de8a` | `roles/H4-S2.md` — found A17 device checklist gap, A18 incident/retest template, A19 sign-off template, A20 trace path/validator gaps; fixes incorporated |
| H5-I1 | Independent review: speech, cost, arithmetic, provider isolation, data privacy | original `ed96c73b-285d-4382-bd14-5668d7913984` (410 deprecated); recovery `5a2322c9-fe9d-4ceb-be67-e864fd55fc28` on `hy4-flash` | `roles/H5-I1.md`; findings H5I1-01..04; see `review.md` |
| H5-I2 | Independent review: capacity, defensive controls, UAT quality, evidence integrity | original `581718ad-5c5c-429e-8d3a-c5e35512327d` (410 deprecated); recovery `49f856d0-5030-426a-bcdc-d2c0af47c3e2` on `hy4-flash` | `roles/H5-I2.md`; findings H5I2-P23-01..04/P24-01..04; see `review.md` |
| H5 | Independent review coordinator / release-readiness audit | `cf2c0db0-9b22-4b8e-bd9e-4ea0796dffdb` on `hy4-flash` | `review-H5.md`; findings H5-01..08; see `review.md` |

All H3/H4/H5 reviewer outputs are read-only artifacts; M0 applied or delegated material
fixes and recorded dispositions in `review.md`.

## 4. Adaptive concurrency and resource usage

- Four implementation harnesses were launched over ~2 minutes, not all at once.
- Subagent verification was launched in bounded batches as each harness committed;
  no database, Docker, browser or external load was generated.
- Host pressure (load average 7.5–10, 16 GiB RAM, swap ~5 GiB used, disk ~27 GiB free)
  stayed visible; Run 6A used pure Bun tests only.
- `test:auto` slot leases were not used; the WT0 `.local/state` test-env state was not
  mutated. No existing container, browser profile or other worktree process was stopped.

## 5. Checkpoints

| Checkpoint | Status |
| --- | --- |
| C0 baseline and resource availability | Recorded: branch `offline-pre-validation`, HEAD `423cbc4...`, load/memory/disk snapshot, other orchestrations active |
| C1 worktrees, models, ownership | WT1–WT4 created as Orca children; model routes verified; ready records collected |
| C2 parallel implementation | H1–H4 progressed independently; subagent route failure recovered through Orca launch with exact subq model |
| C3 speech and cost tooling | H1/H2 committed, independently reviewed by role subagents, corrected and re-verified |
| C4 capacity and UAT preparation | H3/H4 committed, reviewed, corrected; tests passed |
| C5 integrated candidate and independent review | H1–H4 merged into WT0; H5 original reviewers failed 410; recovery reviewers + coordinator audited candidate and found H5-01..08/H5I1/H5I2 findings |
| C6 regression and corrections | H5 fixes applied in `ad7bd08`; validation tests 133 pass; format/typecheck/contracts/fast suite pass; H5 post-fix re-review in `review.md` |
| C7 roadmap and future integration | Traceability P01–P24 and Run 4/5 compatibility recorded; Run 6B prerequisites recorded |
| C8 final evidence and local commits | See `report.md`, `gates.csv`, final git state |
