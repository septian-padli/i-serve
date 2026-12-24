# RUN 4 Independent Review

Reviewer: fresh read-only OMP subagent on authorized route `9router/opg/subq-savant-1.4-free` (no edits). Review attempts were constrained by route latency; one targeted review completed. This is not a multi-reviewer panel and no implementer self-approval is claimed.

## Completed review

Scope: `src/features/privacy/research-consent.ts`, `src/infrastructure/database/schema/consent.ts`, `drizzle/0019_research_consents.sql` (security/correctness of fail-closed consent and append-only ledger).

| ID | Severity | Domain | Path | Problem | User impact | Recommended fix | Disposition |
| --- | --- | --- | --- | --- | --- | --- | --- |
| R4-LOW-01 | LOW | P10 privacy | `src/features/privacy/research-consent.ts:298` | `requireActiveResearchConsent` passes `subjectProfileId` to the DB query without UUID syntax validation; a malformed identifier would raise a PostgreSQL cast error rather than a clean fail-closed `DomainFailure`. (`recordResearchConsent` validates subject existence separately.) | No authorization bypass: malformed value fails closed as server error; HTTP callers currently pass `authResult.identity.profileId` from a persisted `user_profiles` UUID. | Normalize/validate UUID format before querying and return `PRIVACY_APPROVAL_REQUIRED`/`VALIDATION_FAILED`. | DEFERRED_WITH_JUSTIFICATION — unreachable through current authenticated route inputs (server identity UUID); changing post-build source would invalidate recorded full regression evidence on the tested build. Add validation when next touching consent module; regression test noted in `remaining-work.md`. |

## Review attempts / limitations

- Initial two broader review prompts (`git diff` across whole change) exceeded 200s/260s route timeout without output (recovered SIGTERM; no repository modification).
- Narrow export review prompt (`export/route.ts`, CSV export section) timed out at 120s under concurrent full-E2E load; no export review finding is claimed.
- No BLOCKER/HIGH/MEDIUM finding was returned by the completed review. The unreviewed export section relies on automated route tests (`export-security.test.ts`, 8 pass including 5000/5001, headers, header-only/one-row, formula neutralization, synthetic-only filtering) documented in `gates.csv`.
- Post-fix re-review: no code fix applied for R4-LOW-01; therefore no re-review required for that LOW disposition. A fresh release-gate review panel is still recommended before production use.

## Automated review surrogate evidence

- `bun run lint` (0 errors, 10 pre-existing warnings), `bun run typecheck`, `bun run format:check`, `bun run contracts:verify`.
- Full unit/integration suites and new DB/route tests pass; see `gates.csv`.
