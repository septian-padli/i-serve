# Run 6A — Defensive Readiness (P23-A13..A20)

> Scope: local offline review of existing defense controls and redaction for the
> capacity harness. Status: **readiness preparation only**, not security approval
> and not live defensive verification.

## 1. Acceptance Matrix

| ID                                                                         | Status                                             | Evidence                                                                                                                                                                         |
| -------------------------------------------------------------------------- | -------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A13 Review authorization regression evidence                               | PASS_OFFLINE                                       | §2 references existing auth/authorization tests and guards; targeted pure tests executed (`83 pass, 0 fail`)                                                                     |
| A14 Review logging/sanitizer regression evidence                           | PASS_OFFLINE                                       | §3 references `logging.test.ts` and `redactDiagnostic`; redaction tests pass                                                                                                     |
| A15 Review compose/script guard regression evidence                        | PASS_OFFLINE                                       | §4 references env, target and ownership guards; `targets.ts` + existing guard tests pass                                                                                         |
| A16 Check `.env.example` for real secrets or confidential research content | PASS_OFFLINE                                       | §5 inspected `.env.example` (6.7K): placeholders only, no live credentials or research data                                                                                      |
| A17 Check repository for leaked secrets or confidential research data      | PREPARED_NOT_EXECUTED / PARTIALLY_VERIFIED_OFFLINE | §5 scoped static inspection of owned files and `.env.example`; full-repo secret scan and `scripts/security/scan-secrets.ts` (A18) require coordinator scope and are not run here |
| A18 Run or extend a secret-scanning script if part of approved scope       | NOT_APPLICABLE                                     | No approved owned secret-scanning script in this worktree; no new scanning scope granted to H3                                                                                   |
| A19 Plan future authorized production-like capacity measurement            | PASS_OFFLINE                                       | `docs/feature/release-validation/run-6a/capacity-readiness.md` §6                                                                                                                |
| A20 Define remaining requirements                                          | PASS_OFFLINE                                       | `capacity-readiness.md` §7 and §6 below                                                                                                                                          |

## 2. Authorization Regression Evidence (A13)

Existing controls referenced (not modified): `src/infrastructure/auth/guard.ts`,
`src/infrastructure/auth/client-ip.ts`, `src/app/api/auth/[...all]/route.ts`,
`tests/auth/google-oauth-policy.test.ts`,
`tests/infrastructure/auth-client-ip.test.ts`,
`tests/infrastructure/auth-rate-limit.test.ts`,
`tests/database/guard.test.ts`, `tests/test-env/ownership.test.ts`.

Targeted offline-safe command executed:
`AI_PROVIDER_MODE=mock bun test tests/auth/email-unavailable-copy.test.ts tests/auth/google-oauth-policy.test.ts tests/infrastructure/auth-client-ip.test.ts tests/infrastructure/auth-rate-limit.test.ts tests/database/guard.test.ts tests/storage/purge-staging-guard.test.ts tests/test-env/ownership.test.ts tests/integration/observability/logging.test.ts`
Result: `83 pass, 0 fail` (10256 expect calls, 342 ms). No DB, Docker, network or browser involved.

Coverage limitations: no live authenticated request/authorization E2E executed; server-side enforcement and account-status gating in production remain unverified pending integration/E2E gates.

## 3. Logging and Sanitizer Regression Evidence (A14)

Existing controls: `src/infrastructure/observability/logger.ts`,
`src/infrastructure/evidence/local-file-evidence-store.ts`,
`src/worker/handlers/cleanup-evidence.ts`,
`tests/integration/observability/logging.test.ts`.

Capacity harness additions: `redactDiagnostic()` and `sanitizeCapacityReport()` in `simulate.ts`/`runtime.ts` redact authorization, bearer tokens, cookies, passwords, API keys, emails and loopback `host:port` values, and strip secret-like object keys. Verified by `J6-13 / J6-14 log and diagnostic redaction plus authorization evidence` (14/14 harness tests pass).

Coverage limitations: redaction is defensive for capacity diagnostics only; it does not replace application log sanitizers or guarantee redaction of arbitrary novel secret formats.

## 4. Compose/Script Guard Regression Evidence (A15)

Existing controls: `scripts/database/guard.ts`, `scripts/test-env/ownership.ts`,
`scripts/test-env/assert-safe-target.ts`, `scripts/infrastructure/config/development-loopback.ts`,
`compose.test-env.yaml`, `deploy/production/compose.yaml`.

Capacity harness additions: explicit `ALLOWED_LOCAL_TARGETS` allowlist (`targets.ts`),
`assertSmokeAllowed()` opt-in gate for HTTP/WS loopback targets, `CAPACITY_BOUNDS` ceilings, and `assertScenarioWithinBounds()`. External hosts, production/staging/owner-dev hostnames, raw IPs, credentialed URLs and query strings are refused with `TargetRefusedError`. Verified by `A05 / A06 / J6-11 local-only target allowlist` tests.

## 5. Secret/Research-Data Hygiene (A16, A17)

`.env.example` inspection: placeholder values for `DATABASE_URL`, `BETTER_AUTH_SECRET`,
`BREVO_API_KEY`, provider keys, `GARAGE_*` and `CLOUDFLARE_*`; no real credentials,
tokens, private keys, student data, or confidential research figures observed.

Scoped check of all files created in this worktree by H3: no credentials, no
student voice/transcript data, no real endpoint addresses, no production measurements.
`scripts/security/scan-secrets.ts` and full-repository secret scanning are outside
H3's approved file ownership and were not executed; report this as a remaining gate.

## 6. Remaining Requirements (A20)

- Run available repository secret scan (`A18`) under coordinator-approved scope before release freeze.
- Execute real auth/authorization and logging E2E gates on an authorized isolated environment; offline pure tests do not establish live security approval.
- Complete resource limits, DB pool budget, SLO/alert thresholds and authorized production-like capacity measurement before VPS sizing commitments.
- Register `tests/validation/capacity/capacity-readiness.test.ts` in `scripts/test/fast-suite.ts` (M0 shared integration).
