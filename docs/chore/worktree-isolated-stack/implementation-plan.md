# Worktree Isolated Compose Stack
> Version: 1.0 | Date: 2026-12-13 | Branch: `feature/ui-refinement` | Codename: `i-serve`
## Goal
Let secondary checkouts (Git worktrees) run and seed their own local PostgreSQL and Garage stack, fully separated from the primary checkout's `iserve-foundation` project.
## Delivered scope
- `compose.yaml` derives the project name, all four volume names, and the Garage host ports from `COMPOSE_PROJECT_NAME`, `GARAGE_S3_PORT`, and `GARAGE_ADMIN_PORT`. Defaults preserve the existing primary-checkout behavior exactly.
- `.env.example` documents the optional isolation variables with their defaults.
- The worktree's local `.env` sets project `iserve-editorial`, PostgreSQL ports 5534/5533, Garage ports 3910/3913, and matching database/S3 endpoints.
## Operational gate
Isolation lives in each checkout's untracked `.env`. Cloning or resetting that file returns a checkout to the shared defaults, so do not assume separation without checking `docker compose config`.
