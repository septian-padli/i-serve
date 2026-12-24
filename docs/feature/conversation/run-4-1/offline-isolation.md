# RUN 4.1 Offline Isolation and Provider Boundary

## Application execution boundary
- All application tests and browser runs execute against loopback disposable PostgreSQL `iserve-r41-pg` (`postgres:18.3-trixie`, `127.0.0.1:5620`) with freshly created per-lane and ephemeral QA/E2E databases. Foreign containers (`iserve-foundation-postgres-dev-1`, run 5/6A slots, Garage dev) were inspected only and never mutated.
- Bun suites preload `tests/setup/offline-ai.ts`, which pins `AI_PROVIDER_MODE`, `AI_LIVE_MODE`, `AI_EVALUATOR_MODE`, `AI_SPEECH_MODE`, `AI_TTS_MODE` to `mock` and deletes Gemini/Azure credentials.
- Playwright `playwright.config.ts` pins all AI modes to `mock`, clears provider keys, uses `ASSET_STORAGE_DRIVER=mock`, loopback SMTP capture stub via `scripts/test/start-e2e-production.ts`, and loopback ports only. Production build is served on loopback with `ISE_E2E_MANAGED=1` ports or explicit isolated port from `run-suite.ts`.
- No real provider adapter calls, paid model calls for the application, external SMTP/OAuth, cloud DB/object storage, real participant data, real audio or real exports were performed.

## Network exceptions actually used
1. Read-only Git remote verification (`git ls-remote origin refs/heads/conversation-production`) at preflight and after push.
2. Authorized model routes only: M0 `9router/opg/deepseek-v4.1-flash`; H1-H5 harnesses `9router/opg/hy4-flash`; H6/subagents `9router/opg/subq-savant-1.4-free`. No `9router/fr/*` or `9router/cx/*` route was requested; no fallback substitution.
3. Authorized normal non-force push to `origin conversation-production` only (see delivery receipt in final response).

## Secrets and privacy
- No secrets printed; credential-bearing URLs are described without secrets in evidence.
- Consent fixtures use synthetic student/lecturer profiles and synthetic policy versions; no historical account was marked consented.
- Export audit logs record metadata only; no raw export CSV, names, emails, audio, transcripts or tokens are committed.
- Temporary evidence and provider minimization tests use deterministic mock adapters and synthetic fixtures only.

## Residual limitations
- Live-provider validation, real participant processing, real SMTP/OAuth and real-data export remain intentionally unexercised and blocked by O-07/O-08 and academic decisions.
- All E2E runs used loopback ephemeral DBs derived from `iserve_e2e_r41_test`, mock AI modes, `ASSET_STORAGE_DRIVER=mock`, loopback SMTP capture, and synthetic OAuth/lecturer env. Final full Playwright: 168 passed, 0 failed, 0 skipped (10.0m) on build key `309598f8b3fc...`.
- Test runner also used synthetic consent policy text/version (`r41-browser-consent-v1`) only for isolated E2E; production default remains unconfigured and fail-closed. No real provider credential was consumed or logged.
