# RUN 7.1 Remaining Dependencies (Run 6B Handoff)
> Offline engineering closure only. No live provider, deployment, participant, physical-device, pricing or remote Git action occurred. External dependency detail remains in [../run-7/remaining-dependencies.md](../run-7/remaining-dependencies.md); this page records Run 7.1 deltas.
## 1. External dependencies (unchanged)
| ID | Dependency | Run 7.1 status |
| --- | --- | --- |
| EXT-01 | Real Azure Speech accuracy/latency/locales | NOT RUN — synthetic fixtures and abort/retry contracts only |
| EXT-02 | Real Gemini Live / evaluator / TTS behavior | NOT RUN — deterministic mocks and evaluator retry taxonomy only |
| EXT-03 | Actual provider pricing, currency and budget | OPEN / UNCONFIGURED — no rate invented |
| EXT-04 | Physical device and microphone validation | NOT RUN — browser viewport/touch emulation only; simulated microphone denial |
| EXT-05 | Production-like capacity and load | NOT RUN |
| EXT-06 | Deployed-environment security validation | NOT RUN |
| EXT-07 | Deployment configuration and rollback rehearsal | NOT RUN |
| EXT-08 | Participant UAT and researcher approval | NOT RUN — UAT remains `PREPARED_NOT_EXECUTED` with blank result/sign-off fields |
## 2. Run 6B entry prerequisites
| ID | Prerequisite | Run 7.1 status | Remaining action |
| --- | --- | --- | --- |
| R6B-P01 | Integrated candidate with clean SHA/ancestry | **READY OFFLINE** — validated code `d6ddf0b`; full regression passed; local merge into `dev-padli` performed by this run | Owner authorizes Run 6B scope/environment |
| R6B-P02 | Confirmed release reference/branch protection | **PARTIAL** — local `dev-padli` updated, no remote push/tag | Owner/operator publishes through authorized workflow |
| R6B-P03 | Approved academic decisions (scoring/keys/retry/calibration/content) | **BLOCKED_EXTERNAL_DECISION** | Researcher approval; retry backoff constants remain conservative technical defaults, not academic policy |
| R6B-P04 | Provider configuration approval | **BLOCKED_EXTERNAL_DECISION** | Owner + researcher approval |
| R6B-P05 | Privacy/consent/retention/provider processing approval | **BLOCKED_EXTERNAL_DECISION** | Researcher + owner/privacy approval; transcript persistence stays prohibited |
| R6B-P06 | Authorized synthetic/consented accounts and role mapping | **BLOCKED_EXTERNAL_DECISION** | Operator provisioning |
| R6B-P07 | Actual pricing, currency, caps and total Run 6B budget | **BLOCKED_EXTERNAL_DECISION** | Owner cost approval |
| R6B-P08 | Isolated staging environment, storage, capacity headroom | **BLOCKED_ENVIRONMENT / OWNER** | Provision outside offline loopback slots |
| R6B-P09 | Physical device availability | **BLOCKED_EXTERNAL_DECISION** | Approved device matrix |
| R6B-P10 | Rollback and monitoring readiness | **PREPARED_NOT_EXECUTED** | Rehearse in authorized environment |
| R6B-P11 | Explicit stop conditions | **PREPARED_NOT_EXECUTED** | Owner approves thresholds/kill-switch |
## 3. UAT forward-correction decisions (owner/researcher)
| Item | Status | Needed decision |
| --- | --- | --- |
| `run-6b-mapping-correction-v1` — `UAT-LC-02`/`UAT-LC-03` → `P24-A05` (MIXED), `P24-A14` only `UAT-LC-04`, LC-04/LC-06 clarity clues | `PROPOSED_FOR_RUN_6B` | Confirm adoption before Run 6B UAT execution; historical Run 6A artifacts remain unchanged |
| Proposed `UAT-LC-07` and `P24-A21` from `f269da4` | `PROPOSED_NOT_ACCEPTED` | Approve or reject scope extension; canonical 17 scenarios / 20 criteria retained |
| Evaluator backoff/retry constants (`500ms` base exponential, 3 attempts, 60s operation deadline) | Conservative technical default; tested | Owner/researcher may confirm policy if budget/cost constraints require different values; no provider pricing assumed |
## 4. Boundary statement
Run 7.1 is offline engineering integration only. It is not academic approval, live acceptance, participant evidence, production readiness or authorization to push/deploy. No provider calls, production data, real audio/transcripts, secrets or remote writes were used. The validated candidate was merged locally into `dev-padli`; remote push remains unauthorized.
