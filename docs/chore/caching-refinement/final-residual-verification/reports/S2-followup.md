## 4. Fixture/seed defects and stale paths

- **No blocking seed/fixture defect** for scale-100/1000 when authoritative scripts run in order.
- `README.md:11` says port **5546**. Actual is **5550** (`lib.ts:47`, `ensure-postgres.ts:49`). Use 5550.
- `README.md:26` example pins old R01.1 baseline `be204f5`. R05 default is `f4e7c91` (`README.md:48-49`, `lib.ts:10-13`). Use `f4e7c91`.
- `profile-plans.ts:40,47` and `summary-scale-bench.ts:161` use unlabeled `iserve_e2e_r05_scale100_test` / `scale1000_test`. Stale; not in authoritative path. Do not use for this run.
- `seed-workload.ts:76-92` early-returns if `ses-sN-%` rows exist and reports `fixtureA=0`. Drop scale DBs first; never trust a rerun summary as fixture evidence.

## 5. Exact run sequence from current setup

```bash
export R05_BASELINE_REF=f4e7c914537e99bfbfc3c5985b0355cc3fd7217c6ae3d4301a0d2004340945f8
export R05_CANDIDATE_REF="$(git rev-parse HEAD)"
# R05_EVIDENCE_DIR already set; must be outside docs/chore/caching-refinement/r05-evidence

# Remove stale R05 scale DBs from the failed run. R05-dedicated and destructive.
for db in $(docker exec iserve-r05-postgres psql -U iserve -d postgres -Atc \
  "select datname from pg_database where datname like 'iserve_e2e_r05_%_scale%_test'"); do
  docker exec iserve-r05-postgres psql -U iserve -d postgres \
    -c "DROP DATABASE IF EXISTS \"$db\""
done

bun scripts/benchmark/r05/init-db.ts before --recreate
bun scripts/benchmark/r05/run-snapshot.ts before --mode seed
bun scripts/benchmark/r05/init-db.ts after --recreate --template before
cp .tmp/r05-temp/fixture-state-before.json .tmp/r05-temp/fixture-state-after.json
bun scripts/benchmark/r05/verify-fixtures.ts
bun scripts/benchmark/r05/seed-scale.ts before
bun scripts/benchmark/r05/seed-scale.ts after
bun scripts/benchmark/r05/seed-workload.ts before | tee "$R05_EVIDENCE_DIR/workload-before.log"
bun scripts/benchmark/r05/seed-workload.ts after  | tee "$R05_EVIDENCE_DIR/workload-after.log"
bun scripts/benchmark/r05/db-flow-bench.ts before 6,100,1000
bun scripts/benchmark/r05/db-flow-bench.ts after  6,100,1000
bun scripts/benchmark/r05/recompute-bench.ts before
bun scripts/benchmark/r05/recompute-bench.ts after
```

If `psql` needs a password, recreate the dedicated container instead: `docker rm -f iserve-r05-postgres && bun scripts/benchmark/r05/ensure-postgres.ts`.

**Pre-measurement checklist**
- 8 DBs on `127.0.0.1:5550`: before/after template plus scale6/100/1000.
- `verify-fixtures`: `identical:true`, `diffs:[]`.
- Scale metadata before = after: 100 → `100/90/63/93`, `e6d82f37...`; 1000 → `1000/900/603/993`, `c5462820...`.
- Workload: `6: 3/16/0`; `100: 102/300/50`; `1000: 1002/3000/500` (students/sessions/fixtureA), before = after.
- `scale-100-0001` and `scale-1000-0001` exist; student A has result rows. Otherwise `readMeta` fails (`db-flow-bench.ts:178-208`).
- Evidence directory outside historical R05 evidence; harness forces mock AI/storage/SMTP/queue.

**Verdict rules**
- PASS only if all 12 flows return HTTP 200 with zero failures at each size, and SQL calls match: dashboard `19→17`; results page/filtered `5→4`; deep `5→5` at scale 6 and `5→4` at 100/1000; empty deep `5→5`; all other flows unchanged.
- Recompute scale 1000 PASS only if calls `13→3`, rows `2397→290`, shared blocks `8321.4→323`, and before/after semantic checksums are identical for all six grains. Target expected: `01900000-0000-7000-8000-0000001e8c5c`.
- Latency is recorded, not a gate here.
- Triage: missing DB/template error = setup; scale checksum or workload mismatch = fixture; identical fixtures but changed SQL counts = application regression candidate.
