# Residuals and Deferred Scope

1. **F1 acceptance on C** — controlled B→C benchmark not executed; historical attempt-2
   `INVESTIGATE` remains unresolved for acceptance purposes. Protocol registered in
   `04-f1-benchmark-protocol.md`.
2. **F4 R05 replacement** — harness parameterized; no new R05 measurement on C; historical R05 stays
   `UNVERIFIED` under D02.
3. **F3 late-mount revalidation** — deterministic `isValidationSettled` unit coverage added;
   browser-level warm mutation/revalidation and validate-before-fetch E2E remain the integration
   evidence. No DOM test dependency introduced.
4. **F8 audio flake** — readiness synchronization added; historical flake root cause not proven.
   During this run the webkit-desktop engine check timed out once (60s) with no call log, then passed
   on the immediate targeted rerun (21.8s including all specs). Serialized E2E remains mandatory; no
   timeout/retry/assertion weakening was applied.
5. **TEST-01 / TEST-02** — parallel E2E and >4-worker scalability remain deferred by owner decision.
6. **Baseline B typecheck** — pre-existing type-only defect in B benchmark tests remains; no
   workaround committed to candidate code.
7. **No production-readiness claim** — targeted validation on C is not full mandatory gate or
   production validation.
8. **Existing worktrees/branches** — `test-optimize`, `caching-refinement-temp`, other worktrees and
   historical evidence were left untouched for separate cleanup.
9. **Mixed-version session marker window** — `parseSessionEndedSignal` requires version 1 with a
   valid `eventId`; an old unversioned `{type, at}` tab during a rolling deploy is ignored, and
   server revalidation still governs access. No deployment occurs from this branch before review.
