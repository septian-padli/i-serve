# RUN 4.1 Compatibility with Concurrent Run 5 / Run 6A

## Isolation observed
- Concurrent worktrees present but never modified or merged: `conversation-resilience`, `offline-pre-validation`, `Run5-Auth/Media/Recovery/Resilience/UX`, `Run6A-Capacity/Cost/Speech/UAT`.
- Foreign branches (e.g. `ops-r5-*`, `validation-r6-*`, `dev-padli`) were not pushed, merged, rebased or force-updated.
- Foreign Docker containers and occupied ports (5434 owner dev, 5533/5534, 5600-5702, 5833/5834, 3900-3923) were left untouched.
- Run 4.1 QA container uses a unique name and loopback port (`iserve-r41-pg` on `5620`) and its own test databases; test-environment slots `t1`/`t2` were inspected only and not leased or reset.
- No test run depended on uncommitted Run 5 / Run 6A work; all child worktrees branch from `conversation-production` at the authorized Run 4.1 base.

## Potential overlap to watch
- Run 5 owns authentication lifecycle, browser compatibility, diagnostics and general UX; Run 4.1 consent UI touches `src/features/student/settings-view.tsx` and adds a privacy route. Any future merge between Run 4.1 and Run 5 should re-verify settings composition and auth route guards.
- Run 4.1 E2E specs add consent policy fixture env in test-only browser config; Run 5 browser specs that assume privacy-blocked behavior should be rechecked after merge (existing suite passed on final candidate; see `gates.csv`).
- Run 6A speech validation/capacity tooling is disjoint from consent/export/results domains; no shared files changed.
