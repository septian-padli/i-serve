# R08.2 — Startup, adaptive admission and competing sessions

`bun run test:auto` now accepts opt-in `--auto-start` for missing owned test-environment slots. Slot inspection remains read-only and refuses foreign, stale, degraded, malformed or ambiguous state. Ready slots stay usable while busy; missing slots start at most once, only when requested by slot-bearing work, through the existing public lifecycle command without enabling Garage. Fast-only selections never inspect or start a slot.

Admission enforces host-global ceilings of 24 leaf workers and 24 weight units from the fixed OS-account root. The default operative policy keeps two managed workers and ten weight units so one realtime E2E job fits alone. An explicit `--max-workers 4` or higher on a healthy host allows up to four workers; measured pressure or an unavailable pressure probe lowers admission to one worker. Flags and environment cannot relocate the admission root or exceed the hard 24/24 ceilings. Queueing is fair and bounded; timed-out or aborted requests hold no permits. Reservations persist `spawning` with a unique marker before spawn, transition to `running` with child identity, and release only with exact-token proof and no live marker, child or runner ownership. Recovery retains uncertain reservations and fails closed on invalid state.

Direct legacy commands remain outside scheduler admission and are documented as unmanaged. The scheduler never provisions slots, starts Garage, owns runner database cleanup or claims coverage of direct invocations.

## Verification

- Focused scheduler tests: 63 passed, 0 failed, 4,091 assertions across admission, inventory, orchestration and planning. Coverage includes deterministic host pressure injection, hard 24/24 saturation across sessions, up to four adaptive workers, realtime weight-10 exclusivity, out-of-lock pressure and marker probes, expiry during lock waits, null-slot scope rejection, malformed job validation, fair queue reservation, hostile slot metadata, opt-in startup refusal/once-only behavior, signal forwarding and bounded waits.
- Cross-session real probe: `tests/auth/invitations-service.test.ts` on t1 and `tests/banners/banners-service.test.ts` on t2 overlapped; a competing t1 request was refused busy after 100 ms and the later t1/t2 pair passed (22 and 17 cases).
- SIGTERM interruption of a scheduled invitations run exited 143 with one interrupted result and no survivors.
- Typecheck, targeted ESLint and Prettier checks passed on the scheduler sources and tests.
- Independent DeepSeek review findings on malformed job preflight, expiry during lock waiting and slot-scope consistency were fixed with regression tests.

R08.3 uses this controller for matched throughput measurements and the E2E concurrency decision. Owner acceptance remains pending.
