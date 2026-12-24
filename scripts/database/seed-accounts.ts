import { eq } from 'drizzle-orm';
import { bootstrapFirstLecturer } from '../../src/features/identity/lecturer-bootstrap';
import { closeAuth, getAuth, getAuthDb } from '../../src/infrastructure/auth';
import { createDatabaseClient } from '../../src/infrastructure/database/client';
import { users } from '../../src/infrastructure/database/schema';
import { assertStagingTarget } from './guard';
import { STAGING_QA_ACCOUNTS, resolveStagingQaPasswords } from './qa-accounts';
import { seedFullLocalAccounts } from './seed-local-accounts';
import { assertFullLocalSeedEnvironment } from './seed-full-guard';
import { assertLocalComposeTargets } from './local-compose-guard';

export interface SeededAccount {
  email: string;
  status: 'created' | 'exists';
}

/**
 * Legacy staging account seed. Passwords are never embedded in source; the
 * caller must inject `STAGING_QA_LECTURER_PASSWORD` and
 * `STAGING_QA_STUDENT_PASSWORD` at runtime (8-128 nonblank characters).
 */
async function seedAccounts(): Promise<SeededAccount[]> {
  const passwords = resolveStagingQaPasswords(process.env);
  const db = getAuthDb();
  const results: SeededAccount[] = [];
  for (const account of STAGING_QA_ACCOUNTS) {
    const [existing] = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.email, account.email))
      .limit(1);
    if (existing) {
      await db
        .update(users)
        .set({
          name: account.name,
          emailVerified: true,
          updatedAt: new Date(),
        })
        .where(eq(users.id, existing.id));
      results.push({ email: account.email, status: 'exists' });
      continue;
    }

    const input = {
      email: account.email,
      name: account.name,
      role: account.role,
      password: passwords[account.key],
    };
    if (account.role === 'lecturer') {
      await bootstrapFirstLecturer(input);
    } else {
      const { user } = await getAuth().api.signUpEmail({
        body: {
          email: input.email,
          name: input.name,
          password: input.password,
        },
      });
      await db
        .update(users)
        .set({ emailVerified: true, updatedAt: new Date() })
        .where(eq(users.id, user.id));
    }
    results.push({ email: account.email, status: 'created' });
  }
  return results;
}

export async function seedLocalAccounts(): Promise<SeededAccount[]> {
  assertFullLocalSeedEnvironment(process.env, { requireStorage: false });
  assertLocalComposeTargets({ requireStorage: false });
  const client = createDatabaseClient(process.env.DATABASE_URL!);
  try {
    const report = await seedFullLocalAccounts(client.db);
    if (report.conflicts.length) {
      throw new Error(
        `Existing fixture identities conflict and were preserved: ${report.conflicts.join(', ')}`,
      );
    }
    return report.results;
  } finally {
    await client.close();
  }
}

/**
 * Rejects any account seed that is not aimed at the staging Compose database.
 * `nodeEnv` is injectable so tests can assert the policy without mutating the
 * process environment. Runtime-injected staging QA credentials can never reach
 * production or another host through this guard.
 */
export function assertStagingAccountTarget(
  databaseUrl: string | undefined,
  nodeEnv: string | undefined = process.env.NODE_ENV,
): void {
  try {
    assertStagingTarget(databaseUrl, nodeEnv);
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new Error(`Staging accounts refused: ${reason}`);
  }
}
/** Seeds the synthetic accounts into the verified staging demo database. */
export async function seedStagingAccounts(): Promise<SeededAccount[]> {
  assertStagingAccountTarget(process.env.DATABASE_URL);
  return seedAccounts();
}

if (import.meta.main) {
  try {
    const mode = Bun.argv[2];
    if (Bun.argv.length !== 3 || (mode !== '--dev' && mode !== '--staging')) {
      throw new Error('Usage: bun run db:seed:accounts --dev | --staging');
    }
    console.log(
      JSON.stringify(
        mode === '--staging'
          ? await seedStagingAccounts()
          : await seedLocalAccounts(),
      ),
    );
  } catch (error) {
    console.error(
      error instanceof Error ? error.message : 'Account seed failed',
    );
    process.exitCode = 1;
  } finally {
    await closeAuth();
  }
}
