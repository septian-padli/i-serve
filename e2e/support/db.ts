import { SQL } from 'bun';
import { e2eDatabaseUrl } from '../../tests/integration/helpers';

interface AuthUserRow {
  id: string;
}

interface ProfileRow {
  id: string;
  role: string;
  status: string;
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

export async function findAuthUserId(email: string): Promise<string | null> {
  return withSql(async (sql) => {
    const rows = (await sql`
      SELECT id FROM app.users WHERE email = ${email}
    `) as AuthUserRow[];
    return rows[0]?.id ?? null;
  });
}

export async function findProfile(email: string): Promise<ProfileRow | null> {
  return withSql(async (sql) => {
    const rows = (await sql`
      SELECT profile.id, profile.role, profile.status
        FROM app.user_profiles AS profile
        JOIN app.users AS auth_user ON auth_user.id = profile.auth_user_id
       WHERE auth_user.email = ${email}
    `) as ProfileRow[];
    return rows[0] ?? null;
  });
}

async function setStatusByEmail(
  email: string,
  status: 'active' | 'inactive',
): Promise<number> {
  return withSql(async (sql) => {
    const rows = (await sql`
      UPDATE app.user_profiles AS profile
         SET status = ${status}
        FROM app.users AS auth_user
       WHERE auth_user.id = profile.auth_user_id
         AND auth_user.email = ${email}
      RETURNING profile.id
    `) as ProfileRow[];
    return rows.length;
  });
}

export function setStudentStatus(
  email: string,
  status: 'active' | 'inactive',
): Promise<number> {
  return setStatusByEmail(email, status);
}

/** Removes the app profile while keeping the Better Auth identity valid. */
export async function deleteProfileOnly(email: string): Promise<number> {
  return withSql(async (sql) => {
    const rows = (await sql`
      DELETE FROM app.user_profiles AS profile
       USING app.users AS auth_user
       WHERE auth_user.id = profile.auth_user_id
         AND auth_user.email = ${email}
      RETURNING profile.id
    `) as ProfileRow[];
    return rows.length;
  });
}

/** Removes the synthetic auth identity and its cascaded sessions/accounts. */
export async function deleteAuthUser(email: string): Promise<number> {
  return withSql(async (sql) => {
    await sql`
      DELETE FROM app.temporary_evidence_refs AS evidence
       USING app.practice_sessions AS session,
             app.user_profiles AS profile,
             app.users AS auth_user
       WHERE profile.auth_user_id = auth_user.id
         AND auth_user.email = ${email}
         AND session.student_id = profile.id
         AND evidence.session_id = session.id
    `;
    await sql`
      DELETE FROM app.practice_sessions AS session
       USING app.user_profiles AS profile, app.users AS auth_user
       WHERE profile.auth_user_id = auth_user.id
         AND auth_user.email = ${email}
         AND session.student_id = profile.id
    `;
    await sql`
      DELETE FROM app.user_profiles AS profile
       USING app.users AS auth_user
       WHERE auth_user.id = profile.auth_user_id
         AND auth_user.email = ${email}
    `;
    const rows = (await sql`
      DELETE FROM app.users WHERE email = ${email} RETURNING id
    `) as AuthUserRow[];
    return rows.length;
  });
}

/** Marks an account verified so a fixture can sign in under the policy. */
export async function markEmailVerified(email: string): Promise<number> {
  return withSql(async (sql) => {
    const rows = (await sql`
      UPDATE app.users
         SET "emailVerified" = true, "updatedAt" = now()
       WHERE email = ${email}
      RETURNING id
    `) as AuthUserRow[];
    return rows.length;
  });
}

export interface ConversationSessionEvidenceRow {
  id: string;
  interactionStatus: string;
  endReason: string | null;
  objectiveOutcomes: unknown;
  objectiveSchemaVersion: number;
  assessmentStatus: string;
  assessmentCount: number;
}
/** Reads the latest conversation session evidence for a synthetic Student. */
export async function readLatestConversationSessionEvidence(
  email: string,
): Promise<ConversationSessionEvidenceRow | null> {
  return withSql(async (sql) => {
    const rows = (await sql`
      SELECT session.id,
             session.interaction_status,
             session.end_reason,
             conversation.objective_outcomes,
             conversation.objective_schema_version,
             COALESCE(assessment.status, 'missing') AS assessment_status,
             (
               SELECT COUNT(*)
                 FROM app.assessment_results AS counted
                WHERE counted.session_id = session.id
             )::int AS assessment_count
        FROM app.practice_sessions AS session
        JOIN app.user_profiles AS profile ON profile.id = session.student_id
        JOIN app.users AS auth_user ON auth_user.id = profile.auth_user_id
        LEFT JOIN app.conversation_sessions AS conversation
          ON conversation.session_id = session.id
        LEFT JOIN app.assessment_results AS assessment
          ON assessment.session_id = session.id
       WHERE auth_user.email = ${email}
         AND session.activity_type = 'conversation'
       ORDER BY session.created_at DESC, session.id DESC
       LIMIT 1
    `) as Array<{
      id: string;
      interaction_status: string;
      end_reason: string | null;
      objective_outcomes: unknown;
      objective_schema_version: number;
      assessment_status: string;
      assessment_count: number;
    }>;
    const row = rows[0];
    if (!row) return null;
    return {
      id: row.id,
      interactionStatus: row.interaction_status,
      endReason: row.end_reason,
      objectiveOutcomes: row.objective_outcomes,
      objectiveSchemaVersion: row.objective_schema_version,
      assessmentStatus: row.assessment_status,
      assessmentCount: row.assessment_count,
    };
  });
}
export async function isEmailVerified(email: string): Promise<boolean> {
  const rows = await withSql(
    async (sql) =>
      (await sql`
        SELECT "emailVerified" FROM app.users WHERE email = ${email}
      `) as { emailVerified: boolean }[],
  );
  return rows[0]?.emailVerified === true;
}
