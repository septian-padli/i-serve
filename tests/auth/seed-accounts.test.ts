import { afterAll, beforeAll, expect, test } from 'bun:test';
import { hashPassword } from 'better-auth/crypto';
import { eq } from 'drizzle-orm';
import {
  assertStagingAccountTarget,
  seedLocalAccounts,
} from '../../scripts/database/seed-accounts';
import { runMigrations } from '../../scripts/database/migrate';
import { bootstrapFirstLecturer } from '../../src/features/identity/lecturer-bootstrap';
import { closeAuth, getAuth, getAuthDb } from '../../src/infrastructure/auth';
import {
  accounts,
  authSessions,
  userProfiles,
  users,
} from '../../src/infrastructure/database/schema';
import { createSql, databaseUrl } from '../database/helpers';

const originalDatabaseUrl = process.env.DATABASE_URL;
const sql = createSql();
const testUrl = databaseUrl();

async function resetAccountsDatabase() {
  await closeAuth();
  await sql`DROP SCHEMA IF EXISTS app CASCADE`;
  await sql`DROP SCHEMA IF EXISTS drizzle CASCADE`;
  await sql`DROP SCHEMA IF EXISTS pgboss CASCADE`;
  await runMigrations(testUrl);
}

beforeAll(async () => {
  await resetAccountsDatabase();
  process.env.DATABASE_URL = testUrl;
});

afterAll(async () => {
  if (originalDatabaseUrl === undefined) delete process.env.DATABASE_URL;
  else process.env.DATABASE_URL = originalDatabaseUrl;
  await closeAuth();
  await sql.close();
});

test('local seed creates usable role accounts and preserves existing credentials and status on rerun', async () => {
  expect(await seedLocalAccounts()).toEqual([
    { email: 'dosen@example.com', status: 'created' },
    { email: 'mahasiswa@example.com', status: 'created' },
  ]);
  const db = getAuthDb();
  expect(await db.select().from(authSessions)).toEqual([]);
  for (const [email, role] of [
    ['dosen@example.com', 'lecturer'],
    ['mahasiswa@example.com', 'student'],
  ]) {
    const login = await getAuth().api.signInEmail({
      body: { email, password: 'password123' },
    });
    const [account] = await db
      .select({ emailVerified: users.emailVerified })
      .from(users)
      .where(eq(users.email, email));
    expect(account.emailVerified).toBe(true);
    const [profile] = await db
      .select()
      .from(userProfiles)
      .where(eq(userProfiles.authUserId, login.user.id));
    expect(profile.role).toBe(role);
    expect(profile.status).toBe('active');
  }
  const [student] = await db
    .select()
    .from(users)
    .where(eq(users.email, 'mahasiswa@example.com'));
  await db
    .update(accounts)
    .set({ password: await hashPassword('Changed-local-password-123') })
    .where(eq(accounts.userId, student.id));
  await db
    .update(userProfiles)
    .set({ status: 'inactive' })
    .where(eq(userProfiles.authUserId, student.id));
  expect(await seedLocalAccounts()).toEqual([
    { email: 'dosen@example.com', status: 'exists' },
    { email: 'mahasiswa@example.com', status: 'exists' },
  ]);
  const login = await getAuth().api.signInEmail({
    body: {
      email: 'mahasiswa@example.com',
      password: 'Changed-local-password-123',
    },
  });
  expect(login.user.id).toBe(student.id);
  const [profile] = await db
    .select()
    .from(userProfiles)
    .where(eq(userProfiles.authUserId, student.id));
  expect(profile.status).toBe('inactive');
  await expect(
    getAuth().api.signInEmail({
      body: { email: 'mahasiswa@example.com', password: 'password123' },
    }),
  ).rejects.toThrow();
});

test('existing Student at the Lecturer email is never promoted by the seed', async () => {
  await resetAccountsDatabase();
  const signup = await getAuth().api.signUpEmail({
    body: {
      email: 'dosen@example.com',
      name: 'Existing Student',
      password: 'Existing-password-123',
    },
  });
  await seedLocalAccounts();
  const [profile] = await getAuthDb()
    .select()
    .from(userProfiles)
    .where(eq(userProfiles.authUserId, signup.user.id));
  expect(profile.role).toBe('student');
});

test('another Lecturer prevents default Lecturer provisioning', async () => {
  await resetAccountsDatabase();
  await bootstrapFirstLecturer({
    email: 'existing@example.com',
    name: 'Existing Lecturer',
    password: 'Existing-password-123',
  });
  await expect(seedLocalAccounts()).rejects.toMatchObject({
    code: 'LECTURER_EXISTS',
  });
  const result = await sql`SELECT email FROM app.users ORDER BY email`;
  expect(result.map((row: { email: string }) => row.email)).toEqual([
    'existing@example.com',
  ]);
});

test('default accounts reject remote databases and production before connecting', async () => {
  await closeAuth();
  const url = process.env.DATABASE_URL;
  const environment: Record<string, string | undefined> = process.env;
  const nodeEnv = process.env.NODE_ENV;
  try {
    process.env.DATABASE_URL =
      'postgresql://unused:unused@remote.example.com/iserve';
    await expect(seedLocalAccounts()).rejects.toThrow(
      'Default accounts require a local, non-production database',
    );
    process.env.DATABASE_URL = url;
    environment.NODE_ENV = 'production';
    await expect(seedLocalAccounts()).rejects.toThrow(
      'Default accounts require a local, non-production database',
    );
  } finally {
    process.env.DATABASE_URL = url;
    if (nodeEnv === undefined) delete environment.NODE_ENV;
    else environment.NODE_ENV = nodeEnv;
  }
});

test('staging accounts refuse non-production mode and any non-staging target', () => {
  const stagingUrl = 'postgresql://unused:unused@db:5432/iserve_staging';
  expect(() => assertStagingAccountTarget(stagingUrl, 'development')).toThrow(
    'Staging accounts refused: Staging operations require NODE_ENV=production',
  );
  expect(() => assertStagingAccountTarget(undefined, 'production')).toThrow(
    'DATABASE_URL is required',
  );
  expect(() =>
    assertStagingAccountTarget(stagingUrl, 'production'),
  ).not.toThrow();
  for (const url of [
    'postgresql://unused:unused@db:5432/iserve',
    'postgresql://unused:unused@other:5432/iserve_staging',
    'postgresql://unused:unused@db:5433/iserve_staging',
  ]) {
    expect(() => assertStagingAccountTarget(url, 'production')).toThrow(
      'Staging accounts refused: Staging operations refuse target',
    );
  }
});
