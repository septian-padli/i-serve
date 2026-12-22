# R04.1 — Errata and Follow-up Corrections

**Status:** READY FOR REVIEW
**Scope:** COR-01 through COR-04 from the R04.1 brief.
**Rule applied:** R04 historical evidence is not modified. Corrections are recorded here, with exact references to the original and corrected artifacts.

## Summary

| Item | Artifact under review | Incorrect reference | Corrected reference | Disposition |
|---|---|---|---|---|
| COR-01 | `runs/R04/02-coverage-preservation.csv:9` and `:10` | Row 9 labels onboarding `481-506` as `T-311b1bbfdf`; row 10 labels onboarding `451-479` as `T-17b2747003` | Row 9 is `T-17b2747003`; row 10 is `T-f825c6faed` | Errata only; R04 evidence unchanged |
| COR-02 | `runs/R04/02-coverage-preservation.csv:13` | Retained health cases cite `T-00e3711f38; T-ec480731b2` | `T-c000c8ae49; T-912c05ed16; T-290c65aa12; T-4635cfd5c5` | Errata only; R04 evidence unchanged |
| COR-03 | `tests/auth/invitations-onboarding.test.ts` versus `tests/auth/invitations-routes.test.ts` | Mismatch test removed from onboarding | Route-level mismatch test retained at `invitations-routes.test.ts:1008-1027` | Security behavior equivalent; no source change |
| COR-04 | `tests/verification/docker-image-packaging.test.ts:56-64` | WAV-rejection test asserted only `checker` contains `/app/public` | Static assertion now covers the WAV guard, its diagnostic, and `missing=1` | Test strengthened; runtime proof deferred |

## COR-01 — Onboarding test ID mislabel

### Original incorrect references

- `docs/chore/test-optimization/runs/R04/02-coverage-preservation.csv:9` records `original_test_id = T-311b1bbfdf` for `tests/auth/invitations-onboarding.test.ts:481-506`, behavior "Signed-in email mismatch guard on accept".
- `docs/chore/test-optimization/runs/R04/02-coverage-preservation.csv:10` records `original_test_id = T-17b2747003` for `tests/auth/invitations-onboarding.test.ts:451-479`, behavior "Inactive account signs in then accept guard rejects".

### Corrected canonical IDs

- `T-17b2747003` is the canonical ID for `tests/auth/invitations-onboarding.test.ts:481-505`: "rejects a signed-in account that does not match the invitation email".
- `T-f825c6faed` is the canonical ID for `tests/auth/invitations-onboarding.test.ts:451-479`: "rejects a disabled invitee in the guard before acceptance".
- `T-311b1bbfdf` remains the canonical ID only for `tests/auth/invitations-onboarding.test.ts:275-349`: "creates an account from a previewed continuation and establishes a session" (R04 row 8 correctly maps this test to `275-350`).

### Historical evidence

- `docs/chore/test-optimization/audit-a01-a02/02-test-inventory.csv:615`: `T-311b1bbfdf`, `invitations-onboarding.test.ts`, lines `275-349`, "new Lecturer onboarding", "creates an account from a previewed continuation and establishes a session".
- `docs/chore/test-optimization/audit-a01-a02/02-test-inventory.csv:618`: `T-f825c6faed`, same file, lines `451-479`, "rejects a disabled invitee in the guard before acceptance".
- `docs/chore/test-optimization/audit-a01-a02/02-test-inventory.csv:619`: `T-17b2747003`, same file, lines `481-505`, "rejects a signed-in account that does not match the invitation email".
- `docs/chore/test-optimization/runs/R01/09-review-coverage.csv:615`, `:618`, `:619` repeat the same ID-to-line mapping (deep review; `T-311b1bbfdf` and `T-17b2747003` are CAND-033; `T-f825c6faed` is KEEP).
- `docs/chore/test-optimization/runs/R01/02-candidate-matrix.csv:34` lists the CAND-033 affected IDs as `T-311b1bbfdf,T-f825c6faed,T-17b2747003` for source references `275-350,451-506`.
- `docs/chore/test-optimization/runs/R01/03-coverage-equivalence.csv:18` (EQ-017) pairs only `T-311b1bbfdf` (`275-350`) with the routes registration test (`708-824`).
- Original source at commit `c9b98bb` (parent of consolidation commit `7a86642`): `tests/auth/invitations-onboarding.test.ts:275-350` is the new-Lecturer registration test, `:451-479` is the disabled-invitee test, and `:481-505` is the email-mismatch test.

