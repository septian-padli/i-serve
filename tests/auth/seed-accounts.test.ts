import { afterAll, beforeAll, expect, test } from 'bun:test';
import { hashPassword } from 'better-auth/crypto';
import { eq } from 'drizzle-orm';
import { assertStagingAccountTarget } from '../../scripts/database/seed-accounts';
import { seedFullLocalAccounts } from '../../scripts/database/seed-local-accounts';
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
const originalSeedPassword = process.env.LOCAL_SEED_ACCOUNT_PASSWORD;
const FIXTURE_PASSWORD = 'Fixture-Local-Rehearsal-42';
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
  process.env.LOCAL_SEED_ACCOUNT_PASSWORD = FIXTURE_PASSWORD;
});

afterAll(async () => {
  if (originalDatabaseUrl === undefined) delete process.env.DATABASE_URL;
  else process.env.DATABASE_URL = originalDatabaseUrl;
  if (originalSeedPassword === undefined)
    delete process.env.LOCAL_SEED_ACCOUNT_PASSWORD;
  else process.env.LOCAL_SEED_ACCOUNT_PASSWORD = originalSeedPassword;
  await closeAuth();
  await sql.close();
});

test('expanded local seed provisions offline fixture accounts and preserves user changes', async () => {
  const db = getAuthDb();
  const seeded = await seedFullLocalAccounts(db);
  expect(seeded.created).toBe(28);
  expect(seeded.conflicts).toEqual([]);
  expect(await db.select().from(authSessions)).toEqual([]);
  const profiles = await db
    .select({
      role: userProfiles.role,
      status: userProfiles.status,
      emailVerified: users.emailVerified,
      locale: userProfiles.preferredLocale,
      theme: userProfiles.preferredTheme,
    })
    .from(userProfiles)
    .innerJoin(users, eq(users.id, userProfiles.authUserId));
  const students = profiles.filter((profile) => profile.role === 'student');
  const lecturers = profiles.filter((profile) => profile.role === 'lecturer');
  expect(students).toHaveLength(25);
  expect(
    students.filter((profile) => profile.status === 'active'),
  ).toHaveLength(23);
  expect(students.filter((profile) => !profile.emailVerified)).toHaveLength(1);
  expect(
    lecturers.filter((profile) => profile.status === 'active'),
  ).toHaveLength(2);
  expect(
    lecturers.filter((profile) => profile.status === 'inactive'),
  ).toHaveLength(1);
  expect(new Set(profiles.map((profile) => profile.locale))).toEqual(
    new Set(['en', 'id']),
  );
  expect(new Set(profiles.map((profile) => profile.theme))).toEqual(
    new Set(['light', 'dark']),
  );
  for (const [email, role] of [
    ['dosen@example.com', 'lecturer'],
    ['mahasiswa@example.com', 'student'],
  ]) {
    const login = await getAuth().api.signInEmail({
      body: { email, password: FIXTURE_PASSWORD },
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
  expect((await seedFullLocalAccounts(db)).existing).toBe(28);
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
  const rerun = await seedFullLocalAccounts(db);
  expect(rerun.conflicts).toContain('mahasiswa@example.com');
  expect(rerun.existing).toBe(27);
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
      body: { email: 'mahasiswa@example.com', password: FIXTURE_PASSWORD },
    }),
  ).rejects.toThrow();
}, 30_000);

test('existing Student at the Lecturer email is never promoted by the seed', async () => {
  await resetAccountsDatabase();
  const signup = await getAuth().api.signUpEmail({
    body: {
      email: 'dosen@example.com',
      name: 'Existing Student',
      password: 'Existing-password-123',
    },
  });
  const result = await seedFullLocalAccounts(getAuthDb());
  expect(result.conflicts).toContain('dosen@example.com');
  const [profile] = await getAuthDb()
    .select()
    .from(userProfiles)
    .where(eq(userProfiles.authUserId, signup.user.id));
  expect(profile.role).toBe('student');
}, 30_000);

test('local fixture provisioning does not alter an unrelated Lecturer', async () => {
  await resetAccountsDatabase();
  await bootstrapFirstLecturer({
    email: 'existing@example.com',
    name: 'Existing Lecturer',
    password: 'Existing-password-123',
  });
  const report = await seedFullLocalAccounts(getAuthDb());
  expect(report.created).toBe(28);
  expect(report.conflicts).toEqual([]);
  const result = await sql`SELECT email FROM app.users ORDER BY email`;
  expect(result.map((row: { email: string }) => row.email)).toContain(
    'existing@example.com',
  );
}, 30_000);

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
