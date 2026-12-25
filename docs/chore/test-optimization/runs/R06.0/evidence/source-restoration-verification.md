# R06.0 — Source Restoration and Safety Verification

**Starting HEAD:** `f06a70d6d220c29274835b5b707d595db4fe930b2c14122cb8e426187a1a3c9d`  
**Branch:** `test-optimize` (existing worktree only; no fetch/pull/reset/stash/branch switch)  
**Tracked tree before profiling:** clean. Existing owner untracked archives preserved untouched.

## Pre-edit fingerprint

Before any temporary instrumentation, original copies were saved under `.tmp/r06/originals/` and every tracked file's SHA-256 was recorded in `.tmp/r06/evidence/source-hashes-before.txt` (3,243 tracked files). Key hashes:

| File | SHA-256 (before and after restore) |
|---|---|
| `scripts/test/run-suite.ts` | `4a5ce3933111fd61909ed19a7c51fcc5b5eaeca9f82664885bc0d914d0faba95` |
| `scripts/database/migrate.ts` | `ad173b045a4af5d461fb57e5e27169e36679a407220d32986261d8d16cc5a2c7` |
| `tests/database/helpers.ts` | `186642d1ed1c7ebeb69365d8728ec1a39e9d6a523f5d9ccca985e61bf4d7832a` |
| `tests/setup/test-smtp.ts` | `6bad5fbe3777b3dff0948c9a6f37acc1fdd5bbfe375036caa11fa33268ba1c18` |
| `tests/health/readiness.test.ts` | `28d6e720d48b4a27102cb6ad09cb632e6e8252e5bdcc85cb0877be90c4fdd8f0` |
| `tests/auth/invitations-routes.test.ts` | `0fb42b53d0e252a46570cf518de4eddb014ec50c553f8b2129bcb8f80eedaa04` |
| `tests/banners/banners-service.test.ts` | `21a8e9d5fc1a540c8ac287cef42a9dea265a7b3c537bff216e6892d54fc34b45` |
| `tests/banners/banner-image-service.test.ts` | `1c12b72aa040af2f0521c669e06131d0cba2839a0fa28696b3c0ddec1727f7dc` |
| `tests/database/accounts-uniqueness.test.ts` | `aa2341a811587fee16f70643689964e2747200c47953f21738d25f98da807f5a` |
| `package.json` | `e2400ac1630d2af6746ae2e57b9a795ab9a46ecb7c2243f47565be47b134e930` |
| `bun.lock` | `2640af9116199d29e823642530d97f2899ba0df4605b79004735a63fbdc942ae` |

`bunfig.toml`, `tests/setup/test-smtp-server.ts`, and `tests/setup/test-smtp-ownership.ts` were not modified.

## Restoration

- Saved sanitized temporary diff exported before restoration: `evidence/instrumentation-not-applied.diff` (854 lines; NOT APPLIED in final tree).
- Restored only the nine explicitly instrumented files from their saved originals (scoped copy, no blanket `git checkout`/`git restore`/`git reset`).
- Post-restore SHA-256 for all 3,243 tracked files equals the pre-edit hash list (`diff` produced zero differences).
- `git diff` and `git diff --stat` are empty for tracked files.
- `package.json` and `bun.lock` hashes are byte-identical to the pre-edit values.
- Search for `R06_PROFILE`, `r06Span`, `r06Event`, `.tmp/r06` across `scripts/`, `tests/`, `src/`, `e2e/` returned no matches.
- No permanent executable or test source change remains.
- The full 3,243-entry before/after SHA-256 lists were generated locally and compared (zero differences); only key hashes and this equality result are archived in the review package.

## Database, SMTP and process cleanup

- Authorized target verified read-only: loopback `127.0.0.1:5434`, maintenance/database server PostgreSQL `18.3`, role `iserve` with `CREATEDB`/superuser capability; development database `iserve` was never targeted for writes.
- Runner isolation guard used a test-named template URL (`iserve_r06_test`, distinct from `iserve`) and created one fresh ephemeral `iserve_qa_unit_<stamp>_test` database per invocation (5 databases total):
  - R06-INV-01: `iserve_qa_unit_mxxo4lhxo1x6_test`
  - R06-INV-02: `iserve_qa_unit_mxxo528ta066_test`
  - R06-INV-03: `iserve_qa_unit_mxxo58edimu2_test`
  - R06-INV-04: `iserve_qa_unit_mxxo5m4ns7sv_test`
  - R06-INV-05: `iserve_qa_unit_mxxo5rskgf2x_test`
- Pre-run read-only check recorded the same pre-existing databases (`iserve`, `iserve_b10_b11_e2e_test`, `iserve_b12_e2e_test`, `iserve_e2e_test`) and no owned ephemeral QA database or owned SMTP listener.
- Post-run `pg_database` query: only pre-existing `iserve`, `iserve_b10_b11_e2e_test`, `iserve_b12_e2e_test`, `iserve_e2e_test`; zero `iserve_qa_%` or `iserve_r06%` leftovers.
- Five wrapper-owned loopback SMTP ports (`49478`, `49545`, `49562`, `49617`, `49630`): all had zero listeners after completion (`lsof -nP -iTCP:<port> -sTCP:LISTEN` empty).
- No leftover `bun test`, `run-suite.ts`, application server or Playwright process found by process check.
- No temporary database, database credential, raw SQL, authentication data, email content or secret was committed or included in reports/archive.
