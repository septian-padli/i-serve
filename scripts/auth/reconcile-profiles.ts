import { closeAuth, getAuthDb } from '../../src/infrastructure/auth';
import { reconcileMissingStudentProfiles } from '../../src/features/identity/profile';

/**
 * Fail-closed recovery for auth users whose Student profile provisioning
 * failed. Only missing profiles are created; roles and statuses are untouched.
 */
async function main(): Promise<void> {
  try {
    const repaired = await reconcileMissingStudentProfiles(getAuthDb());
    console.log(JSON.stringify({ repaired }));
  } finally {
    await closeAuth();
  }
}

main().catch(() => {
  console.error(JSON.stringify({ repaired: 0, code: 'FAILED' }));
  process.exitCode = 1;
});
