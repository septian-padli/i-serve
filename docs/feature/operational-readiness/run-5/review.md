# Run 5 Independent Review and Post-Fix Re-review

Independent reviewers H6-I1 (conversation/media/browser), H6-I2 (auth/storage/recovery/operations/privacy) and H6-I3 (UX/a11y/regression/evidence/Run 4 compatibility) reviewed frozen candidate `18a64ae` read-only. Their full reports were kept outside Git (`/tmp/run5-review-i1.md`, `i2.md`, `i3.md`) and re-reviews after fix commit `73aff06` were kept at `/tmp/run5-rereview-i1.md`, `i2.md`, `i3.md`; this document records sanitized dispositions.

## Initial review findings and dispositions

| ID | Severity | Domain | Finding summary | Disposition |
| --- | --- | --- | --- | --- |
| I1-01 | HIGH | browser correctness | Device matrix WebKit/Firefox rows used ambient browser fixture; engines not pinned | FIXED_AND_VERIFIED: explicit `ENGINE_BROWSERS` launchers; assert `browserType().name() === target.engine`; re-run 6/6 across Chromium/Firefox/WebKit |
| I1-02 | HIGH | test honesty | Byte-range assertion was tautological | FIXED_AND_VERIFIED: explicit Range fetch asserts 206, 100 bytes, accept-ranges and content-range; route records request |
| I1-03 | MEDIUM | conversation | Idle timer cleared active playback generation; later frame of same non-interrupted gen dropped | FIXED_AND_VERIFIED: `startedGenerations` + idle re-arm; unit test covers late frame re-arm and post-stop drop |
| I1-04 | MEDIUM | conversation | Mic recovery only scheduled one attempt despite doc claim of two | FIXED_AND_VERIFIED: second attempt re-scheduled up to cap 2 (150/300ms); success/exhaustion tests |
| I1-05 | MEDIUM | conversation/privacy | Pending `getUserMedia` resolve after stop could leave capture running | FIXED_AND_VERIFIED: `micStartToken` cancellation stops resolved tracks; test asserts stopped tracks/no context |
| I1-06 | MEDIUM | test quality | Reconnect test created a new client instead of reconnecting same instance | FIXED_AND_VERIFIED: same-client reconnect test covers generation/stream reset |
| I1-07 | LOW | test quality | Terminal test did not assert mic tracks stopped/context closed | FIXED_AND_VERIFIED: assertions added |
| I1-08 | LOW | evidence | Reconnect/mic retry claims overstated | FIXED_AND_VERIFIED: doc corrected to actual baseline/implemented behavior |
| I1-09 | LOW | evidence | Audio reference count stale; iPad selector typo | FIXED_AND_VERIFIED: count regenerated (84), typo fixed; final inventory matches |
| I1-10 | LOW | conversation | `MICROPHONE_UNAVAILABLE` did not clear mic-active UI; dead epoch getter | FIXED_AND_VERIFIED: live view clears mic state; unused getter removed and tests adjusted |
| I2-01 | HIGH | operations/test | Health test depended on bespoke drill DB name/port and would fail standard runner | FIXED_AND_VERIFIED: test now uses isolated runner DB and `current_database`/queue schema checks; no drill import |
| I2-02 | MEDIUM | privacy/test | Auth test re-installed stderr sink in afterAll instead of restoring original | FIXED_AND_VERIFIED: original stderr/stdout/console writers restored |
| I2-03 | MEDIUM | test honesty | Auth log-hygiene assertion was near-vacuous across cleared logs | FIXED_AND_VERIFIED: logs accumulated across suite; stdout/console/stderr captured; asserts non-empty and no passwords/token URLs |
| I2-04 | MEDIUM | auth test | Resend cooldown test allowed two mails and could not fail if cooldown broken | FIXED_AND_VERIFIED: asserts first resend adds exactly one mail, second adds none |
| I2-05 | LOW | recovery test | Cleanup test re-asserted pure string predicate instead of filesystem effect | FIXED_AND_VERIFIED: asserts directory removed; sibling path recreated/removed |
| I2-06 | LOW | recovery ops | Drill port/container hardcoded to one slot | FIXED_AND_VERIFIED: CLI derives port from source URL or `DRILL_ALLOWED_PORT`, container override `DRILL_PG_CONTAINER`; target DB remains explicit exact name (fails closed) |
| I2-07 | LOW | evidence | Auth matrix overstated unexecuted existing-suite coverage | FIXED_AND_VERIFIED: authentication.md rewritten with allowed statuses and explicit verified-vs-existing-suite separation |
| I2-08 | LOW | storage/recovery | Caller-supplied target DB name interpolated into SQL without identifier validation | FIXED_AND_VERIFIED: plain SQL identifier validation before existence/create/drop |
| I2-09 | LOW | recovery robustness | Child stdin EPIPE could be unhandled on early pg_restore exit | FIXED_AND_VERIFIED: stdin error handler; close event decides result |
| I2-10 | LOW | privacy | Short secrets skipped by diagnostic redaction | FIXED_AND_VERIFIED: every non-empty secret redacted longest-first; test covers 3-char secret |
| I3-01 | HIGH | regression integrity | 8 new tests unclassified in scheduler manifest; inventory test failed | FIXED_AND_VERIFIED: 7 new test files + moved device matrix classified; manifest 248, scheduler test 9/9 pass |
| I3-02 | HIGH | typecheck | Auth test used invalid intent `'signin'` | FIXED_AND_VERIFIED: uses contract enum `'sign_in'`; typecheck clean |
| I3-03 | MEDIUM | lint | `let now` prefer-const error | FIXED_AND_VERIFIED: `const now`; lint 0 errors |
| I3-04 | MEDIUM | UX locale | Dialog/Sheet/ErrorState localized fallback not adopted broadly | PARTIALLY_VERIFIED_OFFLINE: locale props and owned call-site adoption added; 51 ErrorState call sites still mostly default `en` (documented, not claimed complete) |
| I3-05 | MEDIUM | accessibility | C09 status note mounted conditionally, may not announce | FIXED_AND_VERIFIED: always-mounted `role="status" aria-live="polite"` component toggles text; rendered tests |
| I3-06 | MEDIUM | evidence/decision | C09 change lacked decision record | FIXED_AND_VERIFIED: ADR-108 records presentation-only decision and open product/academic wording review; status aligned |
| I3-07 | MEDIUM | test quality | UX/C09 assertions source-text tautologies | FIXED_AND_VERIFIED: rendered-markup tests for ErrorState/Dialog/Sheet/Button/C09 states + localization difference checks; live-header static check explicitly supplemental |
| I3-08 | MEDIUM | evidence completeness | offline-isolation untracked; missing referenced docs/config; browser state unrecorded | FIXED_AND_VERIFIED: all evidence docs committed, standalone config committed, browser versions recorded; broken links resolved by final package |
| N3-01 | MEDIUM | evidence | ADR-108 referenced report/run-4-compatibility not yet present | FIXED: both files created in final evidence package |
| N3-02 | LOW | evidence | UX doc overstated ErrorState adoption | FIXED: P22-A14 downgraded to PARTIALLY_VERIFIED_OFFLINE with specific in-tree call sites |
| N3-03 | LOW | i18n | Unused `loadingContent` dictionary key | FIXED: removed from both locales and interface |
| N3-04 | LOW | evidence | Checklist pointed to old `docs/feature/run-5-h1/` path | FIXED: points to `docs/feature/operational-readiness/run-5/` |

