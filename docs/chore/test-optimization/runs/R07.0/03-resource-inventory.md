# R07.0 — Resource Inventory

**Snapshot date:** 2026-12-22, Asia/Jakarta. Read-only, sanitized inspection. Values are separated as **[M] measured now**, **[H] historical evidence**, **[E] estimate**, **[U] unknown**.

## Measured host and Docker snapshot

| Item | Value | Basis |
|---|---|---|
| Host | MacBookPro18,3, Apple M1 Pro, Darwin 25.6.0 arm64 | [M] `uname`, `sysctl` |
| Logical CPUs | 8 (`hw.ncpu`) | [M] |
| Physical memory | 16 GiB (17,179,869,184 bytes) | [M] |
| Memory pressure | 46% system-wide free percentage | [M] `memory_pressure` |
| Swap | 5,120 MiB total, 4,195 MiB used, 925 MiB free | [M] |
| VM pages | page size 16,384 B; free 3,909; active 235,172; inactive 231,744; wired 157,121; purgeable 960 | [M] `vm_stat` |
| Root disk | 461 GiB total, 424 GiB used, 37 GiB available (93% used) | [M] `df -h .` |
| Docker Desktop allocation | 4 CPUs, 4,107,141,120 bytes (~3.83 GiB) memory | [M] `docker info` |
| Docker CLI/daemon | `/usr/local/bin/docker`; Docker Desktop backend running; VM net/daemon processes present | [M] |
| Repository artifacts | `.next` ~1.7 GiB (`.next/dev` ~1.5 GiB); `node_modules` ~941 MiB; Playwright browser cache ~1.2 GiB | [M] disk inspection by Worker F |
| Docker disk | images ~22.33 GiB, volumes ~4.08 GiB, build cache ~22.69 GiB (15.19 GiB reclaimable) | [M] `docker system df` |

## Existing container inventory (sanitized)

| Container | Image | State / loopback ports | Memory | Notes |
|---|---|---|---|---:|---|
| `iserve-foundation-postgres-dev-1` | `postgres:18.3-trixie` | Up 14h healthy; 5434→5432 | 84 MiB [M] | Current worktree dev PG; must not be touched |
| `iserve-foundation-garage-dev-1` | `dxflrs/garage:v2.6.0` | Up 14h healthy; 3900, 3903 | 31.1 MiB [M] | Current worktree dev Garage; must not be touched |
| `iserve-ui-refinement-postgres-dev-1` | `postgres:18.3-trixie` | Up 2d healthy; 5534→5432 | 171 MiB [M] | Another worktree dev service; must not be touched |
| `iserve-ui-refinement-postgres-test-1` | `postgres:18.3-trixie` | Up 2d healthy; 5533→5432 | 288.4 MiB [M] | Another worktree test service; must not be touched |
| `iserve-ui-refinement-garage-dev-1` | `dxflrs/garage:v2.6.0` | Up 2d healthy; 3910, 3913 | 33.57 MiB [M] | Another worktree dev Garage; must not be touched |
| exited `iserve-seed-qa-*` | postgres/garage | Exited 3d | — | Historical leftovers; not owned by R07.0 |
| unrelated exited containers | various | Exited weeks ago | — | Out of scope; never enumerate/prune as part of test env work |

Live i-serve containers total ~608 MiB [M], leaving ~3.22 GiB under the Docker cap. Listening ports observed include Docker Desktop-proxied 5434, 5533, 5433, 3900, 3903, 5534, 3910, 3913, plus unrelated host services (Orca, omp, opencode, Figma agent, etc.). No Next/Bun app server was listening during the snapshot. Relevant process inventory showed Docker Desktop backend/VM processes, PostgreSQL container processes and multiple `omp` processes; no current i-serve dev stack.

## Component memory profile

| Component | Per lane | Memory | Basis |
|---|---:|---:|---|
| Next production server | 1 | 350–700 MiB idle; 500–1,000 MiB under E2E | [E]; no measured RSS in repo [U] |
| Realtime Bun gateway | 1 | 120–300 MiB | [E]; no measured RSS [U] |
| Worker Bun process | 0–1 | 120–300 MiB | [E]; not started by Playwright |
| PostgreSQL | 0–1 | 84–288 MiB idle [M]; 200–500 MiB under load [E] | Docker stats; compose has no memory limits |
| Garage | 0–1 | 31–34 MiB idle [M]; 80–200 MiB loaded [E] | Docker stats |
| Chromium (Playwright) | 1 | 250–600 MiB | [E] |
| Firefox/WebKit | transient | 200–400 MiB each | [E]; audio test launches them directly |
| Bun test process | 1 per lane | 150–500 MiB | [E]; serial per lane |
| `tsc --noEmit` | 1 exclusive | 600 MiB–1.5 GiB | [E]; historical 23–26s [H] |
| SMTP stub | in-process | <10 MiB | [E]; 3.2 ms startup [H] |
| Docker VM/daemon | shared | cap 3.825 GiB [M]; host-side VM overhead [U] | |

