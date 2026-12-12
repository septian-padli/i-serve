import { eq } from 'drizzle-orm';
import type { DatabaseClient } from '../../../src/infrastructure/database/client';
import { users } from '../../../src/infrastructure/database/schema';

type FixtureDb = Pick<DatabaseClient['db'], 'update'>;

/**
 * Marks an account verified for fixtures that need a usable session.
 *
 * Public registration no longer issues a session while email verification is
 * mandatory, and sign-in is refused until the address is verified. Fixtures
 * that create accounts through the API therefore verify the address directly.
 * The real token flow is covered by `email-verification-flow.test.ts`.
 */
export async function markFixtureAccountVerified(
  db: FixtureDb,
  email: string,
): Promise<void> {
  await db
    .update(users)
    .set({ emailVerified: true, updatedAt: new Date() })
    .where(eq(users.email, email));
}
