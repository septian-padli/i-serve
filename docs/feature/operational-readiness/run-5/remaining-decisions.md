# Run 5 Remaining Decisions and Limitations

## Blocked external decisions / validations

1. **Real provider validation (P09/P13/P18):** Gemini Live/Evaluator/TTS, Azure Speech, real SMTP delivery, real Google OAuth and production domain/DNS remain external and unapproved. No real key/provider call was made.
2. **Physical device validation (P19):** Real iPhone/Safari and Android/Chrome checklist is `NOT_RUN`; emulation is not hardware validation.
3. **Production backup/monitoring (P20/P21):** Production RPO/RTO, encrypted off-site backup, restore on production-size volumes, centralized logging/alerting, queue backlog monitoring, and controlled production WebSocket disconnect telemetry remain external operator work.
4. **C09 product/academic wording:** ADR-109 records the presentation-only note that all listed objectives are met while session completion still awaits the unlisted closing interaction. The server closing rule is unchanged; product/academic review of copy/disclosure is recommended before real learner rollout.
5. **Formal accessibility certification:** No WCAG/axe/Lighthouse/screen-reader certification was performed; rendered-markup checks are not formal certification.
6. **Run 4 integration:** Active concurrent branch differs from baseline in overlapping `docs/DECISIONS.md`, `scripts/test/auto-suite.ts`, `tests/test-env/scheduler-inventory.test.ts` and `src/features/student/student-copy.ts`, plus uncommitted Run 4 changes to Playwright/fixtures/contracts. Resolve under future owner-authorized integration; no merge was attempted.

## Engineering coverage gaps deliberately left as PARTIAL/NOT_RUN

- P09: no production-ready learning audio exists locally (only dummy fixture); assessment of real TTS quality/cost/human pronunciation not performed.
- P13: browser background/foreground visibility (A12), duplicate-tab browser behavior (A11), network-flap reconnect loop (A10), mobile-like browser sequence (A19) remain partial/NOT_RUN; server/client deterministic tests pass.
- P18: expired-invitation and replay paths rely on existing suites; browser OAuth notice rendering and live email delivery not exercised.
- P19: orientation/resize (A13), background/foreground (A10), browser missing-device/denial experiments partial; no physical-device validation.
- P20: production-volume restore failure injection and temporary evidence lifecycle at scale not exercised; disposable drill only.
- P21: live killed-worker probe/backlog metric not implemented; production monitoring not configured.
- P22: `ErrorState`/`Dialog`/`Sheet` locale adoption is partial (many in-tree call sites still default `en`); no comprehensive keyboard/screen-reader audit.

## Current-state clarification (Run 7 / Run 7.1)
This file is the historical Run 5 snapshot. Later integration (Run 7 `3fda39f` / merge `023e1ee`) localized retry actions across 19 error-state call sites and added EN/ID Dashboard SSR coverage. Run 5's partial-adoption statements above remain accurate for the Run 5 point in time and are not rewritten; see `docs/feature/release-validation/run-7-1/` for the current P22 disposition.
## Residual review nits accepted/documented

- Drill target database name remains explicit `iserve_r5_h4_restore_test` (fails closed); port is derived from source URL unless `DRILL_ALLOWED_PORT` is set, so port check proves source/target agreement rather than hard-coding 5601.
- Process-interruption cleanup of drill target database was verified in normal runs; a hard SIGKILL mid-drill is not guaranteed to drop target (operator can drop the named disposable DB).
- New Run 5 unit tests are classified in `scripts/test/auto-suite.ts` but not added to Run 4-modified `scripts/test/fast-suite.ts`; `test:fast` warns and excludes them by design.
