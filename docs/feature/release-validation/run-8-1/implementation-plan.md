# Run 8.1 — Staging engineering, clean initialization, offline rehearsal and release preparation

> Status: INTERNAL. Owner-authorized Run 8.1 engineering and offline preparation only. No staging deployment, remote mutation, database reset, seed, push to staging or live application-provider call was authorized or performed.

## 1. Baseline

- Starting local/remote `dev`: `1432e37b84eaf5a3d4b77f33b83bde30620bcbb273b256d9878346dacbdd1dd3`.
- Observed remote `staging`: `0acd8991082fc74cd92292ab615e59917ed85b6076e8a5316674a0220616dd1f` (unchanged in this run).
- Starting local tree: clean; primary branch `dev`; single primary worktree.
- Run 8.0 audit preparation artifacts under `.tmp/staging-preparation/` were treated as proposals/evidence, not trusted patches.

## 2. Scope and shared contracts

Owner direction preserved: staging remains publicly accessible with Student self-registration; real providers are the intended staging configuration; QA accounts are `dosen@example.com` (Lecturer) and `mahasiswa@example.com` (Student) provisioned with runtime-injected passwords (the owner-selected rehearsal password is never added to tracked source or templates); no fabricated practice/assessment/analytics history; no real provider, SSH, VPS mutation, staging reset or deployment in this run.

Shared implementation contracts frozen before parallel work:

| Area | Contract |
| --- | --- |
| Environment | Existing `ISERVE_DEPLOYMENT_PROFILE`; new `ISERVE_AI_ACCESS_POLICY=open\|internal_qa_only`, validated `ISERVE_INTERNAL_QA_PROFILE_SLUGS` (`usr-...` opaque profile slugs), `ISERVE_LOCAL_REHEARSAL_ACK=1` only for loopback local rehearsal. |
| Deployment | `deploy.sh` preflight runs before `.env` mutation; staging requires `--require-profile client`; production requires `--production --require-profile client`; `.env` updated atomically after migrations and health verification; previous stack restored on pre-mutation failure, DB migration rollback remains manual. |
| Initialization | `scripts/database/staging-init.ts` (`--plan` / `--execute --confirm-fingerprint`, optional `--local-rehearsal`): live marker validation, injected QA passwords, shared `seedStagingQaContent` + `seedLegalDocuments`, content preview/conflict blocking, idempotent rerun, zero fabricated history, weak-password warning. |
| Reset | `scripts/database/staging-reset.ts` separate from init/deploy: exact target, live markers, explicit authorization, verified backup key/token, fingerprint confirmation, optional explicit storage purge; local rehearsal seam does not relax staging/production guards. |
| Backup/recovery | DB backup requires dedicated off-host `BACKUP_S3_*` distinct from asset storage; restore drill uses unique disposable DB; Garage asset backup/verify/restore uses a manifest with content type/metadata/SHA-256 and rejects missing/corrupt/orphan states. |
| AI access | Server-owned policy checked after profile resolution for session creation and paid generation endpoints; `client` deployments fail closed to `internal_qa_only` when unset. Public accounts cannot bypass policy via client flags, email patterns, model choice or lesson identity. |
| Statistics | Privacy/consent policy or rubric approval changes require operator recomputation via `scripts/database/recompute-statistics.ts` (`--session` or `--all-terminal`, `--dry-run`, `--staging`); clean init has zero terminal history. |
| Auth | Public Student self-registration and email verification remain enabled; Lecturer privilege cannot be self-selected; controlled QA accounts are created offline as active verified identities using runtime passwords. |

## 3. Workstreams and ownership

| Workstream | Suggested branch | Scope delivered |
| --- | --- | --- |
| WT-A Deployment and recovery | `run81/deployment` | `deploy.sh` staged `.env` update and health/rollback checks, `backup-db.sh` staging target separation/checksum output, `restore-drill.sh` unique disposable DB, `backup-assets.sh` + `backup-garage-assets.ts`, worker heartbeat/healthchecks, workflow target/ref validation, staging quality gate, action pins, staging template client profile. |
| WT-B Initialization and accounts | `run81/initialization` | `staging-init.ts`, `staging-reset.ts`, `staging-target.ts`, `ownership-marker.ts`, `qa-accounts.ts`, password injection replacing hardcoded local fixture/staging passwords, guarded remote reset wrapper, content preview/readiness integration, local rehearsal reset seam. |
| WT-C Learning content | `run81/learning-content` | Shared staging QA content initializer (`staging-content.ts`), Unit 2/Unit 5 complete content reuse, four published Meet the Guest conversations, draft Catch the Point/Language Boost, readiness matrix, missing-audio/open-approval reporting, no history fabrication, edit preservation. |
| WT-D Runtime and QA policy | `run81/runtime` | Server-side paid-AI access policy helpers and enforcement, deployment preflight credential/profile rules, QA provenance contract tests, statistics recomputation CLI, internal QA disclosure compatibility. |
| Integration | primary `dev` | Manifests, Make/package commands, env example, deploy profile enforcement test, docs, independent review correction, full regression, local rehearsal evidence. |

## 4. Verification plan

1. Static gates: formatting of changed files, lint, typecheck, contract verification.
2. Production build + artifact boundary verification.
3. Full `test:fast`, `test:unit`, `test:integration`, `test:e2e` on the integrated candidate using isolated test slots.
4. Targeted DB content initialization tests and deployment/backup tests.
5. Isolated local staging-shaped rehearsal: fresh initialization, idempotency, QA auth, Unit 2/Unit 5 discovery, Meet the Guest turn/barge-in/finish, worker assessment, result reopen, Lecturer view, authorization isolation, public registration + offline SMTP, paid-AI denial for public Student, historical 17→22 migration upgrade, DB backup/restore, guarded reset and re-init, client preflight validation and cleanup.
6. Independent read-only review of sanitized evidence and final artifacts; correct offline-fixable findings and recheck.
7. Record remaining external gates (real providers, off-host backup activation, physical devices, academic/privacy approvals, staging deploy) explicitly.

## 5. Non-goals

No staging merge/push, VPS SSH access, deployment workflow dispatch, remote database/storage mutation, real Gemini/Azure/SMTP/OAuth calls, participant data, academic/rubric approval, research export enablement, or global Docker/filesystem cleanup.
