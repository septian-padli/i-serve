# RUN 3 Orchestration, Harnesses, Models and Subagents

## Topology (actual)

| ID | Worktree | Branch | Harness session (Orca) | Model requested | Model resolved (session metadata) | Fallback |
| --- | --- | --- | --- | --- | --- | --- |
| M0 | `/Users/septianpadli/MyData/SoftwareDev/i-serve` | `conversation-production` | `62bc4809-981a-4be5-a67a-6d22834edd85` (pre-existing owner-started terminal session) | `9router/opg/deepseek-v4.1-flash` (operator requirement) | `9router/fr/deepseek/deepseek-v4.1-flash` (observed workstation/session context) | `n/a` (inherited session; **deviation from mandated M0 route**, recorded below) |
| H1 | `/Users/septianpadli/orca/workspaces/i-serve/RUN3-Activity` | `conv-r3-activity` | `0da1f66c-2bc6-4240-8739-a63d5f382e28` | `9router/opg/hy4-flash` | `9router/opg/hy4-flash` | `false` |
| H2 | `/Users/septianpadli/orca/workspaces/i-serve/RUN3-Vocab` | `conv-r3-vocab` | `378be0a7-3f93-4bea-9dba-82f4abebd5c5` | `9router/opg/hy4-flash` | `9router/opg/hy4-flash` | `false` |
| H3 | `/Users/septianpadli/orca/workspaces/i-serve/RUN3-Calibration` | `conv-r3-calibration` | `c96ec4d0-9524-4613-b3b6-6fd1ae85147a` | `9router/opg/hy4-flash` | `9router/opg/hy4-flash` | `false` |
| H4 | `/Users/septianpadli/orca/workspaces/i-serve/RUN3-Context` | `conv-r3-context` | `f0ad4fe6-b883-4c5c-9834-d611ab35be12` | `9router/opg/hy4-flash` | `9router/opg/hy4-flash` | `false` |
| H5 | parent worktree (isolated file scope) | `conversation-production` | `b873d796-833f-4b91-ae0b-90f4a2353ee5` | `9router/opg/hy4-flash` | `9router/opg/hy4-flash` | `false` |
| H5-I1 | parent worktree (read-only) | n/a | `17239c15-4a87-417e-a435-63ac10e3d62e` | `9router/opg/subq-savant-1.4-free` | `9router/opg/subq-savant-1.4-free` | `false` |
| H5-I2 | parent worktree (read-only) | n/a | `8fde59c8-8b04-496e-ba36-a4d3f0d450b3` | `9router/opg/subq-savant-1.4-free` | `9router/opg/subq-savant-1.4-free` | `false` |
| H5-I3 | parent worktree (read-only) | n/a | `00794f55-30ad-43ec-9aea-e6233c2e0498` | `9router/opg/subq-savant-1.4-free` | `9router/opg/subq-savant-1.4-free` | `false` |
| H5-I4 | parent worktree (read-only) | n/a | `42f2244f-099f-4796-9e86-51d6f0e8a324` | `9router/opg/subq-savant-1.4-free` | `9router/opg/subq-savant-1.4-free` | `false` |

All child harnesses were launched with `orca agent launch --agent omp --surface chat --model <route>` and `--worktree path:<child path>`; the exact model and `resolvedModelIsFallback:false` were verified from each OMP session JSONL (`model_change` / session record), not only from the requested string.

**M0 route deviation:** the M0 conversation was already running in a pre-existing Orca terminal session owned by the operator. Its workstation/session context reports `9router/fr/deepseek/deepseek-v4.1-flash`, not the mandated `9router/opg/deepseek-v4.1-flash`. M0 did not silently substitute a model: the session could not be relaunched without losing the orchestration context. Every implementation harness (H1–H4), QA harness (H5) and reviewer (H5-I1–I4) used the exact mandated `9router/opg/*` route with `resolvedModelIsFallback:false`. This remains a declared orchestration deviation for owner acceptance.

## Parallel implementation evidence

The four implementation branches were created from baseline `3824965b80d59d9d1d0845e1c3a815330ed355880bf43f2513f23a632ce9c8b0` and edited in separate worktrees concurrently while M0 performed shared baseline/evidence/academic work:

