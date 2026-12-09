import { SQL } from 'bun';
import { eq } from 'drizzle-orm';
import { z } from 'zod';
import type { Profile } from '../../contracts/dto';
import { getServerEnvironment } from '../../infrastructure/config/env';
import {
  authSessions,
  userProfiles,
  users,
} from '../../infrastructure/database/schema';
import { getAuth, getAuthDb } from '../../infrastructure/auth';
import { ensureStudentProfile, findProfileByAuthUserId } from './profile';

const bootstrapInputSchema = z.object({
  email: z.email().max(254),
  password: z.string().min(8).max(128),
  name: z.string().trim().min(1).max(100),
});

export type BootstrapLecturerInput = z.infer<typeof bootstrapInputSchema>;

export type LecturerBootstrapErrorCode =
  'INVALID_INPUT' | 'LECTURER_EXISTS' | 'PROVISIONING_FAILED';

export class LecturerBootstrapError extends Error {
  readonly code: LecturerBootstrapErrorCode;

  constructor(code: LecturerBootstrapErrorCode, message: string) {
    super(message);
    this.name = 'LecturerBootstrapError';
    this.code = code;
  }
}

/**
 * Restricted first-Lecturer bootstrap.
 *
 * Serialized by a Postgres advisory lock, refuses when any Lecturer already
 * exists, and rolls the new auth identity back if promotion fails. There is no
 * HTTP or invitation path that calls this function.
 */
export async function bootstrapFirstLecturer(
  input: BootstrapLecturerInput,
): Promise<Profile> {
  const parsed = bootstrapInputSchema.safeParse(input);
  if (!parsed.success) {
    throw new LecturerBootstrapError(
      'INVALID_INPUT',
      'Lecturer credentials are invalid',
    );
  }

  const environment = getServerEnvironment();
  const lock = new SQL(environment.DATABASE_URL, { max: 1 });
  let createdUserId: string | null = null;

  try {
    await lock`SELECT pg_advisory_lock(hashtext('iserve_first_lecturer_bootstrap'))`;

    const [existing] = await lock<
      { count: number }[]
    >`SELECT count(*)::int AS count FROM app.user_profiles WHERE role = 'lecturer'`;
    if (existing.count > 0) {
      throw new LecturerBootstrapError(
        'LECTURER_EXISTS',
        'A Lecturer already exists',
      );
    }

    const signUp = await getAuth().api.signUpEmail({
      body: {
        email: parsed.data.email,
        password: parsed.data.password,
        name: parsed.data.name,
      },
    });
    const authUserId = signUp.user.id;
    createdUserId = authUserId;

    const db = getAuthDb();
    const student = await ensureStudentProfile(db, signUp.user);

    await db
      .update(userProfiles)
      .set({
        role: 'lecturer',
        status: 'active',
        statusChangedAt: new Date(),
        updatedAt: new Date(),
      })
      .where(eq(userProfiles.id, student.profileId));

    const promoted = await findProfileByAuthUserId(db, createdUserId);
    if (promoted?.row.role !== 'lecturer') {
      throw new LecturerBootstrapError(
        'PROVISIONING_FAILED',
        'Lecturer profile promotion did not persist',
      );
    }

    // signUpEmail autoSignIn creates a session that no client can use. Remove
    // it so bootstrap leaves no unused session credential behind.
    await db.delete(authSessions).where(eq(authSessions.userId, authUserId));

    return promoted.profile;
  } catch (error) {
    if (createdUserId) {
      const db = getAuthDb();
      await db
        .delete(userProfiles)
        .where(eq(userProfiles.authUserId, createdUserId));
      await db.delete(users).where(eq(users.id, createdUserId));
    }
    if (error instanceof LecturerBootstrapError) throw error;
    throw new LecturerBootstrapError(
      'PROVISIONING_FAILED',
      'Lecturer bootstrap failed',
    );
  } finally {
    try {
      await lock`SELECT pg_advisory_unlock(hashtext('iserve_first_lecturer_bootstrap'))`;
    } finally {
      await lock.close();
    }
  }
}
