import { hashPassword, verifyPassword } from 'better-auth/crypto';
import { and, eq } from 'drizzle-orm';
import type { DatabaseClient } from '../../src/infrastructure/database/client';
import {
  accounts,
  userProfiles,
  users,
} from '../../src/infrastructure/database/schema';
import { LOCAL_FIXTURE_ACCOUNTS } from './fixtures/accounts';

type Db = DatabaseClient['db'];

export interface LocalAccountSeedReport {
  created: number;
  existing: number;
  conflicts: string[];
  results: Array<{ email: string; status: 'created' | 'exists' }>;
}

/** Offline provisioning for local QA; it never invokes Better Auth signup or email hooks. */
export async function seedFullLocalAccounts(
  db: Db,
): Promise<LocalAccountSeedReport> {
  const report: LocalAccountSeedReport = {
    created: 0,
    existing: 0,
    conflicts: [],
    results: [],
  };
  let fixturePasswordHash: string | undefined;
  for (const fixture of LOCAL_FIXTURE_ACCOUNTS) {
    const [existing] = await db
      .select({
        id: users.id,
        name: users.name,
        emailVerified: users.emailVerified,
      })
      .from(users)
      .where(eq(users.email, fixture.email))
      .limit(1);
    if (existing) {
      const [credential] = await db
        .select({
          providerId: accounts.providerId,
          password: accounts.password,
        })
        .from(accounts)
        .where(
          and(
            eq(accounts.userId, existing.id),
            eq(accounts.providerId, 'credential'),
          ),
        )
        .limit(1);
      const [profile] = await db
        .select({
          role: userProfiles.role,
          status: userProfiles.status,
          preferredLocale: userProfiles.preferredLocale,
          preferredTheme: userProfiles.preferredTheme,
        })
        .from(userProfiles)
        .where(eq(userProfiles.authUserId, existing.id))
        .limit(1);
      if (
        existing.name !== fixture.name ||
        existing.emailVerified !== fixture.emailVerified ||
        credential?.providerId !== 'credential' ||
        !credential.password ||
        !(await verifyPassword({
          hash: credential.password,
          password: 'password123',
        })) ||
        !profile ||
        profile.role !== fixture.role ||
        profile.status !== fixture.status ||
        profile.preferredLocale !== fixture.preferredLocale ||
        profile.preferredTheme !== fixture.preferredTheme
      )
        report.conflicts.push(fixture.email);
      else {
        report.existing += 1;
        report.results.push({ email: fixture.email, status: 'exists' });
      }
      continue;
    }

    const now = new Date(
      Date.UTC(
        2026,
        11,
        16 - (LOCAL_FIXTURE_ACCOUNTS.indexOf(fixture) % 120),
        12,
      ),
    );
    const authUserId = Bun.randomUUIDv7();
    const profileId = Bun.randomUUIDv7();
    fixturePasswordHash ??= await hashPassword('password123');
    await db.transaction(async (tx) => {
      await tx.insert(users).values({
        id: authUserId,
        name: fixture.name,
        email: fixture.email,
        emailVerified: fixture.emailVerified,
        createdAt: now,
        updatedAt: now,
      });
      await tx.insert(accounts).values({
        id: Bun.randomUUIDv7(),
        accountId: authUserId,
        providerId: 'credential',
        userId: authUserId,
        password: fixturePasswordHash,
        createdAt: now,
        updatedAt: now,
      });
      await tx.insert(userProfiles).values({
        id: profileId,
        authUserId,
        slug: `usr-${crypto.randomUUID().replaceAll('-', '')}`,
        role: fixture.role,
        status: fixture.status,
        preferredLocale: fixture.preferredLocale,
        preferredTheme: fixture.preferredTheme,
        statusChangedAt: now,
        createdAt: now,
        updatedAt: now,
      });
    });
    report.created += 1;
    report.results.push({ email: fixture.email, status: 'created' });
  }
  return report;
}
