# RUN 4 — P10 Privacy, P11 CSV Export Safety, P16 Student Results, P17 Lecturer Monitoring

Status: **RUN 4 PARTIALLY VERIFIED OFFLINE**. Core P10 consent/privacy enforcement, P11 synthetic export hardening, P16 student result state projection and P17 lecturer monitoring reconciliation are verified offline against disposable PostgreSQL/isolated route tests. Dedicated browser journeys and cross-domain matrix items listed in [remaining-work.md](remaining-work.md) remain open. No real provider, real participant data, real export or academic/privacy approval was activated.

- Base parent HEAD: `423cbc48931e1beb1d9b0e83d1fcf172bc3ce2cdea415e86dd94539a5f2e22ea` (`conversation-production`, clean at preflight).
- Execution mode: single OMP primary harness on `conversation-production`; disposable QA PostgreSQL `postgres:18.3-trixie` on loopback `127.0.0.1:5610`; no child worktree branches were created because the repository had no historical Run 3.1 worktrees/child branches to recover and implementation was completed in the primary worktree under owner-authorized local commit scope.
- Authorized route used for implementation harness: `9router/opg/deepseek-v4.1-flash` (session-provided). Independent review subagent route: `9router/opg/subq-savant-1.4-free` (see [review.md](review.md)); outcome recorded there.

## Evidence map

| Document | Content |
| --- | --- |
| [report.md](report.md) | Changes, verification commands/results, gates, limitations and handover |
| [acceptance.md](acceptance.md) | P10/P11/P16/P17 acceptance matrices with per-criterion status |
| [gates.csv](gates.csv) | Machine-readable gate results G00–G27 |
| [review.md](review.md) | Independent review and disposition |
| [data-inventory.md](data-inventory.md) | P10 data categories, storage, access and lifecycle |
| [csv-data-dictionary.md](csv-data-dictionary.md) | P11 allowed export columns and remaining column decisions |
| [migration-rollback.md](migration-rollback.md) | Migration 0019, compatibility, verification and rollback |
| [offline-isolation.md](offline-isolation.md) | Offline provider boundary and evidence |
| [academic-and-privacy-decisions.md](academic-and-privacy-decisions.md) | Remaining researcher/owner decisions |
| [remaining-work.md](remaining-work.md) | Engineering gaps and decision blockers |

## Authoritative documents updated

- [DATABASE.md](../../../DATABASE.md) §15 research consent ledger.
- [DECISIONS.md](../../../DECISIONS.md) ADR-108.
- Existing O-07/O-08 and academic decisions preserved as OPEN/BLOCKED; no approval invented.