### Reason for the mislabel

R04 row 9 describes the mismatch test at `481-506` but copied the first ID of the CAND-033 ID list instead of the ID for that line range. R04 row 10 then reused `T-17b2747003` for the disabled-invitee test, whose line range is `451-479`. The two rows are therefore shifted: the mismatch test is attributed to the registration ID, and the disabled test is attributed to the mismatch ID.

### Surviving coverage

- Mismatch behavior: `tests/auth/invitations-routes.test.ts:1008-1027` ("returns 403 without consuming when the signed-in email differs") asserts `403`, `PERMISSION_DENIED`, and `acceptedAt === null`. R04 row 9 cites `997-1026`; `997-1006` are assertions of the preceding disabled-account test, so the precise surviving range is `1008-1027`.
- Registration behavior: `tests/auth/invitations-routes.test.ts:708-835` retains preview token non-leak (`:718`), same-key replay, different-key `IDEMPOTENCY_CONFLICT` (`:821-829`), consumption, and Lecturer sign-in (`:831-834`).
- Disabled-invitee behavior: `tests/auth/invitations-onboarding.test.ts:326-354` retains `403 ACCOUNT_INACTIVE` and non-consumption. R04 row 10 cites `326-353`; `:354` is the closing brace of the same test.

### Disposition

Errata accepted. No test was removed or changed for COR-01. Repositories should treat `T-311b1bbfdf` as the registration ID only, `T-17b2747003` as the mismatch ID, and `T-f825c6faed` as the disabled-invitee ID.

## COR-02 — Retained health test ID mapping

### Original incorrect reference

- `docs/chore/test-optimization/runs/R04/02-coverage-preservation.csv:13` records `original_test_id = T-00e3711f38; T-ec480731b2` for `tests/integration/health.test.ts:71-152`, behavior "Liveness and unique URL-absent/non-PostgreSQL cases".

### Corrected canonical IDs

- `T-c000c8ae49` — `tests/integration/health.test.ts:71-78`, liveness without database or auth configuration.
- `T-912c05ed16` — `tests/integration/health.test.ts:80-88`, correlation ID echo and generation.
- `T-290c65aa12` — `tests/integration/health.test.ts:131-139`, readiness 503 when `DATABASE_URL` is absent.
- `T-4635cfd5c5` — `tests/integration/health.test.ts:141-150`, readiness 503 for a non-PostgreSQL URL without echoing it.

The two IDs in the R04 row belong to the removed capabilities declarations: `T-00e3711f38` is `:163-172` ("rejects a wrong token without probing anything") and `T-ec480731b2` is `:174-201` ("reports the isolated database and honest config-only states").

### Historical evidence

- `docs/chore/test-optimization/audit-a01-a02/02-test-inventory.csv:1110`: `T-c000c8ae49`, lines `71-78`, liveness.
- `docs/chore/test-optimization/audit-a01-a02/02-test-inventory.csv:1111`: `T-912c05ed16`, lines `80-88`, correlation ID.
- `docs/chore/test-optimization/audit-a01-a02/02-test-inventory.csv:1112`: `T-8670572354`, lines `92-100`, ready against the isolated database.
- `docs/chore/test-optimization/audit-a01-a02/02-test-inventory.csv:1113`: `T-ae05a67c30`, lines `102-129`, RFC 9457 unavailability when the database is unreachable.
- `docs/chore/test-optimization/audit-a01-a02/02-test-inventory.csv:1114`: `T-290c65aa12`, lines `131-139`, `DATABASE_URL` absent.
- `docs/chore/test-optimization/audit-a01-a02/02-test-inventory.csv:1115`: `T-4635cfd5c5`, lines `141-150`, non-PostgreSQL URL without echo.
- `docs/chore/test-optimization/audit-a01-a02/02-test-inventory.csv:1116-1118`: `T-8491e9134d`, `T-00e3711f38`, `T-ec480731b2`, capabilities declarations.
- `docs/chore/test-optimization/runs/R01/09-review-coverage.csv:1110`, `:1111`, `:1114`, `:1115` mark the four retained cases `KEEP` with no candidate. `:1112`, `:1113`, `:1116-1118` attach them to CAND-034.
- `docs/chore/test-optimization/runs/R01/02-candidate-matrix.csv:35` lists CAND-034 affected IDs as `T-8670572354,T-ae05a67c30,T-8491e9134d,T-00e3711f38,T-ec480731b2`. The four retained IDs are deliberately absent because R01 recommended keeping them.
- `docs/chore/test-optimization/runs/R01/03-coverage-equivalence.csv:19-21` (EQ-018 through EQ-020) covers readiness and capabilities overlaps only.
- Original source at commit `c9b98bb`: `tests/integration/health.test.ts:71-150` contains the four retained cases; `:154-201` contains the capabilities cases removed by commit `7a86642`.

