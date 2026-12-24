# R06.1 — Change Inventory

**Starting revision:** `95bcf503f5afaf2ea457437bf370e9546c1b7f310bcf056f7c2fa9871f2ef7e5`  
**Implementation commit 1 (CAND-028):** `51b73de2c0bd736877b5617212f07c0df4862399bd3017a4d9ece399d294c75a` — `test: optimize banner database setup and scoped cleanup`  
**Implementation commit 2 (CAND-029):** `fa0f94e971c2da2abf8f02e75c5b98a08aee16a3bfe0e906c590a30d0390bc05` — `test: remove redundant routine migration replay`  
**Documentation commit:** added after reports; full SHA in bundle manifest.

## Changed files (implementation)

| File | Change | Commit |
|---|---|---|
| `tests/banners/support.ts` (new, 99 lines) | Owner-scoped cleanup of audit events/banners/unreferenced `banners/%` assets; post-delete storage verification; residual-row failure check; test-only mock storage key inspection/clear seam; env restoration helper | `51b73de2` |
| `tests/banners/banners-service.test.ts` | Move reset+migrate and lecturer profile creation to `beforeAll`; `beforeEach` uses scoped cleanup; `afterAll` cleans/restores env with nested finally; storage env restored on setup failure; all tests/assertions preserved | `51b73de2` |
| `tests/banners/banner-image-service.test.ts` | Same migrate-once/cleanup lifecycle; mock storage clear between tests and afterAll; env restoration nested-finally; added storage deletion/survival assertions and stale-etag no-new-key assertion; all 5 tests preserved | `51b73de2` |
| `tests/database/helpers.ts` | Removed second routine `runMigrations`; updated comment; first migration, drops, guard, error propagation unchanged | `fa0f94e9` |
| `tests/auth/auth.test.ts` | Removed duplicate second `runMigrations` line only | `fa0f94e9` |
| `tests/auth/account-security-email.test.ts` | Removed duplicate second `runMigrations` line only | `fa0f94e9` |
| `tests/auth/password-recovery-flow.test.ts` | Removed duplicate second `runMigrations` line only | `fa0f94e9` |
| `tests/auth/password-recovery-concurrency.test.ts` | Removed duplicate second `runMigrations` line only | `fa0f94e9` |
| `tests/auth/passwordless-recovery.test.ts` | Removed duplicate second `runMigrations` line only | `fa0f94e9` |

Totals: 9 files changed (1 new), +186/−21 lines. No changes to `src/`, `scripts/`, schema, migrations, runner, `package.json`, `bun.lock`, CI, or historical reports.

## Coverage and assertion preservation

- Banner runtime cases remain 11 (6 service + 5 image); every existing declaration name and assertion retained. Five new expectations added for storage deletion (`getStoredObject` null), shared-asset survival/deletion, and unchanged mock key set after stale-etag replacement; expect calls 53 → 58.
- Five changed auth files retain all tests/assertions; validation 58 pass / 0 fail. `tests/database/database.test.ts` idempotency replay assertion remains at lines 172-181; `tests/learning-content/historical-schema-upgrade.test.ts:292-293` and `tests/auth/invitations-delivery.test.ts:141,425,456` remain unchanged.
- No tests skipped, disabled, removed, or given inflated timeouts.

## Rollback guidance

- Revert `51b73de2` to restore per-test `resetAndMigrate` + lecturer creation in both banner suites and remove `tests/banners/support.ts` / added storage assertions; this returns banner tests to 11 resets and 22 migrations per grouped run.
- Revert `fa0f94e9` to restore the second `runMigrations` in `helpers.ts` and five auth setups; no schema, migration, data, dependency, or runner rollback is needed (test-only changes).
- Reversibility is high: each commit is independent and local; no production state migrated.
