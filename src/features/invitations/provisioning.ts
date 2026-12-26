import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import { createInternalAdapter } from 'better-auth/db';
import type { Profile } from '@/contracts/dto';
import { createUserSlug, toProfileDto } from '@/features/identity/profile';
import { getAuth, type AuthService } from '@/infrastructure/auth';
import type { DatabaseClient } from '@/infrastructure/database/client';
import {
  accounts,
  authSessions,
  userProfiles,
  users,
  verifications,
} from '@/infrastructure/database/schema';

type AppDb = DatabaseClient['db'];

/** The transaction handle handed to a `db.transaction` callback. */
export type InvitationTransaction = Parameters<
  Parameters<AppDb['transaction']>[0]
>[0];

export type InvitationAuthContext = Awaited<AuthService['$context']>;

export interface HashedInvitationPassword {
  context: InvitationAuthContext;
  passwordHash: string;
}

/**
 * Hashes the password before the transaction so the invitation row lock is
 * never held across the deliberately expensive password-hash step.
 */
export async function hashInvitationPassword(
  password: string,
): Promise<HashedInvitationPassword> {
  const context = await getAuth().$context;
  return { context, passwordHash: await context.password.hash(password) };
}

export interface ProvisionedLecturer {
  authUserId: string;
  profileId: string;
  profile: Profile;
}

/**
 * Creates the Better Auth identity, credential account and Lecturer profile
 * using the caller's transaction.
 *
 * The internal adapter is built with an empty hook list on purpose: the normal
 * `user.create.after` hook would create an intermediate Student profile before
 * this flow writes the canonical Lecturer profile. Every write here shares the
 * same `tx`, so a later failure rolls the auth rows back with the rest.
 */
export async function provisionInvitedLecturer(
  tx: InvitationTransaction,
  context: InvitationAuthContext,
  passwordHash: string,
  input: { email: string; name: string; now: Date },
): Promise<ProvisionedLecturer> {
  const adapter = drizzleAdapter(tx as never, {
    provider: 'pg',
    usePlural: true,
    transaction: false,
    schema: {
      users,
      accounts,
      sessions: authSessions,
      verifications,
    },
  })(context.options);

  const internal = createInternalAdapter(adapter, {
    options: context.options,
    logger: context.logger,
    hooks: [],
    generateId: context.generateId,
  });

  const user = await internal.createUser(
    {
      name: input.name,
      email: input.email,
      emailVerified: true,
      image: null,
    },
    { method: 'email-password' },
  );

  await internal.linkAccount({
    userId: user.id,
    providerId: 'credential',
    accountId: user.id,
    password: passwordHash,
  });

  const [profileRow] = await tx
    .insert(userProfiles)
    .values({
      authUserId: user.id,
      slug: createUserSlug(),
      role: 'lecturer',
      status: 'active',
      createdAt: input.now,
      updatedAt: input.now,
    })
    .returning();

  if (!profileRow) {
    throw new Error('Invited Lecturer profile insert returned no row');
  }

  const profile = toProfileDto({
    profileId: profileRow.id,
    slug: profileRow.slug,
    role: profileRow.role,
    status: profileRow.status,
    preferredLocale: profileRow.preferredLocale,
    preferredTheme: profileRow.preferredTheme,
    preferredTimeZone: profileRow.preferredTimeZone,
    profileCreatedAt: profileRow.createdAt,
    profileUpdatedAt: profileRow.updatedAt,
    name: user.name,
    email: user.email,
    image: user.image ?? null,
  });

  return {
    authUserId: user.id,
    profileId: profileRow.id,
    profile,
  };
}