### Reason for the mislabel

R04 row 13 describes the retained unique cases but cites IDs from the CAND-034 merge set. `T-00e3711f38` and `T-ec480731b2` are the capabilities declarations accounted for in R04 row 12, not the liveness and URL cases in row 13. The likely cause is copying the last two IDs from the CAND-034 list rather than selecting the IDs for `71-152`. R01 never assigned the four retained cases to CAND-034, because its review verdict was `KEEP`.

### Surviving coverage

`tests/integration/health.test.ts:69-110` currently holds all four cases, shifted by two lines after the removed imports:

- `:69-76` liveness 200, `cache-control: no-store`, `{ status: 'ok' }`.
- `:78-86` correlation ID echo and generation for an over-long header.
- `:90-98` readiness 503 with `TECHNICAL_FAILURE` when `DATABASE_URL` is absent.
- `:100-109` readiness 503 for a non-PostgreSQL URL, asserting the response does not echo `mysql` or the password.

R04 row 13's surviving range `69-110` is correct. The capabilities cases it wrongly names survive separately at `tests/health/capabilities.test.ts:120-183`, as recorded in R04 row 12.

### Disposition

Errata accepted. No test was removed or changed for COR-02. Row 13 should be read as covering `T-c000c8ae49`, `T-912c05ed16`, `T-290c65aa12`, and `T-4635cfd5c5`. A non-blocking related observation: R04 row 12 and `R01/02-candidate-matrix.csv:35` give the capabilities source range as `154-190`/`71-190`, while the inventory gives the last capabilities test end line as `201`. The ID ownership is correct; only the end line is inconsistent.

## COR-03 — Session-mismatch coverage review

### Compared scenarios

- Original (`c9b98bb:tests/auth/invitations-onboarding.test.ts:481-505`): `signUpStudent(otherEmail)` creates and signs in another Student, an invitation is seeded for `email`, then `signInWithApi(otherEmail)` establishes a fresh session before `callAccept`.
- Current (`tests/auth/invitations-routes.test.ts:1008-1027`): an invitation is seeded for `different.invitee.${stamp}@example.test`, then `callAccept(studentRbacCookie, { token })` uses a Student session created in `beforeAll` by `signUpStudent` (`tests/auth/invitations-routes.test.ts:106-121`, `:361-363`).

### Comparison

- Identity: both use a real Student account whose email differs from the invitation email. `studentRbacEmail` is defined at `:67` and its profile role is asserted at `:363`.
- Session establishment: both use a genuine cookie from `signInWithApi`. The original re-signed in immediately before accept; the current fixture signs in during setup with the same helper.
- Email mismatch and acceptance: both call the real accept route with a valid token and a mismatched session.
- Assertions: both require `403`, `PERMISSION_DENIED`, and `acceptedAt === null`, so acceptance is rejected without consuming the invitation.

### Disposition

Security behavior is equivalent. No unique meaningful coverage was lost: mismatch identity, session authenticity, the 403 guard, the problem code, and non-consumption are all asserted. The only difference is when the session is created, which is not security-relevant and is covered by the shared sign-up/sign-in helper. `tests/auth/invitations-onboarding.test.ts` and `tests/auth/invitations-routes.test.ts` are therefore unchanged. Residual: the route test does not re-establish a session immediately before accept, so a regression that invalidated only freshly created sessions would be caught by other sign-in tests rather than this one.

