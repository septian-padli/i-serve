# Post-Integration Runtime Remediation: Execution Evidence

**Baseline:** fix branch from `dev` c3e6008690106378e8cece2de33f942a9c4b392fe04e06fc470847351bc7e832. Staging before promotion 711e5247d75a73984020c11d6d031ad8d9c55312e3aec27fed29d37c3432b05f; main 301657510d358ccafc9ac1130c2a12d15a49f5ada984397ed4de304d88ee29f5.

## Findings and implementation

- F01 confirmed: final Docker runner omitted `scripts/storage`, while staging reset preflight checks `purge-staging-bucket.ts`. Copy only required storage maintenance directory; retain builder's test helpers, pinned Bun, production dependencies, non-root runtime, healthcheck and cache strategy.
- F07 confirmed: checkout-only Quality checks do not prove the runtime image. Add a final-image verifier and a separate disposable PR image build (uses GHA cache); release rechecks the digest already built and pushed before rollout. The extra PR build consumes CI time but avoids merging packaging defects; release adds inspection and pull, not another build. Verifier never runs reset, purge, migration, app startup or external requests.
- F02 confirmed: successful TTS usage rows are transactional; provider exceptions roll back without a durable failure row. ADR-088 keeps successful idempotency identity distinct from per-attempt evidence. After rollback and orphan compensation, dedicated writer resolves a committed synthetic config FK and records sanitized failed/uncertain usage. On telemetry outage, retain original failure and log safe code only. Local input validation and idempotent replay do not create provider attempt evidence; normalized provider/quota/config and post-synthesis errors do. No migration or API contract change.

**Runtime inventory:** `.next` build/server/static, public, src, drizzle, package metadata, production node_modules, database migrate/reset/seed/guard/fixtures, auth bootstrap/reconcile, realtime/worker starts, storage purge. Keep tests, docs, verification artifacts and local environment secrets out of runner.

**Agent routing:** Native task/scout `9router/ocg/hy4` overrides rejected at preflight; bounded direct OMP sessions in the same worktree resolved `9router/ocg/hy4` for Docker/CI and read-only TTS audit. Main `9router/cx/gpt-6-sol[1m]` owns Git and TTS production. A subsequent direct HY4 session owns the integration regression tests. No live AI requests permitted or used.

**Verification and review:** See PR and release workflow records for machine evidence after this record is committed. Positive and negative local Docker checks, database suites, quality gates and reviewer outcomes are reported in the final release report rather than fabricated here. The live B01 success verification was not repeated. No staging reset or production release is part of this task.

**Open gates before merge:** Finish deterministic offline regressions and isolated database checks, real final-image positive/negative inspection, quality gate, independent transaction review, fix PR and promotion PR checks, staging rollout and safe smoke. Staging is a synthetic demo, not real-provider or academic production readiness.
