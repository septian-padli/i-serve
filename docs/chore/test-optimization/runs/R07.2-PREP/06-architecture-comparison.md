# R07.2-PREP — Architecture Comparison

**Status:** read-only comparison and proposal; no implementation authorized. Detailed source evidence is in `02-nextjs-build-lifecycle.md`, `03-freshness-matrix.csv`, `04-realtime-and-db-identity.md`, and `05-e2e-isolation.md`.

## 1. Next.js/build alternatives (D1–D5)

| Option | Isolation risk | Build/startup behavior | Initial R07.2A? |
|---|---|---|---|
| D1 dedicated dev server per env | High: dev-only config/HMR, shared `.next/dev/lock`, source/dev interference, non-production fidelity | No prod build, but cold compile and shared worktree/filesystem interference; resource use per dev compiler | **No** for E2E freshness baseline |
| D2 single verified production build + isolated runtime contexts | Low when the build is canonical and no concurrent build/mutable server shares it; raw shared mutable `.next` across servers/builds is unsafe | One production build verified by content key; fresh `next start` per invocation reads the same immutable build; no rebuild per invocation | **Yes (R07.2A):** single canonical verified production `.next` with E1 fresh processes; no concurrent build while serving |
| D3 separate production build dirs per env | Low runtime isolation but duplicates builds and still shares root generated files (`next-env.d.ts`/tsconfig) unless serialized | Multiple builds and disk copies; useful only if multi-env copies are later justified | **Deferred (R07.2B)** |
| D4 isolated snapshots/worktrees | Strong build isolation; disk/worktree overhead | Good build isolation pattern (R05/benchmark precedent) but does not by itself provide reuse; copying large trees is costly | **Deferred**; fallback only if relocation/copy is later needed |
| D5 shared build cache + per-env copies + lazy/warm server | Highest complexity: shared cache GC, relocation, writable caches, warm process/state isolation, rollback | Potential build/startup savings are **unproven**; requires relocation smoke, writable per-env cache ownership, measured disk/RSS and cleanup | **No for R07.2A; R07.2B only if separately authorized after proof** |

**Decision:** R07.2A uses D2-lite: one canonical production build verified by content-key freshness, with fresh production processes per invocation. Never share a mutable `.next` across concurrent servers or a server plus build. `.next` alone is not relocatable evidence; `public/`, config, `package.json` and `node_modules` are also runtime inputs. Relocation/`NEXT_DIST_DIR` changes are not an R07.2A prerequisite.

## 2. Runtime/database alternatives (E1–E4)

| Option | Freshness/state isolation | Startup/cleanup complexity | Verdict |
|---|---|---|---|
| E1 fresh disposable DB + fresh app/realtime per invocation | Highest: empty pools/singletons/rate limits/mock storage, fresh sockets; DB reset not needed | Moderate: migrate/seed per run and start/stop app+realtime every invocation; correctness-first | **Adopt for R07.2A** |
| E2 persistent env DB with exclusive reset + verified clean app | Only clean if app is restarted too; otherwise stale pools/caches/rate limits/queue state remain; reset protocol absent | High reset/serialization/state-cleanup complexity | Defer; nearly E1 if app restarts anyway |
| E3 warm retained server for bounded compatible group | Retains persistent pools, rate limits, caches, mock storage, sockets; failed run poisons group; needs fencing/epoch/token/GC | Highest migration+group complexity | Defer to R07.4/measurement need |
| E4 hybrid by test category | Requires category policy, two lifecycles, cache correctness per category | Highest policy/implementation complexity | Defer until E1/E3 measurements and separate authorization |

**Decision:** E1 only for R07.2A. Multi-env/t2/t3, warm servers and category hybrid remain future owner decisions.

## 3. Optimization ranking: benefit vs isolation risk

| Priority | Optimization | Benefit (qualified) | Isolation risk / conditions |
|---|---|---|---|
| 1 | Disable `reuseExistingServer`, loopback bind, reject managed overrides, fail on occupied ports | Eliminates split-brain A/B and dev-server collision; high correctness benefit | Low; keep CI path working (owner decision) |
| 2 | Fresh disposable DB + fresh app/realtime (E1) | Removes stale process state, auth/rate-limit/cache/session leakage; straightforward proof | Moderate startup cost; requires migrate-before-spawn and ownership/lock/run record |
| 3 | Pin/scrub environment + per-run output/fixture/log roots | Prevents ambient SMTP/queue/cookie/evidence leakage and artifact clobber | Low; fixture/screenshot paths must become env-driven |
| 4 | Fixture-Lecturer run-unique credentials + existing-route identity probes | Proves app/direct/realtime all observe B without new production endpoints/secrets | Low-moderate; observe auth rate limits and verify Next `.env` precedence |
| 5 | Content-keyed build freshness in E2E path | Prevents stale build reuse after dirty edits; avoids rebuilding on irrelevant changes when safe | Moderate implementation; must not trust HEAD/mtime/BUILD_ID; separate build vs runtime env |
| 6 | Canonical single verified build reuse across invocations (no per-env copy yet) | Saves rebuild cost without cache/relocation complexity | Low when one active lane/no concurrent build; still must verify key at start |
| 7 | R07.2B artifact copy/relocation/shared cache | Possible build reuse across envs/GC | High; unproven relocation, disk pressure, writable cache ownership; requires smoke + measurement |
| 8 | Warm/lazy server reuse (E3/D5) | Possible startup savings | High stale-state/fencing risk; requires measured need and separate lifecycle design |

No speedup for any item is promised here. Historical R05 build (~41 s in R07.0 notes), R06.1 banner (~2.68 s) and R07.1 t1 (~3.10 s) are scoped observations, not matched measurements for R07.2. Resource measurement is a gate before t2/warm reuse.

## 4. First implementation slice (proposal only)

**R07.2A (single-lane E1 isolation + freshness gate):**
- Keep one canonical production build and verify it with a content-keyed freshness manifest; rebuild when relevant working-tree/non-ignored/untracked/staged/unstaged content, lockfile/config/generated source or build toolchain changes; refuse reuse on dirty mismatch.
- Owner-controlled E2E invocation: create disposable DB B, apply migrations and direct prerequisite seeds (including fixture Lecturer with run-unique credentials) before server spawn; acquire invocation lock/run record; spawn fresh app + realtime on loopback unique ports with pinned/scrubbed env and queue dispatch off; run identity probes; run Playwright with `reuseExistingServer:false`, `--hostname 127.0.0.1`, `gracefulShutdown`, per-run output/fixture/screenshot/log roots; stop processes before dropping B; clear record/release lock; fail closed on cleanup.
- Preserve standalone unit/integration behavior, API/health contracts, CI direct path (or migrate CI with explicit owner approval), and development infrastructure.

**R07.2B (deferred):** artifact copy/relocation proof, `NEXT_DIST_DIR`/config/tsconfig/verifier changes if proven, shared cache/GC, warm/lazy server reuse, multi-env/t2/t3, Garage/worker-backed lanes. Requires relocation smoke, measured RSS/disk/startup, rollback plan, and separate owner authorization.

## 5. Smallest valuable outcome

Implement only R07.2A. It addresses the highest-risk correctness failures (wrong server/DB reuse, stale application reuse, shared output, ambient env leakage) with comparatively low complexity and no new production endpoints. Defer all copy/cache/warm/multi-env optimizations until their benefit and resource headroom are measured.
