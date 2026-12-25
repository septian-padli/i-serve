# RUN 3.1 Orchestration, Harnesses and Subagents

## Topology (actual)

| ID | Worktree | Branch | Harness session (Orca) | Requested model | Resolved model | Fallback | Scope |
| --- | --- | --- | --- | --- | --- | --- | --- |
| M0 | `/Users/septianpadli/MyData/SoftwareDev/i-serve` | `conversation-production` | pre-existing owner terminal session | `9router/opg/deepseek-v4.1-flash` | `9router/fr/deepseek/deepseek-v4.1-flash` (inherited M0 context — deviation recorded) | n/a | orchestration, schema coordination, integration, final gates, evidence |
| H1 | `/Users/septianpadli/MyData/SoftwareDev/i-serve-r31-synthetic` | `conv-r31-synthetic` | `f93b8e5e-bfd9-4226-ac11-8eb5ac3c3782` | `9router/opg/hy4-flash` | `9router/opg/hy4-flash` | `false` | R3.1-01 synthetic provenance |
| H2 | `/Users/septianpadli/MyData/SoftwareDev/i-serve-r31-statistics` | `conv-r31-statistics` | `31ef4098-370a-465c-83aa-27c825f6bdf4` | `9router/opg/hy4-flash` | `9router/opg/hy4-flash` | `false` | R3.1-02 statistics ordering |
| H3 | `/Users/septianpadli/MyData/SoftwareDev/i-serve-r31-boolean` | `conv-r31-boolean` | `ca051ec5-7e9e-42af-9dc1-f8cf0ba2715c` | `9router/opg/hy4-flash` | `9router/opg/hy4-flash` | `false` | R3.1-03 Boolean normalization |
| H4 | `/Users/septianpadli/MyData/SoftwareDev/i-serve-r31-assessment` | `conv-r31-assessment` | `94f50e04-b605-4290-80c4-d0de76ecd7c9` | `9router/opg/hy4-flash` | `9router/opg/hy4-flash` | `false` | R3.1-04/05 P05/P12 hardening |
| H5 | `/Users/septianpadli/MyData/SoftwareDev/i-serve-r31-browser` | `conv-r31-browser` | `8fcb8bf3-733b-425e-b06c-74e5f779259f` | `9router/opg/hy4-flash` | `9router/opg/hy4-flash` | `false` | R3.1-06 browser E2E |
| H6-RESIDUAL | parent worktree (read-only) | n/a | `1fa4169a-5f96-4412-93c1-3437795f9297` | `9router/opg/subq-savant-1.4-free` | `9router/opg/subq-savant-1.4-free` | `false` | R3.1-07 residual review |
| H6-COMPAT | parent worktree (read-only) | n/a | `56425824-922c-4be2-b443-18437537a03d` | `9router/opg/subq-savant-1.4-free` | `9router/opg/subq-savant-1.4-free` | `false` | R3.1-10 dev-padli compatibility |

All child harnesses and reviewers were launched with `orca agent launch --agent omp --surface chat --model <route> --worktree path:<path>`. Model and `resolvedModelIsFallback:false` were verified from each OMP session JSONL `model_change` record, not only from the requested string.

**M0 route deviation:** the M0 session is the pre-existing owner-started Orca terminal session. Its resolved context reports `9router/fr/deepseek/deepseek-v4.1-flash`, not the mandated `9router/opg/deepseek-v4.1-flash`. The session was not silently substituted; the deviation is declared.

## Child tooling

- All five implementation children and both read-only reviewers run on the exact authorized `9router/opg/*` routes with fallback disabled.
- Children work in disjoint branches/worktrees created from `e9d94b36a9ea74b292b68c92a192f4c9cf2b13570b682dd49c706f3d5945bb28`; each commits locally on its own branch.
- M0 coordinates shared schema/migration ordering, scheduler manifests and final evidence.

## Checkpoints

| Checkpoint | Outcome |
| --- | --- |
| C0 | Preflight complete: parent HEAD `e9d94b36…`, clean tree; Docker available with local `postgres:18.3-trixie`; disposable PG 18.3 on `127.0.0.1:5610`; Playwright browsers present; baseline typecheck/format/lint/contracts/fast/integration observed; foreign slots `t1`/`t2` untouched. |
| C1 | Five child worktrees/branches created; five H1–H5 chat harnesses plus H6 residual and compatibility reviewers launched and model-verified; ownership matrix established. |
| C2 | Child parallel implementation in progress (see worktree statuses and child reports). |
| C3 | Child commits, tests and infrastructure evidence recorded. |
| C4 | Integrated candidate and initial regression results recorded. |
| C5 | Independent findings, corrections and re-review recorded. |
| C6 | Full unit, integration and Playwright results recorded. |
| C7 | Read-only dev-padli compatibility assessment recorded. |
| C8 | Final evidence, candidate SHA and verdict recorded. |

## Session outcome and deviations
- **No nested subagent sessions were created.** The planned H*-S* assignment breakdown was executed directly by the authorized harnesses (H1–H4 and H6-RESIDUAL/H6-COMPAT); there are no separate subagent session IDs to report. This is an orchestration limitation/deviations from the maximum subagent plan, recorded honestly rather than fabricating sessions.
- **H5 original session** (`8fcb8bf3-733b-425e-b06c-74e5f779259f`, `i-serve-r31-browser`, branch `conv-r31-browser`) remained active without producing a commit; worktree preserved at base `e9d94b3`. **H5-RECOVERY** (`75d76013-0c6d-44d1-a861-565fd1289fe9`, worktree `i-serve-r31-browser-rec`, branch `conv-r31-browser-rec`) wrote the targeted browser journey; M0 recovered its two files into commit `ae5776a` and integrated via merge `169469a`.
- **H1 follow-up:** H1 session (`f93b8e5e-bfd9-4226-ac11-8eb5ac3c3782`) remained active after commit `ca7ee6e`; its only committed contribution is `ca7ee6e`, integrated via `2bb47c0`. M0 handled post-merge migration renumbering, core `sha256` portability, E2E seed provenance, and E2E fixture adaptation in commits `56fe2cf`, `eb38949` and `a499a158b7`.
- **H6 reviewers** completed read-only sessions: H6-RESIDUAL and H6-COMPAT. Fresh post-integration H6-I1..I4 reviewer sessions were **not** run; G18 is partial (see `review.md`).
- **Managed test scheduler slots** `t1`/`t2` remained owned by another worktree; M0 used equivalent direct isolated runners (`bun run test:unit`, `bun run test:integration`, `bun scripts/test/run-suite.ts e2e`) against disposable databases on `127.0.0.1:5610`. No foreign slot or service was modified.
- **Final candidate chronology:** runtime/test candidate `a499a158b7…` (full unit 2299 pass / 4 skip / 0 fail; full integration 57 pass / 2 skip; targeted E2E fixes then final full Playwright; final documentation-only commit follows and is recorded in `report.md`).