| Lane | Files changed | Child commit | Owned implementation |
| --- | ---: | --- | --- |
| H1 / P04 | 5 | `30ebd89ee475cd63d94a3d5ab56fed9779286b7805b128e7a78421c9c797f31e` | `mixed-answer-assessment.ts`, `assess-activity.ts`, P04 unit/DB tests, P04 doc |
| H2 / P05 | 5 | `98c2d781fc404bb34d3f35d05aff2c5b072c73f328a416fc7996d9190f2c5acf` | configurable policy/aggregation in `vocab-scoring.ts`, `vocab-lifecycle.ts`, `assess-vocab.ts`, P05 tests/doc |
| H3 / P06 | 9 | `e490c352e1943e7a5af3d97cce4c11623fe4aa4ddba22594d16bb8ba7cfdd2c9` | `src/features/calibration/*`, `scripts/calibration/run.ts`, golden fixtures, calibration tests/doc |
| H4 / P12 | 8 | `b675eb3a18586b4b19e5b26f0de6ae7e8db6583098b2ec47f14f7cb6a91a8fd6` | `contextual-eligibility.ts`, selection/lifecycle integration, P12 unit/DB tests, two P12 docs |
| H5 / residuals | 5 | `513b4aa2577a20382c57541544811b6dc78c584df7a1dc856a7901ea35fa5868` | isolated residual regression tests + `run-2-1-residuals.md` |

M0 owned: orchestration, shared foundations, integration merges, integration fixes, final verification and evidence. Integration commit `f340013f7b94c6edbd452ba937ef975ad4e48f9c1bd61dd39a811d8be89f9868` fixed P04/P05 integration typing, unused vars, and mixed-answer evidence purge/statistics enqueue. Commit `82e3d6e7b668270ab67bda8053f5b451a4cd431cc988f0e99be903a09e060bd7` added the scenario slug needed for P12 selection, removed dead code, formatted files and wired `calibration:report`. No child implementation was taken over by M0; the only edits M0 made to child files were integration corrections after merge.

## Subagent allocation record

The planned subagent roles in the RUN 3 brief (M0-S1/S2, H1-S1..S3, H2-S1..S3, H3-S1/S2, H4-S1/S2) were implemented as internal responsibility areas of each authorized OMP harness; no additional subagent processes were spawned solely to reach a quota. H5-I1..I4 were launched as four fresh independent read-only OMP chat sessions on the mandated SubQ route. H1 spawned one internal research task during implementation (`p04-research`); it did not write files and does not count as a separate implementation owner.

## Checkpoints

| Checkpoint | Outcome |
| --- | --- |
| C0 | Baseline `3824965` clean (owner PNG only); typecheck/lint/format/contracts/fast/worker targeted baseline observed; foreign slots `t1`/`t2` untouched; local disposable PG 16.3 on 127.0.0.1:5544 with `uuidv7()` shim. |
| C1 | Four Orca child worktrees created at baseline on mandated branches; READY acknowledgements and model verification recorded; ownership matrix fixed. |
| C2 | Confirmed all four child worktrees actively implementing (H3 first, then H1, H2, H4); H5 residual QA started in parent isolated scope. |
| C3 | H1/H2/H3/H4 committed child work; H5 committed residual tests/report; M0 integrated branches in order P06→P04→P05→P12 with `--no-ff`. |
| C4 | Integration corrections (P05 test typing, unused vars, synthetic purge/stats, scenario slug, formatting) committed; targeted P04/P05/P06/P12 and regression suites run on disposable DBs. |
| C5 | Independent review H5-I1..I4 launched on frozen candidate `82e3d6e7b668270ab67bda8053f5b451a4cd431cc988f0e99be903a09e060bd7`; findings corrected in `9f4d956589d8b9ca8acc5f616342665f7608624c8651124fe4a0250798e13fa7`. |
| C6 | Re-review H5-R1/R2 on `9f4d9565`; final gates (G01–G20), production build `1441a2664e77`, targeted Playwright 3/3, evidence package and final report. |

## Resource management

- Local disposable PostgreSQL 16.3 cluster: `/tmp/iserve-r3-pg`, port `5544`, trust auth on loopback; disposable databases `iserve_r3_*`, `iserve_qa_r3_test`, `iserve_e2e_r3_test`. The cluster and `uuidv7()` shim are outside the repository and were created solely for RUN 3.
- Existing test-env slots `t1`/`t2` belong to the foreign `caching-refinement` worktree and were left untouched.
- No Docker daemon was running; no pull, install or network call was made.
- No push, deploy, rebase, reset or deletion of owner branches/worktrees.
- Run-owned application/test processes were stopped after use; the disposable local PostgreSQL cluster (`/tmp/iserve-r3-pg`, port 5544) was stopped and its data directory removed at cleanup. Run 3 child worktrees/branches are preserved for review.
