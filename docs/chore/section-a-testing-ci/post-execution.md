# Section A Testing in CI — Post Execution

## Delivered

- `.github/workflows/quality.yml`: added the suites that previously ran only on
  developer machines. The first five are `bun test src`,
  `bun test tests/conversation`, `bun test tests/infrastructure`,
  `bun test tests/realtime`, and `bun test tests/storage`. A13 completion then
  added `tests/activity`, `tests/learning-content`, `tests/results`,
  `tests/vocab-focus`, `tests/worker`, `tests/health`, and `tests/garage`, plus a
  job-level unreachable synthetic SMTP relay for HTTP sign-up suites. Existing
  steps (format, lint, typecheck, contracts, database, banners, auth,
  integration, build, Playwright) are unchanged.
- The uncommitted Section A work was carried from `dev` onto
  `feature/a-section-a-testing-ci` and submitted as a pull request to `dev`.
- `docs/chore/section-a-testing-ci/implementation-plan.md` and this record.

## Key decisions

- `dev` stays the integration branch; `quality.yml` stays pull-request-gated.
  No `push` trigger was added, so the same commit is not checked twice.
- The suites already present in CI were not duplicated. Only locally-only
  suites were added.
- SMTP values are CI-only and point at an unreachable port. They let feature
  suites exercise the real sign-up contract without delivering mail; suites
  that need an absent-mailer state still delete or override the variables.
- No local build or full-suite run was attempted: the recorded local stall was
  in Next's duplicate build-time type-check, not in types or lint.

## Verification evidence

- `git config user.name` = `Sultan`, `git config user.email` =
  `work.sultanurulloh08@gmail.com`; matches the `sltnnt08` condition.
- `git check-ignore -v docs/gemini/section-a-execution-plan.md` confirms the
  working notes are ignored; `.env*` is ignored.
- `git status --short --untracked-files=all` before staging showed only the
  Section A source/docs/test changes plus the workflow and chore records.
- `bun run typecheck` and `bun run lint` were reported green in the
  `section-a-execution-plan.md` execution log; not re-run locally in this chore.
- First Quality run (`49526357220`) failed at Format check on
  `tests/storage/purge-staging-guard.test.ts` only. Reformatted that file with
  `prettier --write --end-of-line auto`; no source behavior changed.
- Second Quality run (`49526736468`) passed format, lint, typecheck, contract
  verification and all pre-existing suites, then failed at Conversation tests:
  `sessions-api.test.ts` returned 503 on sign-up because CI has no SMTP and the
  capability guard refuses sign-up before the mailer is invoked. Installed the
  same offline fake mailer used by `tests/auth/auth.test.ts` in `beforeAll` and
  restored it in `afterAll`. No production code changed.
- Third Quality run (`49527661082`) then reached 403 "Invalid origin:
  http://localhost:3000" in the same suite: the workflow's global
  `BETTER_AUTH_URL` is `http://127.0.0.1:3100`, while these API suites post to
  `http://localhost:3000`. Applied the same `BETTER_AUTH_URL` override already
  used by the Authentication tests step to the Conversation and Realtime steps.
- Fourth Quality run (`49528421950`) passed Conversation tests, then failed in
  Infrastructure tests: `queue-boss.test.ts` asks `qaDatabaseUrl()` for a
  `TEST_DATABASE_URL` whose name contains `qa`. Applied the same
  `TEST_DATABASE_URL: ${{ env.QA_DATABASE_URL }}` override used by the QA
  integration step.
- Fifth Quality run (`49528936458`) passed every new suite and the production
  build, then failed before Playwright tests started: the E2E web server uses
  `NODE_ENV=production`, so A01 refused its default mock AI capabilities.
  Added the explicit `AI_ALLOW_SYNTHETIC_IN_PRODUCTION=true` opt-in to the E2E
  server environment only; synthetic fixtures remain the only E2E input.
- Sixth Quality run (`49529806371`) ran 108 E2E tests; 107 passed and one failed
  on a stale copy assertion. Section A renamed the user-facing Vocab Focus copy
  to Language Boost, but `student-journeys.spec.ts` still expected the old
  policy message. Updated the E2E assertion (and its test title) to the new copy.
- Seventh Quality run (`49531379369`) passed every step, including the full
  Playwright suite (108 passed). This is the first green authoritative run for
  PR #56.
- A13 extension: added the remaining test directories to the same quality gate
  and a CI-only synthetic SMTP relay.
- Eighth Quality run (`49533090298`) passed the new activity, learning-content,
  results, vocab-focus and worker suites, then failed in Health tests: the S3
  probe test set only `ASSET_STORAGE_DRIVER` and `S3_ENDPOINT`, so CI's absent
  bucket/credentials made the environment invalid and the capability reported
  `not_configured` instead of `unavailable`. Local runs inherited complete S3
  variables, masking the gap. The test now sets all S3 fields to synthetic
  values and includes them in its environment save/restore list. SMTP was not
  the cause; the job-level relay remains.
- Ninth Quality run (`49533840459`) passed every step, including the new health
  and garage suites, the production build and the full Playwright suite. This is
  the authoritative green run for the completed CI extension.

## Remaining gates

- Review and merge into `dev` remain with the team; no local typecheck/build was
  attempted for this CI-only follow-up.
- Review and merge into `dev` remain with the team.
- A13 final closure still waits for the implementation deliverables listed in
  issue #37; this change only completes its incremental CI invocation scope.
