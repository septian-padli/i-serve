# Open Practice Access — Post-Execution

Decision record: `ADR-118`. Completed on `dev` on 2026-12-25; not committed or deployed.

## Delivered

- Active Students can start any published, enabled activity, including content a Lecturer has just edited.
- Catch the Point sessions with a True/False question show a correct/incorrect result per question without a final score. Language Boost shows the plain average of item scores.
- The consent API, Settings section, QA allowlist and their environment variables are removed. The registration page links to the Privacy Policy in English and Indonesian.
- Contract change: two consent operations and two schemas removed; `HistoricalQuestion.comprehensionResult` added.
- Tests that only covered the removed gates were deleted; `tests/integration/ordinary-student-activities.test.ts` covers the new behavior.

## Verification

- Type check, ESLint (no errors), contract verification and the production build with artifact checks pass.
- Database, API, worker, realtime, auth and UI suites pass, run against a temporary PostgreSQL 18.3 container because slots `t1`/`t2` report a system identifier mismatch.
- Affected Playwright journeys pass with mock AI providers.
- One failure predates this work: `tests/test-env/scheduler-inventory.test.ts` reports a Garage marker contradiction for `tests/verification/deploy-scripts.test.ts`, and fails the same way on `f4cc146`.
- Not run: live Gemini or Azure calls, and staging.

## Remaining

- Decide the paid-AI budget limits before deployment; there is no per-Student cap.
- After deployment, recompute statistics once and update the saved Privacy Policy from the dashboard.
- The Terms text still says participant processing starts only after ethics and consent approvals; the researcher needs to confirm or change it.
- Language Boost feedback text comes from a fixed template (`gemini-vocab-feedback-mock-v1`), not from an AI model.
- Catch the Point final-score formula (`O-05`), export columns (`O-08`) and removal of the two unused tables remain open.
