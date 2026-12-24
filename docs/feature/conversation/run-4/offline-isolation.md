# RUN 4 Offline Isolation and Provider Boundary

## Application execution boundary

- All application tests and browser runs executed against loopback disposable PostgreSQL (`iserve-qa-pg`, `postgres:18.3-trixie`, `127.0.0.1:5610`) with freshly created QA/E2E databases and dropped after use. Owner dev containers (`iserve-foundation-postgres-dev-1`, Garage dev) were inspected only and never mutated.
- `tests/setup/offline-ai.ts` preload pins `AI_PROVIDER_MODE`, `AI_LIVE_MODE`, `AI_EVALUATOR_MODE`, `AI_SPEECH_MODE`, `AI_TTS_MODE` to `mock` and deletes Gemini/Azure keys for Bun tests.
- Playwright `playwright.config.ts` pins all AI modes to `mock`, sets empty provider keys, `ASSET_STORAGE_DRIVER=mock`, loopback SMTP capture stub via `scripts/test/start-e2e-production.ts`, and loopback ports. Browser runs used `run-suite.ts e2e` standalone with our disposable loopback DB and a synthetic lecturer bootstrap (`lecturer.e2e@example.test`) only in process env; no real inbox/provider contacted.
- No real-provider adapters were exercised. No paid call, network provider request, external SMTP, cloud DB, object storage or deployment occurred.
- Owner `.env`, credentials, `PROMPT.md`, PNG files and foreign test slots `t1`/`t2` (owned by another worktree) were left untouched. All new env values used in tests were local synthetic placeholders (e.g., Google OAuth fake env solely to satisfy existing route tests, synthetic lecturer bootstrap, consent policy test version).

## Network exceptions actually used

1. Git remote read-only verification (`git ls-remote origin refs/heads/conversation-production`) to confirm remote HEAD matched base before work and after push.
2. Authorized model route calls: implementation harness and independent review subagent requested via configured OMP route (`9router/opg/deepseek-v4.1-flash` session model; reviewer `9router/opg/subq-savant-1.4-free` per authorization). No alternative/fallback provider was requested.
3. Final normal non-force push to `origin conversation-production` only (see delivery receipt in final response).

## Secrets/privacy evidence

- No secrets printed; credential-bearing URL segments are redacted in notes.
- P10 consent tests use synthetic student/lecturer profiles and synthetic policy version; no real participant identity/audio.
- P11 export audit log records only outcome/status/code/format/rowCount; export tests assert absence of raw slugs, names, emails, feedback, audio and student identifiers from CSV body.
- New tests do not log provider payloads, audio bytes, transcripts or tokens.

## Residual limitations

- Live provider validation, real participant processing, real SMTP delivery and real-data export were intentionally not tested and remain blocked by O-07/O-08 and academic approvals.
- Full browser offline isolation relies on existing runner enforcement; full Playwright result is recorded in [report.md](report.md) and [gates.csv](gates.csv).
