# Evidence Reuse Matrix (CP2)
Candidate: HEAD 25a04e08... tree 6e0c2032...; Baseline B bb7e2dfb...; prior measured C cae39adf...; prior F 13d7f482...
| Gate / item | Required coverage | Existing evidence | Tested SHA/tree | Applicability to HEAD | Reuse decision | Missing action |
|---|---|---|---|---|---|---|
| Candidate freeze / provenance | HEAD/tree identity, ancestry, clean tree | Campaign manifest; S1/S3 | HEAD clean | Current | VALID | none |
| PA-01 candidate freeze | exact HEAD/tree and cleanup | this campaign | HEAD | Current | IN_PROGRESS | final checkpoint |
| PA-02 protocol/environment freeze | R04 harness, toolchain, lockfile | scripts/benchmark/r04; environment.json; S1/S2 | HEAD/B lockfile identical | Current | VALID | record final env |
| PA-03 criteria/evidence rules | fh06.1-v1 + supplementary + D01/D02 | acceptance-contract.ts; benchmark-inputs | HEAD harness | Current | VALID | new HEAD manifest |
| G01 typecheck | full TS | Campaign G01 log | HEAD | Current | REUSE_VALID (fresh run) | none |
| G02 lint | full lint | Campaign G02 log (0 errors, 2 pre-existing warnings) | HEAD | Current | REUSE_VALID | none |
| G03 format | full format check | Campaign G03 log | HEAD | Current | REUSE_VALID | none |
| G04/G05 contracts | verify + 478 contract tests | Campaign G04/G05 logs | HEAD | Current | REUSE_VALID | none |
| G06 fast suite | allowlist 103 files | Campaign G06 log 1340 pass | HEAD | Current | REUSE_VALID | none |
| G06b benchmark lane | evaluator/cohort/supplementary tests | Campaign G06b log 132 pass | HEAD | Current | REUSE_VALID | none |
| G07 full unit | tests+src, DB-free runner | Campaign G07 log 2175 pass/4 skip/0 fail | HEAD | Current | REUSE_VALID | none |
| G08/G09 integration | t1/t2 isolated DB | Campaign G08/G09 57 pass/2 skip/0 fail | HEAD | Current | REUSE_VALID | none |
| G10 scheduler | 4 scheduler files | Campaign G10 63 pass | HEAD | Current | REUSE_VALID | none |
| G11/G12 build+artifacts | production build + 8 guards | Campaign G11/G12 key 0e9493d5276c | HEAD | Current | REUSE_VALID | none |
| G13 E2E cross-browser | serialized cross-browser | Campaign G13 158 pass/0 fail/0 skip 8.4m | HEAD | Current | REUSE_VALID | none |
| G17/G18 evidence gate | B vs HEAD unit parity | Campaign unit-evidence PASS newFailures=0 | B vs HEAD | Current | REUSE_VALID | none |
| Security / cache isolation | auth, cache-sync, access, session, realtime | Included in G07/G08/G13; S4 report | HEAD | Current | REUSE_VALID (suite coverage) | targeted 3-file R05-adjacent |
| R05 targeted deterministic | HEAD-bound query/row/checksum verification | Run2 R05 on C; C->HEAD query paths unchanged, conversation writes added | C only | Partial | REUSE_PARTIAL | targeted HEAD R05 scale-6 run |
| FH-18 formal R04 performance | B vs HEAD paired R04 n=30 | In progress | HEAD | Current | PENDING execution | formal run |
| Counterbalanced confirmation | ABBA/BAAB warm catalog + practice | In progress | HEAD | Current | PENDING execution | supplementary run |
| Historical F1 | preserve B vs C run2 INVESTIGATE | post-merge-closure docs/evidence | C | Historical preserved | NOT_REWRITTEN | new evidence + interpretation |
| FH-19 acceptance evaluation | strict evaluator on new aggregate | after benchmark | HEAD | Current | PENDING | new manifest + evaluate |
| FH-20 closure preparation | reconciliation + recommendation | after evaluation | HEAD | Current | PENDING | docs |
| Independent S5/S6 review | fresh contexts | after evidence | HEAD | Current | PENDING | launch reviewers |