## COR-04 — WAV rejection assertion

### Weakness found

`tests/verification/docker-image-packaging.test.ts:56-58` was titled "final-image checker must reject downloaded audio shipped in the release", but its only assertion was `expect(checker).toContain('/app/public')`. That string is satisfied by the required-path list at `scripts/verification/verify-docker-image.sh:18` and says nothing about WAV rejection. The actual guard is `scripts/verification/verify-docker-image.sh:55-58`:

- `:55` tests `/app/public/assets/audio/tts/questions` and pipes `find ... -type f -name "*.wav"` into `grep -q .`.
- `:56` prints "Final image exposes local fixture or downloaded question audio".
- `:57` sets `missing=1`, which `:69` returns as the process exit status.

The pre-existing test would pass even if the entire WAV guard were deleted, as long as `/app/public` stayed in the required-path list.

### Correction made

`tests/verification/docker-image-packaging.test.ts:56-64` now keeps the `/app/public` assertion and adds a static regex assertion over the exact guard. The regex requires, in order: the audio directory condition, the `find`/`grep` WAV predicate, the diagnostic printf, and then `missing=1` and the closing `fi` directly adjacent to that printf (`\s*missing=1\s*fi`). Anchoring the flag and `fi` to this branch's unique diagnostic prevents a later branch's `missing=1`/`fi` from satisfying the assertion after WAV-branch drift. This preserves the existing static-only test style and the packaging semantics; no Dockerfile, `.dockerignore`, checker script, or production code was changed.

### What this proves and what it does not

It proves the checker source still contains an ordered, fail-closed WAV branch with its diagnostic and nonzero flag. It does not prove that the shell executes the branch correctly, that `find`/`grep` detect WAVs at runtime, or that a built image rejects a WAV. Those require a Docker build and a running image with a synthetic WAV under `/app/public/assets/audio/tts/questions`, which was not run here. That runtime proof is deferred and remains a residual risk. The existing `:89-93` fail-closed assertions cover `test -r "$path"` and the final `exit "$missing"` separately.

## Actual source corrections in R04.1

| File | Change |
|---|---|
| `tests/verification/docker-image-packaging.test.ts:56-64` | Strengthened the WAV-rejection assertion from a single `/app/public` substring to an ordered static assertion over the guard, diagnostic, and `missing=1`. |
| `docs/chore/test-optimization/runs/R04.1/01-errata.md` | This errata record. |

No application, auth, invitation policy, rate-limit, Dockerfile, checker script, dependency, or R04 historical evidence file was changed. `tests/auth/invitations-onboarding.test.ts` and `tests/auth/invitations-routes.test.ts` are unchanged.

## Remaining risks

- COR-01 and COR-02: the R04 CSV still contains the wrong IDs by design; consumers must apply this errata. Any tooling that ingests the CSV directly will keep seeing `T-311b1bbfdf` on row 9, `T-17b2747003` on row 10, and `T-00e3711f38; T-ec480731b2` on row 13.
- COR-01: R04 row 9's surviving range `997-1026` and row 10's `326-353` are off by the preceding test's assertions and one closing brace respectively. The corrected ranges are `1008-1027` and `326-354`.
- COR-02: the capabilities end line is inconsistent between R01/R04 (`190`) and the inventory (`201`). ID ownership is unaffected.
- COR-03: no session re-establishment immediately before accept in the route test. The mismatch guard itself is covered.
- COR-04: the WAV guard is verified statically only. Runtime rejection needs Docker.

## Suggested validation targets

- `bun test tests/verification/docker-image-packaging.test.ts` for the strengthened static assertion and the existing packaging checks.
- The grouped DB-backed invitations run for `tests/auth/invitations-onboarding.test.ts` and `tests/auth/invitations-routes.test.ts` if the owner wants fresh runtime evidence for COR-03; no test changed there.
- A Docker image run with a synthetic WAV under `/app/public/assets/audio/tts/questions` to prove COR-04's runtime branch; deferred because it needs Docker and an image build.