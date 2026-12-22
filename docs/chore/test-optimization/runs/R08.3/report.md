# R08.3 — Adaptive benchmarks and E2E decision

Matched final-source samples used build key `811c46735a42`, Bun 1.3.14, Node 26.13.0 and ready t1/t2 slots. Baseline commands were the existing direct wrappers (`test:fast`, `test:unit` per slot, `test:e2e`). Scheduled runs used `bun run test:auto` with `--max-workers 2` or `4` over identical selected files. Pure selection was 32 fast source files (244 cases); DB selection was `tests/banners/banners-service.test.ts` on one slot plus `tests/auth/invitations-service.test.ts` on the other (28 cases); mixed combined both; E2E was `e2e/aa-dashboard-results.spec.ts` (7 cases). Host memory free stayed 42–46%, swap unchanged at 3,203.81 MiB used, and no scheduler failures occurred. Raw rows are in `runs/R09/benchmarks.csv`.

| Workload | Baseline median | Scheduled cap 2 median | Cap 2 speedup / reduction | Scheduled cap 4 median | Cap 4 speedup / reduction |
| --- | ---: | ---: | ---: | ---: | ---: |
| Pure (32 files, 244 cases) | 1.897 s | 1.339 s | 1.42× / 29.4% | 1.153 s | 1.65× / 39.2% |
| DB pair (2 slots, 28 cases) | 3.415 s | 2.360 s | 1.45× / 30.9% | Slot capacity 2 | — |
| Mixed (34 files, 272 cases) | 5.309 s | 3.553 s | 1.49× / 33.1% | 3.341 s | 1.59× / 37.1% |
| Serialized E2E (7 cases) | 33.086 s | 33.727 s | 0.98× / −1.9% | Serialized lane | — |

Peak scheduled jobs matched the requested cap (2 or 4) for mixed and pure; queue wait stayed 35–45 ms for short runs and 2.46–2.87 s for mixed. Peak RSS rose from 0.85–0.87 GB at cap 2 to 1.08–1.15 GB at cap 4. Cap 4 improved pure and mixed throughput modestly while keeping memory pressure healthy and failing closed to one worker when pressure was unknown or measured.

**Decision:** keep the default operative policy at two workers with a ten-weight ceiling; explicit `--max-workers 4+` may lift the healthy-host ceiling to four, and pressure or an unavailable probe lowers admission to one. This keeps the smallest stable default near best throughput, preserves the 24/24 hard ceilings and leaves users a tested opt-in for pure-heavy work. Keep E2E serialized: the shared canonical `.next` artifact, artifact guard, audio harness reads, shared fixture accounts and managed port/DB assumptions still block safe parallel E2E, and the serialized scheduled E2E was within 1.9% of direct baseline (no critical-path gain justifies isolation work). The R08.3 benchmark run initially exposed a real rapid-filter product flake in the lecturer dashboard; the access-batch abort race was reproduced, fixed with a focused regression test in `fix(query): start fresh access batch after aborted chunk`, and verified by three consecutive passing E2E runs before these final samples.

Owner acceptance remains pending.
