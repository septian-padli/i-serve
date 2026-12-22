# R06.0 Runner/SMTP Validation Review

Model: `9router/opg/subq-savant-1.4-free`

Scope: static validation of `01-report.md`, `04-database-lifecycle.md`, `evidence/smtp-verification.md` and `evidence/source-restoration-verification.md` against `.tmp/r06/events/*` metadata and source. No tests, DB, lint, typecheck, build or new workload run.

**Verdict: CORRECTIONS_REQUIRED** (documentation accuracy only; the measured runner/SMTP conclusions PASS).

## Validated PASS

- **Owner PID/port table matches events exactly.** INV-01 `49260/49478` child `49261`; INV-02 `49623/49545` child `49624`; INV-03 `49769/49562` child `49770`; INV-04 `50115/49617` child `50116`; INV-05 `50165/49630` child `50270`.
- **7 preload decisions across 5 invocations:** 7/7 `reuse-parent`, 7/7 `owner_pid == parent_pid`, 7/7 `ancestor_count == 8`, all endpoints equal the wrapper port, 0 `smtp_local_started` (the local branch is instrumented, so absence is meaningful), 5 unique child PIDs.
- **Cleanup evidence:** 5/5 `smtp_close` success (0.200-0.678 ms) and ordering `child_exited > db_drop > admin_close > smtp_close > wrapper_total` in every invocation; 5/5 `db_drop` success; all `wrapper_total` exit codes 0.
- **Runner/preflight attribution:** all `db_role_check`, `db_create`, `smtp_startup`, `preflight`, `db_drop` and `admin_close` spans have the runner PID and `caller_file=scripts/test/run-suite.ts`; durations match `01-report.md` §5 and `04-database-lifecycle.md` §2 (preflight 10.035-12.896 ms; create 28.946-85.691 ms; drop 13.008-46.115 ms).
- **Restoration:** no `R06_PROFILE`/`r06Span`/`r06Event` markers remain in tracked source; the 854-line diff has 9 file headers and is labelled NOT APPLIED. SHA-256 equality was not recomputed under this no-command review.

## Corrections

1. **MEDIUM - `04-database-lifecycle.md:11,103`:** guard reference `scripts/database/guard.ts:182-224` points past EOF (file ends at line 179). Correct to `scripts/database/guard.ts:142-179` for `assertIsolatedTestDatabase`.
2. **LOW - `04-database-lifecycle.md:12-13`:** `run-suite.ts:139-140` is `created/exitCode`, not the maintenance URL; use `:136-137`. `:146` is `interrupted = true`, not the admin client; use `:138` for `new SQL(maintenanceUrl, { max: 1 })`.
3. **LOW - `04-database-lifecycle.md:19`:** `run-suite.ts:197-215` starts in the `catch` block. The `finally` opens at 200; cite `:201-215` for the DROP block (or `:200-221` for the whole cleanup).
4. **LOW - `04-database-lifecycle.md:18,103`:** `test-smtp-ownership.ts:152-186` and `:69-186` overshoot the function end; `resolveSmtpPreload` ends at line 185.
5. **MEDIUM - `evidence/smtp-verification.md:19` (also `04-database-lifecycle.md:96`):** "confirms the R03 ancestor/PID ownership branch works" overstates the evidence. All 7 preloads had `owner_pid == parent_pid`, so only the immediate-parent equality path (`test-smtp-ownership.ts:160-162`) was exercised; the ancestor-list membership path was not. Reword to "parent-PID reuse path confirmed; ancestor-list path not exercised in these runs."
6. **LOW - `04-database-lifecycle.md:96,99`; `evidence/smtp-verification.md:9-13,20`:** `ancestor_count=8` is `MAX_ANCESTOR_DEPTH` saturation (`test-smtp-ownership.ts:34,135-141`), i.e. 8 `ps` parent lookups per preload (56 across 7 preloads), not "8 ancestors discovered." If the owner ever lies deeper than the cap, `resolveSmtpPreload` returns `start-local` (`:163-164`) and a duplicate stub becomes possible. Current runs are unaffected because the owner is the immediate parent; state the cap/fallback explicitly.
7. **NIT - `01-report.md:85`:** the "First `runMigrations` call" `n=24` includes INV-02's direct migration (455.426 ms), which is tagged only `migration_run`. From `migration_first` events alone, `n=23`, median 390.864 ms. Document the derivation or add the missing tag. The reported 391.748 ms is reproducible when the INV-02 sample is included.

## Note (no correction)

Post-run "no listener/no process" claims in `evidence/smtp-verification.md:21` rest on the `lsof`/process checks recorded in `evidence/source-restoration-verification.md:47-48`, not on event metadata. They do not contradict the events, but they are point-in-time runtime evidence and cannot be independently re-verified statically.
