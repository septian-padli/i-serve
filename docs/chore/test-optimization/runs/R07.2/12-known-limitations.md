# R07.2 — Known Limitations

- R07.2B warm standby and artifact relocation were not implemented; deferral is evidence-based.
- Canonical `.next` is rebuilt in place; raw unwrapped `next build` bypasses the guard. Wrapped build, direct `test:artifacts`, guarded `bun run start`, and managed E2E use the shared artifact guard.
- Build key tracks explicit roots/configs and `NEXT_PUBLIC_*`/build flags via `@next/env`. Future build-affecting shell env outside this contract must be classified explicitly; current runtime `BETTER_AUTH_URL` usage in `next.config.ts` is treated as runtime (validated in managed E2E).
- Test/spec files under `src` are excluded to avoid test-only rebuilds; Next typecheck still reads them, so a type-only test edit may affect a future build without invalidating output chunks; rerun affected tests.
- Realtime webServer starts conservatively for every managed E2E call; per-selection skipping not implemented.
- Realtime identity proof uses the gateway's actual session-cookie + DB role/conversation lookup over a real WebSocket upgrade; current upgrade path does not consume a separate ticket. Full hello/audio protocol is not exercised by the probe.
- Direct CI Playwright path was not executed end-to-end; workflow unchanged; build/test:artifacts/preflight safety defaults verified directly. Owner decision pending on keeping direct CI invocation.
- SIGKILL of runner while descendants remain is guarded by lease/run-record refusal and recorded-child liveness; port-closure check runs in normal cleanup, not stale recovery.
- `flock` runtime-verified on macOS; Linux path inherited from R07.1.1 unverified here.
- No full `test:unit`/`test:integration`/`test:e2e`, cross-browser matrix, contracts/evidence gates, Docker production build or historical benchmark ran.
- Combined RSS sum double-counts shared pages (upper bound); PostgreSQL memory observed post-run, not peak-sampled.
