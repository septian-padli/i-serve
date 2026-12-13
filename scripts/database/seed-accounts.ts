import { eq } from 'drizzle-orm';
import { bootstrapFirstLecturer } from '../../src/features/identity/lecturer-bootstrap';
import { closeAuth, getAuth, getAuthDb } from '../../src/infrastructure/auth';
import { users } from '../../src/infrastructure/database/schema';
import { isLoopbackTarget, parseDatabaseTarget } from './guard';

const LOCAL_ACCOUNTS = [
  { email: 'dosen@example.com', name: 'Dewi Lestari', role: 'lecturer' },
  {
    email: 'mahasiswa@example.com',
    name: 'Alya Putri',
    role: 'student',
  },
] as const;
const LOCAL_PASSWORD = 'password123';

/** Staging is a public synthetic demo, so it reuses these exact accounts. */
const STAGING_TARGET = {
  host: 'db',
  port: '5432',
  database: 'iserve_staging',
} as const;

export interface SeededAccount {
  email: string;
  status: 'created' | 'exists';
}

async function seedAccounts(): Promise<SeededAccount[]> {
  const db = getAuthDb();
  const results: SeededAccount[] = [];
  for (const account of LOCAL_ACCOUNTS) {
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

    const input = { ...account, password: LOCAL_PASSWORD };
    if (account.role === 'lecturer') {
      await bootstrapFirstLecturer(input);
    } else {
      const { user } = await getAuth().api.signUpEmail({ body: input });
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
  const databaseUrl = process.env.DATABASE_URL;
  if (
    process.env.NODE_ENV === 'production' ||
    !databaseUrl ||
    !isLoopbackTarget(parseDatabaseTarget(databaseUrl, 'DATABASE_URL'))
  ) {
    throw new Error(
      'Default accounts require a local, non-production database',
    );
  }
  return seedAccounts();
}

/**
 * Rejects any account seed that is not aimed at the staging Compose database.
 * `nodeEnv` is injectable so tests can assert the policy without mutating the
 * process environment. The shared `password123` credentials can never reach
 * production or another host.
 */
export function assertStagingAccountTarget(
  databaseUrl: string | undefined,
  nodeEnv: string | undefined = process.env.NODE_ENV,
): void {
  if (nodeEnv !== 'production') {
    throw new Error('Staging accounts require NODE_ENV=production');
  }
  if (!databaseUrl) {
    throw new Error('DATABASE_URL is required');
  }
  const target = parseDatabaseTarget(databaseUrl, 'DATABASE_URL');
  if (
    target.host !== STAGING_TARGET.host ||
    target.port !== STAGING_TARGET.port ||
    target.database !== STAGING_TARGET.database
  ) {
    throw new Error(
      `Staging accounts refuse target ${target.host}:${target.port}/${target.database}`,
    );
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
