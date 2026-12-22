# R07.2-PREP — Independent Architecture Challenge Record

## Reviewer

- **Agent G:** fresh Tier-1 domain agent (`9router/opg/deepseek-v4.1-flash`, resolved `:high`), not an author of the reports. Static/read-only review; no runtime commands, edits, builds, servers, tests, databases or Docker operations.
- Reviewed source and `01`–`05`/`08` drafts, challenged contradictions, stale-code reuse, artifact relocation assumptions, `.next` conflicts, app/DB identity mismatch, realtime/auth isolation, server ownership, resource/worker limits, complexity, rollback and unsupported performance claims.

## Initial verdict: `CORRECTIONS_REQUIRED`

| # | Finding | Disposition |
|---|---|---|
| 1 | D5/shared cache/relocation/lazy warm servers in `02 §3` contradicted `05` E1 recommendation and added avoidable complexity | Corrected: split R07.2A (E1 + one canonical verified `.next`; fresh processes; no copies/cache/warm servers) and deferred R07.2B; `02`, `06`, `08` aligned. |
| 2 | CI direct `bun --bun playwright test` + fixed `iserve_e2e_test` path unresolved and would break if Playwright config changed; CI workflow changes were excluded | Corrected: `05`/`08` require keeping the direct CI path working with same safety defaults or an explicit owner decision to migrate CI to `bun run test:e2e`; recorded as owner decision. |
| 3 | "Release lease after cleanup" was false for E2E: `prepareRunnerIntegration` rejects E2E and standalone E2E has no R07.1 lease/run record | Corrected: `04`/`05`/`08` state E2E currently has no lease/run record; R07.2A must add an E2E invocation lock/run record or explicitly extend t1 opt-in; no false lease claim. |
| 4 | Playwright server ownership was overprescribed (runner-owned process groups mandated) | Corrected: preferred smaller definite shape — Playwright owns `webServer` spawn/stop with `reuseExistingServer:false`, loopback `--hostname`, `gracefulShutdown`, override/port refusal; runner owns pre-Playwright freshness/DB/seeds/lock/probes/output and verifies Playwright exit + closed ports; runner-owned groups optional owner choice. |
| 5 | "Run-unique synthetic Lecturer" probe conflicted with single-Lecturer bootstrap and fixture email derivation | Corrected in `04 §9`, `05 §4.2/§5.2/§7`, `08 §7`: generate run-unique credentials for the existing fixture Lecturer via `BOOTSTRAP_LECTURER_*`/`E2E_LECTURER_*`; probe after direct prerequisite seeds and before fixture HTTP seeds. |
| 6 | `.env*` build-key policy mixed runtime DB/auth/SMTP values into build invalidation and could force needless rebuilds | Corrected: hash only proven build-affecting values (`NEXT_PUBLIC_*`/build flags, toolchain/config); runtime env recorded separately; `03` row updated; conservative option noted without shared-cache claim. |
| 7 | Relocation rationale overstated absolute-layout requirement and made `NEXT_DIST_DIR` a prerequisite without proof | Corrected: `required-server-files.json` contains absolute metadata but normal `next start` fields not proven required; relocation unproven; require smoke proof before R07.2B; no `NEXT_DIST_DIR` prerequisite for R07.2A; `.next` alone insufficient. |
| 8 | Disk estimate misleading (~1.7 GiB included dev/cache) and headroom tight | Corrected: `.next` ~1.7 GiB includes ~1.5 GiB dev + ~143 MiB cache; production output excluding dev/cache ~60.7 MiB; node_modules ~941 MiB; disk headroom tight; future copies must own writable caches. |
| 9 | Hidden cache writes/copy contract incomplete (writable `.next/cache` ownership) | Corrected in `02`/`06`/`08`: per-env copies (R07.2B only) must own writable caches; no shared/hardlinked mutable caches. |
| 10 | Queue/resource limit coverage incomplete (app dispatch pin, worker count, resource gate) | Corrected: `ENABLE_QUEUE_DISPATCH=false` for app and realtime; no worker; single E2E lane; explicit measured RSS/disk/startup gate before t2/warm/24-worker expansion. |
| 11 | Missing rollback/crash contract | Corrected in `08 §9`: run record for Playwright runner child + exact DB; stop/verify before drop; cleanup failure retains state and fails closed; no kill by port/PID alone; mode/rollback boundary. |
| 12 | Unsupported performance claims (D5 fastest/lowest memory, historical build/copy) | Corrected: statements marked unverified; no decision depends on unbenchmarked speedups; historical observations kept within scope. |

