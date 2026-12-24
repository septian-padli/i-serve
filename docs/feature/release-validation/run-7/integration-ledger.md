# RUN 7 Integration Ledger

> Offline integration record for `conversation-production`. Historical Run 1–Run 6A evidence remains unchanged; this document records Run 7 source pins, merges, conflict resolutions, child integrations and resource disposition.

## 1. Primary branch and source inventory

| Role | Ref | SHA | Unique incoming commits (vs original) | Merge commit | Conflict summary | Ancestry verification | Final status |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Original primary HEAD | `conversation-production` | `df2cfaf35cb5bd972bb11fbd69c8ee2e0ab63f09c5415650be212b5d7fa78bd4` | — | — | clean tree, single primary worktree | backup `refs/run7/backup/original-conversation-production` | preserved in history |
| Source 1 | `conversation-resilience` | `1c594ec28cccdff0b565da6347655c1e8223f7de468e72757c36c0178f62fcf4` | 16 | `d4a5ccaf445f158ad6143dac3981170c7cf473f6c3aec0126abd795e73814f11` | `docs/DECISIONS.md` both added ADR-108: kept Run 4 ADR-108, renumbered incoming Run 5 ADR to ADR-109 with integration note; combined scheduler manifest expectations | `git merge-base --is-ancestor` = YES | integrated |
| Source 2 | `offline-pre-validation` | `0a01a20ebb16255ada5fd0251023410298a930eef403d9271c5ce89f7d7d9ee7` | 27 | `ccc5604f2ada5071e755ba04c6b89cae1d5800e0f9c8cc2f66e725983ba0b87a` | clean merge; validation tooling/tests/docs retained | YES | integrated |
| Source 3 | `dev-padli` | `ec702acc8c0936d5072e74e6b365e33ccc1ae39a87da22c98e9402b65b42b34e` | 3 | `d51455558146186b2454859cb9c68e0a298536434b87e86833037d34bd717772` | clean merge; caching acceptance/closure retained | YES | integrated |
| Integrated baseline | `conversation-production` | `d51455558146186b2454859cb9c68e0a298536434b87e86833037d34bd717772` | — | — | baseline used for all Run 7 child worktrees | ancestor of final | coherent baseline |

All local SHAs matched the externally supplied reference SHAs for the three source branches and original primary HEAD. Backup refs were created before integration and retained:

- `refs/run7/backup/original-conversation-production`
- `refs/run7/backup/source-conversation-resilience`
- `refs/run7/backup/source-offline-pre-validation`
- `refs/run7/backup/source-dev-padli`
- `refs/run7/backup/source-validation-r6-uat`

## 2. Late Run 6A local commits

| Commit | Reachability / equivalence | Disposition |
| --- | --- | --- |
| `de04d25d761aac9c480b8be020599aa20ce53bf43141b1e6dbcab50b2169623b` | local `validation-r6-uat`; not ancestor of original primary/source; `git cherry` marked `+` (not patch-equivalent) | Safe unique pieces (named pilot/sign-off templates and parity tests) were restored by WT-4 (`5aaa252`, merged `2da5709`) with generator/tests; no blind cherry-pick. |
| `f269da432413d073437b6b293ed07b8cc9495bf5414d1881680ec398772f4a14` | local `validation-r6-uat`; not ancestor; `git cherry` `+` | Not merged. Adds `UAT-LC-07` / `P24-A21` and changes A14/A15 mapping, conflicting with canonical 17-scenario / 20-acceptance Run 6A package. Preserved on `validation-r6-uat` and backup ref for owner decision; no silent scope change. |

## 3. Child worktrees and integration order

All child worktrees were created from integrated baseline `d514555` (Orca-native linked worktrees; no competing implementations; single write owner per domain).

| Child | Worktree | Branch | Child commit(s) | Merge commit into primary | Owned scope | Final status |
| --- | --- | --- | --- | --- | --- | --- |
| WT-1 | `/Users/septianpadli/orca/workspaces/i-serve/Run7-Privacy` | `run7/privacy-consent` | `f3f35c3658783364ff18b8107f7254b6d06c0f3cd0b0dd18fb5d2aeb53ed7c53` | `0d0338b1698c02ad961330b0ebf9ee3c751875f584e93f72dab703793d593836` | R7-01 consent full-policy gate | merged, clean worktree retained |
| WT-3 | `/Users/septianpadli/orca/workspaces/i-serve/Run7-UX` | `run7/ux-locale` | `3fda39f32979960fc328be397d8a756bf1fcf09e208d638fa3dc00eca5d500b2` | `023e1ee79952e69df2ea99177c5d8c8b1f97c7a79054ec3490edd82fa62b84bb` | R7-05 ErrorState locale callsites | merged, clean worktree retained |
| WT-4 | `/Users/septianpadli/orca/workspaces/i-serve/Run7-Validation` | `run7/validation-uat` | `5aaa252929a3f1ce39333c725455743e709d3c049d8796c1d00aa807740b32e7` | `2da57092829149bc3053181f7b2bbb3983a0436a4efee82b7965f401a8c44b3e` | R7-02/R7-03/R7-06/R7-07 UAT templates, parity, ADR refs, README | merged, clean worktree retained |
| WT-2 | `/Users/septianpadli/orca/workspaces/i-serve/Run7-Speech` | `run7/conversation-speech` | `bb39515e8e984b08a24d9b29738f7cdba69c66c79fe1c9227ce4a8b92fef4a1d`, `dc123c02d1dea9cf7e39c8ea4d22785634f2d44866c68150f64b000bac23d068` | `0dd3d7a75c8cc675b592b596677dd009645da4f3f2a7477c6da894fe7030522b` | R7-04/R7-08/R7-09 speech abort, audio inventory, activity/vocab recovery | merged, clean worktree retained |

