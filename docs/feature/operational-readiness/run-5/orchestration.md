# Run 5 Orchestration, Harnesses and Model Routes

## Orchestration topology

- Parent controller (M0): Orca session `93df5fc7-e5a1-4466-ae8c-60bace239512` in `/Users/septianpadli/orca/workspaces/i-serve/Conversation-Resilience`, branch `conversation-resilience`.
- M0 requested route: `9router/opg/deepseek-v4.1-flash`; the active harness reported DeepSeek V4.1 Flash. No fallback or silent substitution was requested.
- Implementation children H1-H5 were launched with Orca `agent launch --agent omp --model 9router/opg/hy4-flash --surface terminal` in their dedicated worktrees. Terminal previews reported `Hy4 flash`; H1's checkpoint explicitly returned `9router/opg/hy4-flash`.
- Independent reviewers H6-I1..I3 and re-reviewers used `9router/opg/subq-savant-1.4-free`; terminal previews reported `SubQ Savant 1.4 Free`.
- No `9router/fr/*`, `9router/cx/*`, automatic fallback, paid fallback or persistent model configuration change was used.
- No nested subagent process was spawned by the children; each harness executed its assigned 2-3 roles directly. All 14 implementation/review role scopes from the brief were covered.

## Harness sessions and roles

| Harness | Orca session ID(s) | Worktree / branch | Requested / resolved model | Roles covered | Commit / deliverable |
| --- | --- | --- | --- | --- | --- |
| M0 | `93df5fc7-e5a1-4466-ae8c-60bace239512` | Conversation-Resilience / `conversation-resilience` | `9router/opg/deepseek-v4.1-flash` / DeepSeek V4.1 Flash | M0-S1 resource/isolation/scheduling; M0-S2 ownership/integration/Run 4 compatibility | Integration, review fixes, gates, evidence |
| H1 | `fd8cd95d-ca9b-46ce-90b5-96bdd22db07c` (route probe), `d3e41087-4f11-4468-8c30-ac60ba4e0cf1` (implementation) | Run5-Media / `ops-r5-media` | `9router/opg/hy4-flash` / `9router/opg/hy4-flash` | H1-S1 audio inventory; H1-S2 playback/cache regression; H1-S3 browser/device matrix | `a16a0bd` |
| H2 | `f5307518-0d96-4686-98ff-39e291859e5d` | Run5-Resilience / `ops-r5-resilience` | `9router/opg/hy4-flash` / `9router/opg/hy4-flash` | H2-S1 reconnect/continuity; H2-S2 barge-in/mic; H2-S3 timeout/manual finish/races | `46960a9` |
| H3 | `69681d89-e54e-4818-8a3f-d5523ded92c0` | Run5-Auth / `ops-r5-auth` | `9router/opg/hy4-flash` / `9router/opg/hy4-flash` | H3-S1 invitations/verification; H3-S2 reset/session; H3-S3 OAuth/UI | `0ea3b2f` |
| H4 | `4e497ebb-1a18-4b65-9f7e-f882fa5b7bf9` | Run5-Recovery / `ops-r5-recovery` | `9router/opg/hy4-flash` / `9router/opg/hy4-flash` | H4-S1 DB backup/restore; H4-S2 assets/orphans; H4-S3 health/diagnostics | `a20dc36` |
| H5 | `eaa85765-a020-492f-8c3f-67667546c1b4` | Run5-UX / `ops-r5-ux` | `9router/opg/hy4-flash` / `9router/opg/hy4-flash` | H5-S1 localization/keyboard/a11y; H5-S2 responsive/states/duplicates | `127cc08` |
| H6-I1 | `a5c0da67-1814-4a7d-9634-d0482e68f516` (initial), `91fdc8ae-f527-4d85-b3ed-36a9aa6447d8` (re-review) | parent (read-only) | `9router/opg/subq-savant-1.4-free` / SubQ Savant 1.4 Free | Conversation/media/browser correctness | `/tmp/run5-review-i1.md`, `/tmp/run5-rereview-i1.md` (sanitized summary in `review.md`) |
| H6-I2 | `6a52c93e-92f3-4c87-b496-62823db7b7a9` (initial), `c9df37de-54e9-4384-af0b-60e82b3b3c52` (re-review) | parent (read-only) | `9router/opg/subq-savant-1.4-free` / SubQ Savant 1.4 Free | Auth/storage/recovery/ops/privacy | `/tmp/run5-review-i2.md`, `/tmp/run5-rereview-i2.md` |
| H6-I3 | `e394c4c8-673f-4e79-b9f6-bb2c24cf3ce7` (initial), `b14e810d-e2be-43de-8488-491af63245e4` (re-review) | parent (read-only) | `9router/opg/subq-savant-1.4-free` / SubQ Savant 1.4 Free | UX/a11y/evidence/Run 4 compatibility | `/tmp/run5-review-i3.md`, `/tmp/run5-rereview-i3.md` |

## Scheduling and steering

- Worktrees were created with safe local `git worktree add -b ops-r5-*`; each child worktree symlinked the parent's existing `node_modules` (no package install, no lockfile change).
- H1-H5 were launched in one batch; H1 needed a second fresh terminal after the first checkpoint agent finished; no other launch failed.
- Children were steered via Orca terminal/orchestration messages when context exceeded ~70% or exploration ran long; each completed own implementation, targeted tests, evidence doc and local commit.
- H6 initial reviews ran in parallel in the parent worktree after freezing candidate `18a64ae`; re-reviews ran after fix commit `73aff06`, and residual fixes were applied by M0 in `5209845`/`0a02de4`.
- All model routes are the only network exception; application providers, OAuth, SMTP and devices remained offline.

## Ownership and non-interference

- No child modified `conversation-production`, `dev-padli` or another worktree.
- Run 4's active worktree `/Users/septianpadli/MyData/SoftwareDev/i-serve` was inspected read-only by file names/git refs only; no file, process, database or slot belonging to Run 4 was modified.
- Shared Run 5 parent writes were performed only by M0 after child commits.