## Follow-up review (after corrections)

Reviewer re-read `01`–`06`/`08` and returned **`APPROVE_WITH_CONDITIONS`** on the corrected direction: R07.2A E1 + canonical verified build is coherent; R07.2B deferred; prior blocking contradictions substantially resolved. Remaining doc conditions:

1. Missing `07-independent-review.md` — this file added.
2. `02 §1.2` SMTP "unreachable/stub" wording and `next start` serialized-config wording — corrected to ambient-preserving SMTP fallbacks and live-config/experimental-compile wording.
3. D2 terminology inconsistency between `02` and `06` — D2 rows/headers/memory/browser/disk/implementation rows corrected to canonical `.next` + fresh processes, no copies (R07.2A), D5 deferred.
4. Residual "run-unique synthetic Lecturer" wording in `05 §4.2/§5.2.1` — replaced with existing fixture Lecturer + run-unique credentials.
5. Playwright ownership contract needed one definitive shape — clarified: Playwright owns `webServer` spawn/stop; runner owns pre-Playwright freshness/DB/seeds/lock/probes/output and verifies Playwright exit/closed ports, no webServer PID claim; runner-owned process groups optional separate decision.
6. Direct seed/order responsibility explicit — `run-suite`/pre-Playwright setup migrates/direct-seeds; Playwright spawns servers; `globalSetup` verifies markers/probes and runs HTTP fixture seeds.
7. Freshness verification hook named — `run-suite`/preflight before spawning Playwright; direct CI path `test:artifacts` + preflight; no new server wrapper.
8. Mode/rollback/CI contract definitive sentence — safety defaults land unconditionally in `playwright.config.ts`; managed-mode opt-in governs disposable DB/lock/identity/outputs; CI direct path retains safety defaults unless owner migrates CI.

All eight document conditions were applied. No runtime evidence or implementation claim is made by this preparation; static review only. Final acceptance remains with the owner/external review; no R07.2 implementation is authorized.

## Final follow-up verdict: `APPROVE_WITH_CONDITIONS` → wording conditions applied

After the eight conditions were applied, G returned `APPROVE_WITH_CONDITIONS`: no architecture redesign remains; core direction coherent. Final document consistency conditions and disposition:

1. `02 §5` still mixed R07.2B distDir/relocation/cache into minimal changes; §4.2 GC/cache needed R07.2B label — split into R07.2A vs R07.2B lists and labelled §4.2 R07.2B-only.
2. `02 §4.1` server/realtime-start verification wording — replaced with definitive `run-suite`/preflight hook before spawning Playwright (direct CI: `test:artifacts` + preflight; no server wrapper).
3. `05 §4.2` cleanup wording implied runner-owned webServer PIDs — aligned to Playwright-owned webServer spawn/stop; runner verifies child exit/closed ports; runner-owned groups optional.
4. `E2E_BASE_URL`/diagnostic-mode ambiguity — R07.2A refuses `E2E_BASE_URL`/managed server commands unconditionally (no unmanaged bypass); CI direct path clarified as keeping its existing CI migration + `globalSetup` seeds with unconditional safety defaults, or migrating CI to `test:e2e` by owner decision; managed R07.2A requires pre-Playwright migrate/direct seeds.
5. Review trail updated here with final wording-verdict disposition.

No further architectural objections were raised. Static review only; no runtime evidence is claimed; no R07.2 implementation is authorized.
