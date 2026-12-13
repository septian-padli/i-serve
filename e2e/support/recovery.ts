import { SQL } from 'bun';
import { e2eDatabaseUrl } from '../../tests/integration/helpers';

interface AuthUserRow {
  id: string;
}

function sqlClient(): SQL {
  return new SQL(e2eDatabaseUrl(), { max: 1 });
}

async function withSql<T>(work: (sql: SQL) => Promise<T>): Promise<T> {
  const sql = sqlClient();
  try {
    return await work(sql);
  } finally {
    await sql.close({ timeout: 1 });
  }
}

export function recoveryToken(): string {
  return crypto.randomUUID().replaceAll('-', '');
}

async function authUserId(sql: SQL, email: string): Promise<string | null> {
  const rows = (await sql`
    SELECT id FROM app.users WHERE email = ${email}
  `) as AuthUserRow[];
  return rows[0]?.id ?? null;
}

/**
 * Inserts the same verification row Better Auth writes for a reset token, so a
 * browser test can exercise the real reset endpoint without reading mail.
 */
export async function insertResetRow(
  email: string,
  token: string,
  expiresAt = new Date(Date.now() + 30 * 60 * 1000),
): Promise<void> {
  await withSql(async (sql) => {
    const userId = await authUserId(sql, email);
    if (!userId) throw new Error(`Auth user not found for ${email}`);
    const now = new Date();
    await sql`DELETE FROM app.verifications WHERE value = ${userId}`;
    await sql`
      INSERT INTO app.verifications
        (id, identifier, value, "expiresAt", "createdAt", "updatedAt")
      VALUES
        (${`vrf_${crypto.randomUUID()}`}, ${`reset-password:${token}`},
         ${userId}, ${expiresAt}, ${now}, ${now})
    `;
  });
}

export async function deleteResetRows(email: string): Promise<void> {
  await withSql(async (sql) => {
    const userId = await authUserId(sql, email);
    if (!userId) return;
    await sql`DELETE FROM app.verifications WHERE value = ${userId}`;
  });
}

/** Creates a real session row bound to the user, without a browser cookie. */
export async function insertSessionRow(email: string): Promise<string> {
  return withSql(async (sql) => {
    const userId = await authUserId(sql, email);
    if (!userId) throw new Error(`Auth user not found for ${email}`);
    const token = crypto.randomUUID().replaceAll('-', '');
    const now = new Date();
    const expiresAt = new Date(now.getTime() + 60 * 60 * 1000);
    await sql`
      INSERT INTO app.sessions
        (id, token, "userId", "expiresAt", "createdAt", "updatedAt")
      VALUES
        (${`ses_${crypto.randomUUID()}`}, ${token}, ${userId},
         ${expiresAt}, ${now}, ${now})
    `;
    return token;
  });
}

export async function sessionCount(email: string): Promise<number> {
  return withSql(async (sql) => {
    const rows = (await sql`
      SELECT session.id
        FROM app.sessions AS session
        JOIN app.users AS auth_user ON auth_user.id = session."userId"
       WHERE auth_user.email = ${email}
    `) as Array<{ id: string }>;
    return rows.length;
  });
}

export async function credentialPasswordHash(
  email: string,
): Promise<string | null> {
  return withSql(async (sql) => {
    const rows = (await sql`
      SELECT account.password
        FROM app.accounts AS account
        JOIN app.users AS auth_user ON auth_user.id = account."userId"
       WHERE auth_user.email = ${email}
         AND account."providerId" = 'credential'
       LIMIT 1
    `) as Array<{ password: string | null }>;
    return rows[0]?.password ?? null;
  });
}
