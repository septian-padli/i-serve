# R03 — Validation Record

**Environment:** Bun `1.3.14`, macOS arm64, branch `test-optimize`, starting HEAD `a59fe730fbe0683421235a3fe5d1aa1686f3b26916209af09e4aa58f062211b5`.  
**Budget:** one integrated validation cycle; no dependency installation, no prohibited heavy suites, no database provisioning.

## Invocations

| # | Command | Exit | Wall | Result |
|---|---|---:|---:|---|
| 1 | `bun run test:fast` | 0 | 5.84s | 83 files; 1,032 pass; 0 fail; 0 skip; 7,560 expect calls; Bun internal 5.60s (run concurrently with contracts lane) |
| 2 | `bun run contracts:verify` | 0 | 5.16s | `PASS contracts; schemas 168; refs 1458; paths 97; operations 118; fixtures 38+39; fixture roots 32; requirements 57; tables 45`; DTO parity 387 cases; generated types match; Redocly valid with 10 existing warnings, 0 errors |
| 3 | `bun run typecheck` | 0 | 5.40s | 0 errors |
| 4 | `bunx eslint` targeted changed executable files (8 files) | 0 | 2.26s | PASS |
| 5 | `bunx prettier --check` targeted files | 1 | 0.34s | Warned only `tests/infrastructure/test-smtp-preload.test.ts` |
| 6 | `git diff --check` | 0 | instant | PASS |
| 7 | `bunx prettier --write tests/infrastructure/test-smtp-preload.test.ts` | 0 | 0.22s | Formatting correction only |
| 8 | `bunx prettier --check` targeted files rerun | 0 | 0.30s | PASS |
| 9 | `git diff --check` rerun | 0 | instant | PASS |
| 10 | `bun .tmp/r03/smtp-smoke.ts` (initial) | 1 | 0.06s | Diagnostic: Bun rejected unprefixed `.tmp` path filter; no tests ran |
| 11 | `bun .tmp/r03/smtp-smoke.ts` rerun with `./.tmp/...` | 0 | 0.09s | 1 pass, 0 fail; 3 expect calls; confirmed Bun parallel worker preload reused runner SMTP endpoint |
| 12 | `bun run test:fast -- tests/infrastructure/test-smtp-preload.test.ts` | 0 | 0.08s | 16 pass; 0 fail; 47 expect calls after formatting correction |

**Total validation invocations:** 12. All retries were for formatting or the temporary smoke path diagnostic; no test rerun was used to hide failures.

## Targeted file selections

- ESLint/Prettier: `package.json`, `scripts/test/fast-env.ts`, `scripts/test/fast-suite.ts`, `scripts/test/preflight.ts`, `scripts/test/run-suite.ts`, `tests/setup/test-smtp.ts`, `tests/setup/test-smtp-ownership.ts`, `tests/infrastructure/preflight-root.test.ts`, `tests/infrastructure/test-smtp-preload.test.ts`.
- New fast-suite manifest files: `tests/infrastructure/preflight-root.test.ts`, `tests/infrastructure/test-smtp-preload.test.ts`.
- SMTP smoke used a temporary local loopback stub and temporary test file under `.tmp/r03/`, removed after validation; no application infrastructure, database or external SMTP contacted.

## Contract evidence

- Fixture counts: 77 total, 38 valid, 39 invalid (confirmed by `check.ts` runtime and the R03 static fixture inventory).
- DTO parity: 387 cases, exit 0.
- Generated types: drift check PASS.
- Redocly lint: valid, 10 warnings (existing `info-license` and unused component rules); no contract documents changed in R03, so warnings are not introduced by this run.

## Fast-suite comparison

R02.1 reference: 81 files, 1,007 pass, 0 fail, 0 skip, 0 errors, 6.30s. R03 adds 2 fast-eligible regression files (+25 tests → 83 files, 1,032 pass). No existing test was removed or skipped; zero failures and zero unhandled errors.

## Intentionally omitted validation

Full `test:unit`, `test:integration`, `test:e2e`, `contracts:test` standalone, `test:preflight` standalone, `test:evidence`, database-backed wrapper smoke, production build, full lint/format, benchmarks, E2E/Playwright, real AI/email/Garage and dependency installation. No historical evidence was modified or regenerated.
