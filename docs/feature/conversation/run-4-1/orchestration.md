# RUN 4.1 Orchestration Evidence (Parallel Child Worktrees)

## Baseline (G00)
- Primary branch: `conversation-production` at local/remote `2cbb9f54d548595a112a863a8381a54e7323d0562977fc69949255d23ad71820`.
- Historical Run 3.1 HEAD reference: `423cbc48931e1beb1d9b0e83d1fcf172bc3ce2cdea415e86dd94539a5f2e22ea`.
- Working tree clean at preflight (`git status --short` empty).
- Owner files preserved: `.env`, `PROMPT.md`, PNG files, `.gitignore`; foreign worktrees (Run 5 / Run 6A) and foreign slots `t1`/`t2` untouched.
- Remote verification before work: `git ls-remote origin refs/heads/conversation-production` returned the same baseline SHA.
- Disposable QA infrastructure: local Docker container `iserve-r41-pg` (`postgres:18.3-trixie`) bound to loopback `127.0.0.1:5620`; isolated databases `iserve_r41_admin`, `iserve_qa_r41_{h1..h5,unit,integration}_test`, `iserve_e2e_r41_test`. Foreign containers on ports 5434, 5533/5534, 5600-5702, 5833/5834, 3900-3923 were not touched.

## Authorized model routes
- M0 orchestrator: `9router/opg/deepseek-v4.1-flash` (host session).
- H1-H5 implementation harnesses: `9router/opg/hy4-flash` (`orca agent launch --agent omp --model 9router/opg/hy4-flash --surface chat`; five `omp --model 9router/opg/hy4-flash` processes observed; session `model_change` records show `resolvedModelIsFallback:false`).
- Subagents and independent reviewers: `9router/opg/subq-savant-1.4-free` (H6 packets); H1 internal research subagents initially inherited `hy4-flash` before the model-route correction was sent; no silent fallback to forbidden routes (`9router/fr/*`, `9router/cx/*`) was observed.

## Child worktrees and agents
Created new Orca-managed worktrees from `conversation-production` (no historical Run 3.1 worktrees existed to recover; none were reused):

| Lane | Worktree | Branch | Harness / route | Orca session |
| --- | --- | --- | --- | --- |
| H1 browser | `/Users/septianpadli/orca/workspaces/i-serve/Run41-Browser` | `conv-r41-browser` | OMP / `9router/opg/hy4-flash` | `9a70f928-8926-446b-a8fe-c976cda81364` |
| H2 consent/privacy | `/Users/septianpadli/orca/workspaces/i-serve/Run41-Consent` | `conv-r41-consent` | OMP / `9router/opg/hy4-flash` | `5c5bb570-40b4-461f-bfbf-3d9d357dbaca` |
| H3 CSV/export | `/Users/septianpadli/orca/workspaces/i-serve/Run41-Export` | `conv-r41-export` | OMP / `9router/opg/hy4-flash` | `f3295011-ab87-42d0-ab56-fa9b8cf71681` |
| H4 student results | `/Users/septianpadli/orca/workspaces/i-serve/Run41-Student` | `conv-r41-student` | OMP / `9router/opg/hy4-flash` | `ffaf766d-388c-463a-9caf-9ef5436c3d4c` |
| H5 lecturer monitoring | `/Users/septianpadli/orca/workspaces/i-serve/Run41-Lecturer` | `conv-r41-lecturer` | OMP / `9router/opg/hy4-flash` | `aaeb7476-d070-47c7-ae0d-aed6db486047` |

`node_modules` in each new worktree is a symlink to the primary worktree's installed dependencies (offline; no dependency installation or network pull performed). Each lane was assigned exclusive file ownership per the Run 4.1 ownership matrix; shared scheduler manifests, shared contracts and final evidence belong to M0.

## Checkpoints and final orchestration outcome
- C0: baseline/remote/QA infra verified (`2cbb9f54`, clean, remote matched; disposable `iserve-r41-pg` on 127.0.0.1:5620).
- C1: five child worktrees and chat harnesses launched with `--model 9router/opg/hy4-flash`; all five accepted prompts and began source inspection.
- C2-C4: genuine child implementation, targeted tests and child commits completed:
  - H1 `42f7628`, H2 `fef2d64`, H3 `4ae2e73`, H4 `16f9bc0`, H5 `a38c3f8`.
- C5: local `--no-ff` integration merges completed (`62b6b48`, `cf2889c`, `b5a2e60`, `da9cb17`, `f043209`) plus M0 runtime candidate `47871a3`.
- C6-C7: independent H6 review was attempted four times with the mandatory `9router/opg/subq-savant-1.4-free` route; every attempt terminated with `410 Model subq-savant-1.4-free has been deprecated` (also retried via terminal surface). No model substitution was made; H6 review/re-review is BLOCKED_ENVIRONMENT. M0 self-review corrective commit `9ada6a1` fixed integration/browser/UI defects (see `review.md`).
- C8: final candidate `9ada6a1` verified with full unit 2351 pass, integration 57 pass, full Playwright 168 pass on build key `309598f8b3fc...`; evidence package authored.
- C9: evidence commit + authorized push to `conversation-production` only; remote SHA receipt in final response.

## Model route note
- H1-H5 harnesses: `9router/opg/hy4-flash` verified by process flags/session model records (`resolvedModelIsFallback:false`).
- H1 internal research subagents initially inherited `hy4-flash`; M0 sent route-correction notice to use `9router/opg/subq-savant-1.4-free` for subagents. H6 reviewer launches used the mandated route but were rejected upstream with 410 deprecation. No `9router/fr/*`, `9router/cx/*` or paid fallback was used for implementation/review.
