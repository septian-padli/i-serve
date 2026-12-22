# R08.1 — Scheduler foundation

The additive `bun run test:auto -- --plan <paths...>` planner normalizes explicit selections, rejects unknowns and reports exclusions. The runtime uses the existing fast, unit, integration and managed E2E wrappers. Direct commands remain outside admission. The initial limits are two single-worker jobs and eight weight units. An explicit realtime job weighing ten requires subsequent admission tuning or the direct managed E2E wrapper.

The R08.0 CSV describes 216 unique files. Four scheduler regressions bring the inventory to 220. The fast allowlist stays at 103. The four previously unlisted exclusions and the four new files now have explicit non-fast entries. The 31 historical non-DB slot candidates retain the suite preload. No unproven pure promotion was made. Config, config-metadata and postgres fixtures use temporary roots. Locking-concurrency and runner-shutdown run alone with the lifecycle scope. Fourteen full E2E fixtures require effective realtime in addition to the two explicitly realtime profiles. Full-seed integrity remains separate.

The admission root comes from the OS account. A short file lock protects queue tickets, scoped reservations and exact-token cleanup. The spawning marker precedes child launch. Uncertain process or lease ownership retains the reservation. Worker logs and the summary stay private.

## Verification

- 46 isolated scheduler tests passed with 3,963 assertions. Targeted lint and typecheck passed after correcting imports, fixture expectations and closure types.
- With an unavailable Docker socket, a plan deduplicated four arguments to three files without creating the scheduler state directory.
- The first real mixed run took 2.36 s. Audio validation ran seven cases without a slot, invitations service ran 22 on t1 and banners service ran six on t2. All three succeeded. A second run after fence cleanup took 2.31 s.
- Independent DeepSeek review raised a possible signal false pass. Bun 1.3.14 returned 130, 143 and 137 in SIGINT, SIGTERM and SIGKILL probes. The scheduler now explicitly rejects any job declaring more than one worker. Existing direct argument parsing and signal behavior remain unchanged.

R08.2 covers startup, adaptive admission and competing sessions. Owner acceptance remains pending.
