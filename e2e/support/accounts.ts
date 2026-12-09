import { SQL } from 'bun';
import { e2eDatabaseUrl } from '../../tests/integration/helpers';

/**
 * First-Lecturer provisioning contract from AUTH:
 * `bun scripts/auth/bootstrap-lecturer.ts` with BOOTSTRAP_LECTURER_*.
 * The script is single-shot; a later run refuses with LECTURER_EXISTS, which
 * makes a retained local e2e database safe to reuse.
 */
export const LECTURER_EMAIL =
  process.env.E2E_LECTURER_EMAIL ?? process.env.BOOTSTRAP_LECTURER_EMAIL ?? '';
export const LECTURER_PASSWORD =
  process.env.E2E_LECTURER_PASSWORD ??
  process.env.BOOTSTRAP_LECTURER_PASSWORD ??
  '';
export const LECTURER_NAME =
  process.env.BOOTSTRAP_LECTURER_NAME ?? 'QA Lecturer';

export function requireEnv(value: string, name: string): string {
  if (!value) {
    throw new Error(
      `${name} is required; provision the synthetic account in the isolated e2e database first`,
    );
  }
  return value;
}

/** Changes status only for the synthetic Lecturer fixture in the e2e database. */
export async function setProfileStatus(
  email: string,
  status: 'active' | 'inactive',
): Promise<number> {
  const sql = new SQL(e2eDatabaseUrl(), { max: 1 });
  try {
    const rows = await sql`
      UPDATE app.user_profiles AS profile
         SET status = ${status}
        FROM app.users AS auth_user
       WHERE auth_user.id = profile.auth_user_id
         AND auth_user.email = ${email}
      RETURNING profile.id
    `;
    return rows.length;
  } finally {
    await sql.close({ timeout: 1 });
  }
}