Additional primary-only commits:

| Commit | Purpose |
| --- | --- |
| `72240d71b92cf3acbedb08f4eb12a1f441d451aa41de74dffb68956483c0d575` | classify remaining known excluded tests; no fast-suite warning |
| `a645c503e8ccb80460404eded766c180692c4acbbd1eec037b0f26d779b040b4` | reconcile Run 7 scheduler inventory, worker fixtures, heartbeat warning logging |
| `fd98bb596df206bb00bb25bfeba619c9e8d2bfa596c9ed25e3715ef5d750e5bb` | final independent-review corrections and self-contained test fixes (validated code SHA; production code unchanged by subsequent test/docs commits) |
| `ea550616862b4980d959a0594e90488a8a9332196750a0997b6f3e4687ae2a47` | E2E harness-only follow-up: forward `TEMPORARY_EVIDENCE_DIR` to shared worker helper and classify run-4-1 browser acceptance as browser+realtime fixtures |

Final integration chain: `df2cfaf → d4a5cca → ccc5604 → d514555 → 0d0338b → 023e1ee → 72240d7 → 2da5709 → 0dd3d7a → a645c50 → fd98bb5 → ea5506` (followed by a separate Run 7 documentation commit; documentation SHA is not embedded to avoid self-reference).

## 4. Conflict and semantic-resolution record

| Area | Resolution |
| --- | --- |
| ADR numbering | Preserved existing Run 4 ADR-108; renumbered incoming Run 5 record to ADR-109 and updated Run 5 references; added integration note in `docs/DECISIONS.md`. |
| Scheduler manifest | Combined incoming conversation/realtime/FH closure tests with Run 6A validation tests and Run 7 tests; final manifest 279 entries, 233 CSV rows, 123 fast files; no silent exclusion. |
| Fast-suite classification | Added validation temp-file markers and moved infra-free `tests/privacy/research-consent-subject.test.ts` into fast allowlist; 42 non-DB non-fast routed tests remain explicit. |
| Worker recovery fixtures | Wrapped activity/vocab subtype inserts in transactions (deferred subtype guard); isolated new recovery tests to avoid statistics cross-contamination; preserved all assertions. |
| UAT package | Restored named DEV/INC/SO templates and blank sign-off/result fields via generator; canonical 17 scenarios / 9 prerequisites / 20 acceptance IDs / 24 roadmap rows preserved; no approval claim. |
| Speech/worker abort | Caller signal composed with timeout for speech; pg-boss `job.signal` forwarded to conversation, activity and vocab; abort checks prevent late provider/usage/assessment writes and release claims safely. |
| Caching acceptance | dev-padli runtime and accepted caching evidence retained; no caching contract changed by Run 7. |

## 5. Agent and resource record

| Role | Count / identity | Requested route | Observed route / verification | Outcome |
| --- | --- | --- | --- | --- |
| Main orchestrator | primary worktree owner | `9router/fr/deepseek/deepseek-v4.1-flash` | Runtime reported `9router/opg/deepseek-v4.1-flash`; requested main route mismatch; runtime model identity beyond report **UNVERIFIED** | Completed orchestration; no global config changed |
| Audit workers A–D | 4 read-only sessions (A `251625f9-f227-4ddb-aa8f-7814cc05e024`, B `1916b2c7-2e4a-4e74-bd78-eb86341b2ff0`, C `1493cf16-7af3-4af9-85d3-3f1f8a2f8690`, D `32584dd4-da12-4106-95e9-07d2a805a546`) | `9router/opg/hy4-flash` | Report/launch record; process identity not re-queried | Produced audit reports A–D |
| Child worktree leads | WT-1/WT-2/WT-3/WT-4 | `9router/opg/deepseek-v4.1-flash` | Process args verified for active leads where observed; WT-2 session launch recorded; runtime identity beyond process args **UNVERIFIED** | All four child branches merged |
| Independent reviewers | R1 `34056f29-a50a-47e1-8345-eb4131f727de`, R2 `cc39a009-9736-4a47-95cb-85aba876a99e`, R3 `2fa6b8b2-b41f-45ae-b6d4-ad1df4baa274` | `9router/opg/hy4-flash` | Process args observed: `omp acp --model 9router/opg/hy4-flash` | Reports + rechecks recorded in `review-and-regression.md` |

Delegation limitations: nested child-lead delegation was not assumed required; the main orchestrator dispatched designated workers directly with strict ownership. No paid application-provider calls, remote push, deployment, branch deletion or destructive cleanup occurred.

Resources:

- Disposable test databases were created and dropped by `run-suite.ts`; test slots `t1`/`t2` returned to `ready`, `lease: none`.
- No global Docker cleanup, process termination of unknown ownership, `git reset --hard`, `git clean -fdx`, or forced `git branch -D` was used.
- Source branches, `validation-r6-uat` reference, backup refs and clean integrated child worktrees were intentionally retained for audit/recovery. Source branches were not deleted.
