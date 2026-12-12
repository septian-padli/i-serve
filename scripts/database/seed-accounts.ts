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

export async function seedLocalAccounts() {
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

  const db = getAuthDb();
  const results: { email: string; status: 'created' | 'exists' }[] = [];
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

if (import.meta.main) {
  try {
    if (Bun.argv.slice(2).length !== 1 || Bun.argv[2] !== '--dev') {
      throw new Error('Usage: bun run db:seed:accounts --dev');
    }
    console.log(JSON.stringify(await seedLocalAccounts()));
  } catch (error) {
    console.error(
      error instanceof Error ? error.message : 'Account seed failed',
    );
    process.exitCode = 1;
  } finally {
    await closeAuth();
  }
}
