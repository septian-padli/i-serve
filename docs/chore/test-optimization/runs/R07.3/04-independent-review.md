# R07.3 — Independent Review

Three independent reviewer sessions (`task`, OPG DeepSeek) reviewed source, diffs, runtime evidence and reports read-only; reviewers did not run runtime commands or edit files. Implementation authors did not review their own domains.

## Agent G — infrastructure, ownership, recovery safety
- Initial verdict: **CORRECTIONS_REQUIRED** with 8 findings:
  1. HIGH — managed E2E ephemeral reservation released unconditionally in `finally`, even when cleanup retained record/lease.
  2. HIGH — stale recovery dropped DB outside the per-slot lifecycle lock.
  3. MEDIUM — orphan ephemeral reservations were not reclaimable on recovery.
  4. MEDIUM — non-E2E recovery skipped environment-generation and invocation-marker proof.
  5. MEDIUM — PostgreSQL endpoint checks lacked slot-range/dev-denylist/exact role-database policy; `doctor` probed after unsafe ports.
  6. MEDIUM — loopback binding verification gaps on Garage adoption, `status`, and running Garage while disabled.
  7. LOW/MEDIUM — `runSuite` ignored `options.cwd` when resolving worktree identity.
  8. LOW — managed Playwright env guard did not enforce slot range/development denylist.
- Correction wave: Agent B/C fixed all 8 (reservation retained unless cleanup fully verified; recovery+lease+revalidation under per-slot lifecycle lock; deterministic reservation id from runToken in initial record, validated same-slot release on recovery; generation+marker proof for all non-setup/setup-with-database records; PostgreSQL endpoint policy + doctor skip; bindings verified on reuse/status/doctor including disabled-Garage-running; cwd propagation; slot-range/dev-denylist env guard + managed multi-worker rejection). V1 initially exposed 6 test/impl mismatches, fixed and reran green.
- Re-review verdict: **APPROVE_WITH_CONDITIONS** — all 8 prior findings resolved; remaining LOW conditions A/B/C: deterministic reservation id/persist-before-allocation/release-before-record-clear/require id with managedPorts; generation proof for setup records with databaseName; keep `findManagedE2ePorts` test-only. All were implemented by B/C and covered by tests/static checks.
- No blocking defect remained; no new cross-slot hazards found.

## Agent H — dashboard investigation, fixture optimization, R07.3B
- Area 1 dashboard filter: **APPROVE** — classification **PRODUCT_DEFECT** supported by `src/components/patterns/data-table/use-data-table-url-state.ts:93-101,148-159,228-242` and `src/features/lecturer/result-monitoring.tsx:920-940`; test-only waits/weakened assertions rejected; keep failure visible.
- Area 2 fixture optimization plan: **APPROVE_WITH_CONDITIONS** — required production-parity env scoping/restore, `handleAuthRequest` wrapper, SMTP dummy parity, cookie-prefix assertion for all accounts, clean `closeAuth`/cache reset, no limiter relaxation, Student existence precheck/verification, HTTP retained for identity/session/realtime/browser, retry header `x-retry-after` reading, dead helper removal. Implementation reviewed: all conditions pass; remaining minor finding (existing but unverified fixture Student was not repaired) fixed by unconditionally marking verified before sign-in. Evidence gap noted: pre-existing/unverified fixture account runtime path not exercised because managed E2E creates fresh disposable DBs; documented as static/lower-confidence.
- Area 3 R07.3B: **APPROVE_WITH_CONDITIONS** — deferral justified; mutable `.next/cache/images` default-enabled, canonical exclusive guard, start-production/manifest cwd assumptions, audio harness canonical chunk reads; no partial concurrent behavior enabled. Wording corrected: image cache writes default-enabled; fetch-cache path exists and can write under cached use (not demonstrated in current E2E).

## Agent I — final integrated review
- Initial verdict: **APPROVE_WITH_CONDITIONS** — no code, test or runtime blocker; confirmed t1/t2 isolation/contract, deterministic reservation crash-window closure, per-slot lifecycle lock recovery, PostgreSQL/runner/recovery guards, managed env/worker guards, PRODUCT_DEFECT classification, fixture auth semantics and no limiter relaxation, R07.3B deferral, no `src/` production changes, status accuracy.
- Conditions (documentation only): (1) correct cleanup-order/retention wording in `01-report.md`; (2) distinguish removed temporary profiling hooks from retained always-on managed setup diagnostic summary logs in `02-validation.md`. Both corrected before final handoff.
- Final verdict: **APPROVE** — both documentation conditions verified fixed; no remaining conditions, code/test/runtime findings. Residual orphan-run-record risk remains non-blocking and documented.
- Non-blocking residual risk recorded: lifecycle mutations refuse stale leases with records, but an orphan run record with no lease (only possible via manual lease-file removal) is surfaced by doctor/status and recovered by runner, not refused by up/down/reset; optional future hardening to refuse mutations whenever an inspected run record exists.

## Disposition
All material findings were resolved before corresponding destructive/concurrent validation and before final handoff. Residual limitations and open product defect are documented in `01-report.md`/`05-next-run.md`. Independent reviewers did not run runtime validation; orchestrator evidence is in `02-validation.md`/`03-performance.csv`. Owner acceptance not claimed; `owner_decision` remains PENDING.
