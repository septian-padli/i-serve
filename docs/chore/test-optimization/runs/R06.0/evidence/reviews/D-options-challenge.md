9router/opg/subq-savant-1.4-free

# R06.0 independent review - options A-G and R06.1 recommendation

**Verdict: CORRECTIONS_REQUIRED** - modeling/evidence corrections only; no option disposition reverses.

## Findings

| Sev | Section | Finding | Correction |
|---|---|---|---|
| MEDIUM | `05` option G, `06`, Worker D G | Replay is double-counted in G. The 4.29 s upper bound is 9 x `resetAndMigrate` median 476.6 ms; each reset already contains the replay (median 17.1 ms). Adding the observed 190-209 ms banner replay overstates the modeled saving by ~154-174 ms. | State the combined banner upper bound as 9 x (476.6 - 17.1) + 11 x 17.1 = ~4.32 s, equivalently 4.29 s + 2 x 17.1 ms. Count the five auth replay sites separately (~85 ms). Keep the "upper bound" qualifier. |
| MEDIUM | `05` B/C, `06` CAND-028 | Scoped C is under-weighted. `tests/banners/banners-api.test.ts:148-157` already migrates once in `beforeAll`, and `:182-186` already performs per-test targeted cleanup (banners -> audit -> assets) with shared auth profiles and the same process-global mock storage map. | Raise scoped-C feasibility to HIGH and cite this passing precedent. The proposed helper extends an existing pattern rather than introducing a new one. Audit-snapshot and shared-asset assertions still need explicit cleanup coverage. |
| LOW | `05` option A | Broad-run A saving is understated. `04` section 3 projects 8 `resetAndMigrate` sites expanding to 17 executions, plus 5 auth double calls = 22 replay calls x 17.1 ms = ~0.38 s; after B, 13 x 17.1 ms = ~0.22 s. | Replace "~0.1-0.2 s" with "~0.2-0.4 s pre-B, ~0.2 s post-B (modeled)". |
| LOW | `01` section 10 / `06` priority 3 | E and F are grouped, which under-weights E. E targets the median 391.7 ms first migration per cloned DB; F alone targets only the median ~55 ms create+drop. | Split the row: E is conditional on per-file cloning plus a template freshness fingerprint and should rank above F; F standalone is the weakest option. Both still stay out of R06.1. |

## Confirmed dispositions

- **A: DO.** Low risk, dedicated replay/idempotency coverage remains in `tests/database/database.test.ts:162-182`; deliberate historical/backfill replays are excluded.
- **B + scoped C: PRIORITY 1.** The 4.29 s figure is a banner-invocation-only upper bound that assumes zero cleanup cost. The 61% share is correct only with both qualifiers; it is not an expected full-run saving.
- **Universal C: REJECT.** 50-table FK graph, guard triggers, audit rows without FKs and pgboss make blanket cleanup less safe than `DROP SCHEMA CASCADE`.
- **D: REJECT.** Separate auth/test/writer pools, committed service transactions, concurrency tests and pg-boss background work defeat single-transaction isolation.
- **E: DEFER, separate from F.** It is the only option that attacks the dominant first-migration cost, but only after per-file DB clones exist.
- **F: DEFER.** Standalone it removes ~55 ms per invocation; the 24-worker ceiling is a limit, not a target.
- **G: RECOMMEND A + B + scoped C**, with the corrected non-additive arithmetic above.

Likely not worth implementing now: **D**, **universal C**, **F alone**, **E alone**. No new workload was run for this review.
