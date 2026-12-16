import { hashPassword, verifyPassword } from 'better-auth/crypto';
import { and, eq } from 'drizzle-orm';
import type { DatabaseClient } from '../../src/infrastructure/database/client';
import {
  accounts,
  userProfiles,
  users,
} from '../../src/infrastructure/database/schema';
import { LOCAL_FIXTURE_ACCOUNTS } from './fixtures/accounts';
import { resolveSeedDatasetAnchor, seedAccountCreatedAt } from './seed-anchor';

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
  options: { anchorAt?: Date } = {},
): Promise<LocalAccountSeedReport> {
  const anchorAt = await resolveSeedDatasetAnchor(db, options);
  const report: LocalAccountSeedReport = {
    created: 0,
    existing: 0,
    conflicts: [],
    results: [],
  };
  let fixturePasswordHash: string | undefined;
  for (const [index, fixture] of LOCAL_FIXTURE_ACCOUNTS.entries()) {
    const expectedCreatedAt = seedAccountCreatedAt(anchorAt, index);
    const [existing] = await db
      .select({
        id: users.id,
        name: users.name,
        emailVerified: users.emailVerified,
        createdAt: users.createdAt,
      })
      .from(users)
      .where(eq(users.email, fixture.email))
      .limit(1);
    if (existing) {
      const [credential] = await db
        .select({
          providerId: accounts.providerId,
          password: accounts.password,
          createdAt: accounts.createdAt,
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
          statusChangedAt: userProfiles.statusChangedAt,
          createdAt: userProfiles.createdAt,
        })
        .from(userProfiles)
        .where(eq(userProfiles.authUserId, existing.id))
        .limit(1);
      if (
        existing.name !== fixture.name ||
        existing.emailVerified !== fixture.emailVerified ||
        existing.createdAt.getTime() !== expectedCreatedAt.getTime() ||
        credential?.providerId !== 'credential' ||
        !credential.password ||
        credential.createdAt.getTime() !== expectedCreatedAt.getTime() ||
        !(await verifyPassword({
          hash: credential.password,
          password: 'password123',
        })) ||
        !profile ||
        profile.role !== fixture.role ||
        profile.status !== fixture.status ||
        profile.preferredLocale !== fixture.preferredLocale ||
        profile.preferredTheme !== fixture.preferredTheme ||
        profile.statusChangedAt.getTime() !== expectedCreatedAt.getTime() ||
        profile.createdAt.getTime() !== expectedCreatedAt.getTime()
      )
        report.conflicts.push(fixture.email);
      else {
        report.existing += 1;
        report.results.push({ email: fixture.email, status: 'exists' });
      }
      continue;
    }

    const authUserId = Bun.randomUUIDv7();
    const profileId = Bun.randomUUIDv7();
    fixturePasswordHash ??= await hashPassword('password123');
    await db.transaction(async (tx) => {
      await tx.insert(users).values({
        id: authUserId,
        name: fixture.name,
        email: fixture.email,
        emailVerified: fixture.emailVerified,
        createdAt: expectedCreatedAt,
        updatedAt: expectedCreatedAt,
      });
      await tx.insert(accounts).values({
        id: Bun.randomUUIDv7(),
        accountId: authUserId,
        providerId: 'credential',
        userId: authUserId,
        password: fixturePasswordHash,
        createdAt: expectedCreatedAt,
        updatedAt: expectedCreatedAt,
      });
      await tx.insert(userProfiles).values({
        id: profileId,
        authUserId,
        slug: `usr-${crypto.randomUUID().replaceAll('-', '')}`,
        role: fixture.role,
        status: fixture.status,
        preferredLocale: fixture.preferredLocale,
        preferredTheme: fixture.preferredTheme,
        statusChangedAt: expectedCreatedAt,
        createdAt: expectedCreatedAt,
        updatedAt: expectedCreatedAt,
      });
    });
    report.created += 1;
    report.results.push({ email: fixture.email, status: 'created' });
  }
  return report;
}
