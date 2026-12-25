# R07.2 — Conditional R07.2B Standby Decision

**Decision:** implement no R07.2B standby/relocation optimization. Preserve the verified R07.2A fresh-process lifecycle. All R07.2B options deferred with evidence.

## Evidence

- Avoidable app startup + Playwright readiness: **1.38–1.42 s** (`startup-to-global-setup`). Dominant cost is existing HTTP fixture seeding (**13.5–13.7 s**), which warm app reuse does not remove.
- Below the 2 s low-benefit guideline; persistent app reuse would couple a DB pool, caches, auth/rate-limit state, mock storage and realtime subscriptions to a disposable database and require in-process reset or versioned process replacement.
- `.next` total is 1.6 GiB but that includes `.next/dev` (~1.4 GiB) and `.next/cache` (146 MiB); production artifact is ~60 MiB. Copy cost alone is not decisive; relocation still lacks runtime dependency/public/cache/root isolation proof.
- R07.2A preserves fresh DB/app/realtime isolation with unique identity probes and cleanup.

## Dispositions

| Option                              | Disposition                                      | Reason                                                                                                                             |
| ----------------------------------- | ------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------- |
| B1 artifact relocation              | `DEFER_TECHNICAL_DEPENDENCY`                     | No benefit with in-place canonical build; relocation/runtime root/cache isolation unproven; no second build used to fake proof.    |
| B2 warm Next.js reuse               | `DEFER_LOW_BENEFIT` / `DEFER_UNPROVEN_ISOLATION` | ~1.4 s startup inclusive; DB-backed pools/caches/session/rate-limit leakage would require reset/process replacement.               |
| B3 warm realtime reuse              | `DEFER_LOW_BENEFIT` / `DEFER_UNPROVEN_ISOLATION` | Same DB/origin/auth coupling; managed realtime fresh start + identity probe validated.                                             |
| B4 bounded grouped session reuse    | `DEFER_LOW_BENEFIT`                              | Invocation already groups selected specs; fixture seeding dominates. Cross-invocation session owner/reset not justified by ~1.4 s. |
| B5 freshness-aware restart/recovery | Implemented in R07.2A                            | Artifact guard, freshness gate, identity probes, port-closure cleanup, lease/run-record recovery; not warm standby.                |

No experimental standby code left enabled. Future R07.2B needs separate authorization and should target fixture setup (~13.5 s) before warm app processes.