## Re-review results

Re-review was performed by independent H6 agents after fix commit `73aff06` (subsequent residual fixes by M0 were verified by targeted commands in G06/G09/G10/G12/G14/G17 and are reflected in the dispositions above).

- **H6-I1 re-review** (`/tmp/run5-rereview-i1.md`): I1-01..I1-09 FIXED_AND_VERIFIED; I1-10 residual low (dead getter) later fixed in `5209845`; no new material defects; minor doc traceability items corrected. Commands executed by reviewer: 17 client/helper tests pass, device matrix 6 pass, audio inventory exit 0, audio tests 8 pass, typecheck pass, prettier pass.
- **H6-I2 re-review** (`/tmp/run5-rereview-i2.md`): I2-01..I2-10 FIXED_AND_VERIFIED (two static-only for DB code, one executed drill test 7 pass; scheduler 9 pass); new low N1 (capture stdout in auth log hygiene) and N2 (drill CLI malformed URL sanitized report) were fixed in `5209845`. Residual nits: drill target DB name fixed (fails closed), port equality proves source/target agreement when derived; documented.
- **H6-I3 re-review** (`/tmp/run5-rereview-i3.md`): I3-01/I3-02/I3-03/I3-05/I3-06/I3-07 FIXED_AND_VERIFIED; I3-04/I3-08 partially remediated; N3-01..N3-04 fixed in final package. Reviewer noted Run 4 overlap on `docs/DECISIONS.md`, `scripts/test/auto-suite.ts`, `tests/test-env/scheduler-inventory.test.ts` and `src/features/student/student-copy.ts` (see `run-4-compatibility.md`).

## Final residual limitations (not defects claimed fixed)

- I3-04 localization adoption remains partial for many ErrorState call sites outside the changed live view/settings/shell; marked PARTIALLY_VERIFIED_OFFLINE.
- H6-I1/I2 DB-backed targeted suites were not run inside the read-only reviewer shells; M0 executed them in G09/G10/G13/G15.
- Physical devices, real providers, real email/OAuth and production monitoring/backup targets remain external pending validation.