## Historical cost anchors (not extrapolated)

[M/H from prior runs; source `baseline.md` and R06.0/R06.1/R05 evidence]: DB create 36.9 ms, drop 18.1 ms, first migration 391.7 ms, replay 17.1 ms, schema reset 73.8 ms, wrapper/framework ~0.5 s per invocation, SMTP ~3.2 ms, preflight ~11 ms; banner grouped median 7908 ms → 2678 ms after R06.1; production build ~41 s; `test:fast` ~6.3–7.65 s; typecheck ~23–26 s. Startup costs for Next/realtime/Chromium/Garage containers in a standby design are not measured [U].

## Scenario feasibility

Peak estimates assume one E2E lane = Next 700 + realtime 250 + Chromium 600 = 1,550 MiB, plus dedicated PG 300 + Garage 128 MiB [E].

| Scenario | Host peak estimate | Docker containers | CPU | Assessment |
|---|---:|---:|---:|---|
| F1 one standby | 1.93 GiB | ~1.04 GiB of 3.83 GiB | 2–4 / 8 | Safe starting point |
| F2 two standby | 3.86 GiB | ~1.46 GiB, ~2.36 GiB free | 4–8 / 8 | Practical steady limit |
| F3 three standby | 5.79 GiB | ~1.89 GiB, ~1.93 GiB free | 6–12 / 8 | Burst only, never always-on |
| F4 two standby + third on-demand | 3.86 GiB steady, 5.79 GiB peak | same as F2/F3 | 8+ at peak | Recommended if gated |
| F5 shared test infra, 3 lanes | 5.45 GiB | ~1.54 GiB total incl. dev | 6–12 / 8 | Best capacity, needs isolation proof |

These are planning estimates, not measured limits. Swap is already 4,195/5,120 MiB used and disk is 93% full; memory pressure and disk headroom are the binding constraints.

## Conservative budget and admission thresholds for future runs

- Reserve ~3 GiB for OS/OMP/dev tooling, plus ~2 GiB safety; keep the standby/test pool peak <= ~6 GiB.
- Docker: preserve existing ~608 MiB dev containers; reserve test-env infrastructure within ~1.5 GiB and keep >= ~1.5 GiB Docker headroom. Do not containerize Next/realtime/Playwright browsers by default.
- Disk: preserve >= 10 GiB free; estimate 2 GiB per env with shared immutable build or 4 GiB per env with isolated worktree; clean rebuildable Docker cache only with owner approval and never prune dev volumes.
- CPU: builds/typecheck are exclusive jobs (max one at a time); E2E lanes share 8 logical CPUs.
- Proposed adaptive stop-admission thresholds for R08 validation: swap free < 1 GiB, memory pressure free < 25%, Docker usage > 3.0 GiB, load average > 8, or disk free < 10 GiB [all proposed, unverified].
- 24 is a global ceiling, not a target. Realistic starting admission: 2 E2E lanes, at most 4 unit/integration lanes, <= 8–10 admitted processes; validate with measurements before raising.

## Capacity measurement plan for R08

1. Capture baseline `vm_stat`, `memory_pressure`, swap, `docker stats`, relevant RSS and disk.
2. Measure components individually (3 repetitions, p50/p95 peak): Next prod idle/under E2E, realtime idle/audio, Bun test fast/unit, `tsc`, Chromium, Firefox/WebKit audio, PG/Garage under load. Use `/usr/bin/time -l` or low-frequency RSS sampling.
3. Scale F1 → F2 → F3 and F4; also test shared PG with 1/2/3 ephemeral DBs. Record wall time, p95 E2E step, failures, swap delta, memory pressure, load and disk delta.
4. Record PostgreSQL connection counts and `max_connections` behavior at 1/2/3 concurrent workers.
5. Start R08 with F1 then F2 (and F5 shared PG only after isolation proof); do not start with F3. Run 30-minute steady state plus one full E2E per lane.
6. Close unknowns: Next RSS, Chromium RSS, PG under concurrency, Docker VM host overhead, build/`.next` copy cost.
