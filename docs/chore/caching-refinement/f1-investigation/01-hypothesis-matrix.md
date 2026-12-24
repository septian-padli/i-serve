# Hypothesis Matrix

Ranked from worker investigation (W01–W06) and diagnostic measurements. "B" = `bb7e2df`,
"C" = `cae39ad`, "F" = `13d7f48`.

| # | Hypothesis | Evidence for | Evidence against | Minimal experiment | Outcome |
|---|---|---|---|---|---|
| H1 | **Measurement/environment confound**: fixed B-then-C order and shared-host browser scheduling contention; journey-sum p50/p95 at n=30 amplify rare stalls | Fixed sequential order; B baseline across runs 438–501 ms; F attempt 2 INVESTIGATE then attempt 3 PASS; run2 app/PG CPU equal; slow steps appear in B/F/C; trace shows ~300 ms client gaps with fast requests and no long tasks; balanced campaign shows no C regression | Paired sign test in run2 (24/30 slower) and +10.01% p50 after removing >700 ms steps | Counterbalanced ABBA/BAAB blocks + browser timing trace | **Strongly supported dominant cause**; comparative conclusion does not depend on exact trigger; host instrumentation absent |
| H2 | C runtime change in `8cdceb2` (F→C) slows warm navigation | Only runtime commit F→C; touches query layer | Functionally equivalent refactor; event-only cache sync; no 400/errors; balanced C catalog step p50 +3.2% (CI crosses 0); requests/SQL identical; trace gaps not in code path | Counterbalanced B/C; trace | **Rejected** |
| H3 | B→F `d64b2db` settled-validation + `query.dataUpdatedAt` abort/restart adds a hidden validation round trip | `scoped-queries.ts:475` dep and cleanup abort; `access-batch.ts:779-783` aborted-chunk guard | Warm steps issue exactly 1 access GET and 1 RSC each in B and C; no data GET; F run passed; balanced C not slower; no extra SQL | Counterbalanced B/C; per-step access/SQL counts | **Rejected as demonstrated regression**; latent race remains a review observation, not a measured cost |
| H4 | `7f51495` / `8cdceb2` access-batch changes serialize validation | Touches batching/abort | Access GET per step unchanged (1) and SQL unchanged (7.8); failures 0 | Per-step request/SQL aggregation | **Rejected** |
| H5 | Server/DB regression (RSC or access latency) | Catalog is first client nav after dashboard | SQL duration/count unchanged; trace RSC 10–57 ms, access 10–32 ms; server CPU lower in C | Trace resource timing + raw system CPU | **Rejected** |
| H6 | Rendering-path regression on `/app` → `/app/learning` | Catalog step was +23 ms in run2 | Net-zero catalog render diff; assertion only checks heading/text/visible anchors; balanced catalog p50 +3.2% (CI crosses 0); no long tasks | Balanced campaign + W04 review | **Rejected** |
| H7 | Build/chunk difference from B→C | +1.8 KB static output; different BUILD_IDs | +0.04% size; same Next/toolchain; route table identical; F with same B→F build changes passed | Bundle comparison + balanced C/B | **Rejected as material cause** |
| H8 | Benchmark statistics artifact alone (p95 nearest-rank at n=30) | p95 is the 2nd-largest observation; B/A noise floor large | Statistics amplify but do not create a difference; per-step catalog shift in run2 still needed explanation | Raw distribution recomputation | **Contributing amplifier**, not sole cause |

## Latent observations (not blocking; no change made)

- `query.dataUpdatedAt` in the validation-effect dependency list can abort an in-flight validation
  when data commits; counts were unchanged in all measured warm steps and no failed access rows
  appeared. Keep for later coverage if a real case is observed.
- The exact OS/Chromium scheduling trigger for ~300 ms gaps cannot be isolated on a shared host
  without host instrumentation; it reproduced equally for B and C.
