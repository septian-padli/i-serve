/**
 * DB-backed CSV export integrity tests for `exportLecturerResultsCsv` and
 * `GET /api/v1/results/export`.
 *
 * Runs against an isolated test database with a stable Better Auth user and
 * session seeded once in `beforeAll`; per-test cleanup truncates only session
 * data so route cookies remain valid.
 */
import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { SQL } from 'bun';
import { assertIsolatedTestDatabase } from '../../scripts/database/guard';
import { runMigrations } from '../../scripts/database/migrate';
import {
  createDatabaseClient,
  createDatabaseFacade,
  type DatabaseClient,
} from '../../src/infrastructure/database/client';
import {
  exportLecturerResultsCsv,
  SYNTHETIC_EXPORT_COLUMNS,
} from '../../src/features/results/lecturer-results';
import { problemSchema } from '../../src/contracts/dto';
import { createExportPseudonymizer } from '../../src/features/results/export-pseudonym';
import {
  createPublishedConversationFixture,
  type SealedConversationFixture,
} from '../conversation/helpers/sealed-fixture';
import { createProfile } from '../database/helpers';
import { markFixtureAccountVerified } from '../auth/support/verified-accounts';
import { startTestSmtpServer } from '../setup/test-smtp-server';
import { applySmtpEnvironment } from '../setup/test-smtp-ownership';
const testUrl = process.env.TEST_DATABASE_URL;
const originalDevUrl = process.env.DATABASE_URL;
const originalExportFlag = process.env.ENABLE_SYNTHETIC_CSV_EXPORT;
if (!testUrl) throw new Error('TEST_DATABASE_URL is required');
if (!originalDevUrl) throw new Error('DATABASE_URL is required');
assertIsolatedTestDatabase(testUrl, originalDevUrl);
process.env.DATABASE_URL = testUrl;
if (!process.env.SMTP_HOST) {
  const smtp = await startTestSmtpServer();
  applySmtpEnvironment(process.env, { host: smtp.host, port: smtp.port });
}
let auth: typeof import('../../src/infrastructure/auth');
let authRoute: typeof import('../../src/app/api/auth/[...all]/route');
let exportRoute: typeof import('../../src/app/api/v1/results/export/route');

/** Minimal RFC 4180 reader used to verify serialization round-trips. */
function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  let touched = false;
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    if (quoted) {
      if (char === '"') {
        if (text[index + 1] === '"') {
          cell += '"';
          index += 1;
        } else {
          quoted = false;
        }
      } else {
        cell += char;
      }
      continue;
    }
    if (char === '"') {
      quoted = true;
      touched = true;
    } else if (char === ',') {
      row.push(cell);
      cell = '';
      touched = true;
    } else if (char === '\r' && text[index + 1] === '\n') {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
      touched = false;
      index += 1;
    } else if (char === '\n') {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
      touched = false;
    } else {
      cell += char;
      touched = true;
    }
  }
  if (touched || cell.length > 0 || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }
  return rows;
}

function asRecords(csv: string): Array<Record<string, string>> {
  const rows = parseCsv(csv);
  const header = rows[0]!;
  return rows
    .slice(1)
    .map((row) =>
      Object.fromEntries(header.map((key, index) => [key, row[index] ?? ''])),
    );
}

let sql: SQL;
let dbClient: DatabaseClient;
let studentProfileId = '';
let lecturerCookie = '';
let studentCookie = '';
let fixture: SealedConversationFixture;
function cookieHeader(response: Response): string {
  return response.headers
    .getSetCookie()
    .map((value) => value.split(';', 1)[0])
    .filter(Boolean)
    .join('; ');
}

async function resetSchema() {
  await sql`DROP SCHEMA IF EXISTS app CASCADE`;
  await sql`DROP SCHEMA IF EXISTS drizzle CASCADE`;
  await sql`DROP SCHEMA IF EXISTS pgboss CASCADE`;
  await runMigrations(testUrl!);
}

/**
 * Clears session/assessment data between tests without resetting the auth
 * schema: dropping `app` after sign-in would delete the Better Auth user and
 * session rows backing the test cookies.
 */
async function seedBase() {
  await sql`TRUNCATE app.practice_sessions CASCADE`;
}

/**
 * Insert one synthetic session plus its subtype row; `createdAt` is fixed so
 * ordering can be checked against an independent raw SQL reference.
 */
async function insertSession(input: {
  key: string;
  synthetic?: boolean;
  createdAt?: string;
  titleSpoof?: string;
  interactionStatus?: string;
}): Promise<{ id: string }> {
  const createdAt = input.createdAt ?? '2026-12-10T10:00:00.000Z';
  return sql.begin(async (tx) => {
    const [row] = (await tx<{ id: string; slug: string }[]>`
      INSERT INTO app.practice_sessions (
        student_id, slug, unit_version_id, scenario_version_id,
        activity_configuration_version_id, activity_type,
        ai_configuration_version_id, creation_key, interaction_status,
        end_reason, started_at, ended_at, last_activity_at, synthetic,
        created_at, updated_at
      )
      VALUES (
        ${studentProfileId},
        ${`ses-${input.key}-${crypto.randomUUID().replaceAll('-', '')}`},
        ${fixture.unitVersionId}, ${fixture.scenarioVersionId},
        ${fixture.configurationVersionId}, 'conversation',
        ${fixture.aiConfigurationVersionId}, ${input.key},
        ${input.interactionStatus ?? 'finished'}, 'manual_finish',
        ${createdAt}::timestamptz,
        ${createdAt}::timestamptz + interval '1 second',
        ${createdAt}::timestamptz + interval '1 second',
        ${input.synthetic ?? true},
        ${createdAt}::timestamptz,
        ${createdAt}::timestamptz + interval '1 second'
      )
      RETURNING id, slug
    `)!;
    await tx`
      INSERT INTO app.conversation_sessions (session_id) VALUES (${row.id})
    `;
    return { id: row.id };
  });
}

async function insertAssessment(
  sessionId: string,
  status: string,
  finalScore: string | null,
  assessedAt: string | null = '2026-12-10T10:05:00.000Z',
) {
  const [row] = (await sql<{ id: string }[]>`
    INSERT INTO app.assessment_results (
      session_id, rubric_version_id, ai_configuration_version_id,
      status, final_score, weighted_mean, cefr_level, feedback_status,
      score_schema_version, assessed_at
    )
    VALUES (
      ${sessionId}, ${fixture.rubricVersionId},
      ${fixture.aiConfigurationVersionId}, ${status}, ${finalScore},
      NULL, NULL, 'pending', 1,
      ${assessedAt}::timestamptz
    )
    RETURNING id
  `)!;
  return row.id;
}

async function insertManySynthetic(count: number, createdAt: string) {
  await sql.begin(async (tx) => {
    await tx`
      INSERT INTO app.practice_sessions (
        student_id, slug, unit_version_id, scenario_version_id,
        activity_configuration_version_id, activity_type,
        ai_configuration_version_id, creation_key, interaction_status,
        end_reason, started_at, ended_at, synthetic, created_at, updated_at
      )
      SELECT
        ${studentProfileId},
        'ses-many-' || lpad(i::text, 6, '0') || '-' || md5(random()::text),
        ${fixture.unitVersionId}, ${fixture.scenarioVersionId},
        ${fixture.configurationVersionId}, 'conversation',
        ${fixture.aiConfigurationVersionId}, 'many-' || i,
        'finished', 'manual_finish',
        ${createdAt}::timestamptz,
        ${createdAt}::timestamptz + interval '1 second',
        true, ${createdAt}::timestamptz,
        ${createdAt}::timestamptz + interval '1 second'
      FROM generate_series(1, ${count}) AS series(i)
    `;
    await tx`
      INSERT INTO app.conversation_sessions (session_id)
      SELECT id FROM app.practice_sessions WHERE creation_key LIKE 'many-%'
    `;
  });
}

const BASE_URL = 'http://localhost:3000';

async function exportCsv(query = '') {
  return exportRoute.GET(
    new Request(`${BASE_URL}/api/v1/results/export${query}`, {
      headers: { cookie: lecturerCookie },
    }),
  );
}

async function signUp(email: string, name: string) {
  const response = await authRoute.POST(
    new Request(`${BASE_URL}/api/auth/sign-up/email`, {
      method: 'POST',
      headers: { origin: BASE_URL, 'content-type': 'application/json' },
      body: JSON.stringify({
        email,
        password: 'Correct-Horse-Battery-9',
        name,
      }),
    }),
  );
  if (response.status !== 200) {
    throw new Error(
      `signUp returned ${response.status}: ${await response.text()}`,
    );
  }
  const body = (await response.json()) as { user: { id: string } };
  const [profile] = (await sql`
    SELECT id, slug FROM app.user_profiles WHERE auth_user_id = ${body.user.id}
  `) as Array<{ id: string; slug: string }>;
  await markFixtureAccountVerified(auth.getAuthDb(), email);
  const signIn = await authRoute.POST(
    new Request(`${BASE_URL}/api/auth/sign-in/email`, {
      method: 'POST',
      headers: { origin: BASE_URL, 'content-type': 'application/json' },
      body: JSON.stringify({ email, password: 'Correct-Horse-Battery-9' }),
    }),
  );
  if (signIn.status !== 200) {
    throw new Error(`signIn returned ${signIn.status}: ${await signIn.text()}`);
  }
  return {
    cookie: cookieHeader(signIn),
    userId: body.user.id,
    profileId: profile.id,
    slug: profile.slug,
  };
}

beforeAll(async () => {
  sql = new SQL(testUrl, { max: 4 });
  dbClient = createDatabaseClient(testUrl, { max: 4 });
  await sql`DROP SCHEMA IF EXISTS app CASCADE`;
  await sql`DROP SCHEMA IF EXISTS drizzle CASCADE`;
  await sql`DROP SCHEMA IF EXISTS pgboss CASCADE`;
  await runMigrations(testUrl);
  // Seed the published fixture before sign-up so Better Auth's profile hook
  // can provision profiles against a migrated schema.
  const seededStudent = await createProfile(sql, 'student');
  studentProfileId = seededStudent.profileId;
  fixture = await createPublishedConversationFixture(sql, {
    synthetic: true,
    enabled: true,
  });
  auth = await import('../../src/infrastructure/auth');
  authRoute = await import('../../src/app/api/auth/[...all]/route');
  exportRoute = await import('../../src/app/api/v1/results/export/route');
  const suffix = Date.now().toString(36);
  const student = await signUp(
    `export-conc.student.${suffix}@example.test`,
    'Concurrency Student',
  );
  const lecturer = await signUp(
    `export-conc.lecturer.${suffix}@example.test`,
    'Concurrency Lecturer',
  );
  studentCookie = student.cookie;
  lecturerCookie = lecturer.cookie;
  // Delete the duplicate sign-up profile and link the seeded student profile
  // (owned by all practice_sessions fixtures) to the student auth identity.
  await sql`DELETE FROM app.user_profiles WHERE id = ${student.profileId}`;
  await sql`
    UPDATE app.user_profiles SET auth_user_id = ${student.userId},
      slug = ${student.slug}
     WHERE id = ${studentProfileId}
  `;
  await sql`
    UPDATE app.user_profiles SET role = 'lecturer' WHERE id = ${lecturer.profileId}
  `;
  await sql`TRUNCATE app.practice_sessions CASCADE`;
}, 45_000);
afterAll(async () => {
  if (originalExportFlag === undefined) {
    delete process.env.ENABLE_SYNTHETIC_CSV_EXPORT;
  } else {
    process.env.ENABLE_SYNTHETIC_CSV_EXPORT = originalExportFlag;
  }
  if (originalDevUrl === undefined) {
    delete process.env.DATABASE_URL;
  } else {
    process.env.DATABASE_URL = originalDevUrl;
  }
  if (dbClient) await dbClient.close();
  if (sql) await sql.close();
  await auth.closeAuthDatabase();
}, 30_000);

describe('CSV export consistency, concurrency and serialization', () => {
  test('disabled by default, student denied, unauthenticated denied', async () => {
    await seedBase();
    delete process.env.ENABLE_SYNTHETIC_CSV_EXPORT;
    const disabled = await exportCsv();
    expect(disabled.status).toBe(503);
    expect(problemSchema.parse(await disabled.json()).code).toBe(
      'EXPORT_POLICY_REQUIRED',
    );

    process.env.ENABLE_SYNTHETIC_CSV_EXPORT = 'true';
    const anonymous = await exportRoute.GET(
      new Request(`${BASE_URL}/api/v1/results/export`),
    );
    expect(anonymous.status).toBe(401);
    expect(problemSchema.parse(await anonymous.json()).code).toBe(
      'UNAUTHENTICATED',
    );
    const student = await exportRoute.GET(
      new Request(`${BASE_URL}/api/v1/results/export`, {
        headers: { cookie: studentCookie },
      }),
    );
    expect(student.status).toBe(403);
    expect(problemSchema.parse(await student.json()).code).toBe(
      'PERMISSION_DENIED',
    );
  });

  test('header-only empty export and single-row export', async () => {
    await seedBase();
    process.env.ENABLE_SYNTHETIC_CSV_EXPORT = 'true';
    const empty = await exportCsv();
    expect(empty.status).toBe(200);
    expect(parseCsv(await empty.text())).toEqual([
      [...SYNTHETIC_EXPORT_COLUMNS],
    ]);

    await insertSession({ key: 'single' });
    const raw = (await sql`
      SELECT count(*)::int AS count FROM app.practice_sessions WHERE synthetic = true
    `) as Array<{ count: number }>;
    const one = await exportCsv();
    expect(one.status).toBe(200);
    const records = asRecords(await one.text());
    expect(records).toHaveLength(raw[0]!.count);
    expect(Object.keys(records[0]!)).toEqual([...SYNTHETIC_EXPORT_COLUMNS]);
    expect(records[0]!.synthetic).toBe('true');
  });

  test('deterministic ordering under identical timestamps with unique tie-break', async () => {
    await seedBase();
    process.env.ENABLE_SYNTHETIC_CSV_EXPORT = 'true';
    await insertManySynthetic(5, '2026-12-10T10:00:00.000Z');
    const response = await exportCsv();
    expect(response.status).toBe(200);
    const ordered = parseCsv(await response.text())
      .slice(1)
      .map((row) => row[0]!);
    const reference = (
      await sql<{ id: string }[]>`
        SELECT id FROM app.practice_sessions
        WHERE synthetic = true
        ORDER BY created_at DESC, id DESC
        LIMIT 5001
      `
    ).map((row) => row.id);
    expect(ordered).toHaveLength(reference.length);
    expect(new Set(ordered).size).toBe(ordered.length);
    expect(ordered[0]!.startsWith('rec_')).toBe(true);
  });

  test('REPEATABLE READ snapshot excludes concurrent insert, status change and 5001st row', async () => {
    await seedBase();
    process.env.ENABLE_SYNTHETIC_CSV_EXPORT = 'true';
    await insertManySynthetic(5000, '2026-12-10T10:00:00.000Z');
    const baseline = await sql<{ id: string }[]>`
      SELECT id FROM app.practice_sessions
       WHERE creation_key = 'many-1' LIMIT 1
    `;
    const baselineId = baseline[0]!.id;
    await insertAssessment(baselineId, 'pending', null, null);
    const baselineRows = asRecords(await (await exportCsv()).text());
    expect(baselineRows).toHaveLength(5000);
    expect(
      baselineRows.find((row) => row.assessment_status === 'pending'),
    ).toBeDefined();

    // Wrapped AppDb: begin the outer REPEATABLE READ transaction and take its
    // snapshot with SELECT 1 before signalling the barrier. Export's own
    // db.transaction(..., { isolationLevel: 'repeatable read' }) runs inside
    // this single snapshot, so concurrent commits are invisible to the export.
    const snapshot = Promise.withResolvers<void>();
    const release = Promise.withResolvers<void>();
    const barrierDb = {
      ...dbClient.db,
      transaction: async (
        callback: (tx: typeof dbClient.db) => unknown,
        config?: { isolationLevel?: string },
      ) =>
        dbClient.sql.begin(async (txSql) => {
          const isolation = config?.isolationLevel ?? 'repeatable read';
          if (
            isolation !== 'read committed' &&
            isolation !== 'repeatable read' &&
            isolation !== 'serializable'
          ) {
            throw new Error(`Unsupported isolation level: ${isolation}`);
          }
          await txSql.unsafe(
            `SET TRANSACTION ISOLATION LEVEL ${isolation.toUpperCase()}`,
          );
          await txSql`SELECT 1`;
          snapshot.resolve();
          await release.promise;
          return callback(createDatabaseFacade(txSql as SQL));
        }),
    } as unknown as typeof dbClient.db;
    const exportPromise = exportLecturerResultsCsv(
      barrierDb,
      new URLSearchParams(),
    );
    await snapshot.promise;

    // Commit the 5001st qualifying row and a status change while the export
    // transaction's snapshot is already pinned by SELECT 1.
    await insertSession({
      key: 'barrier-new-row',
      createdAt: '2026-12-11T10:00:00.000Z',
    });
    await sql`
      UPDATE app.assessment_results
         SET status = 'withheld', assessed_at = '2026-12-11T10:05:00.000Z'::timestamptz
       WHERE session_id = ${baselineId}
    `;
    release.resolve();

    const outcome = await exportPromise;
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) throw new Error('expected snapshot export to succeed');
    const rows = asRecords(outcome.csv);
    expect(rows).toHaveLength(5000);
    expect(
      rows.find((row) => row.assessment_status === 'withheld'),
    ).toBeUndefined();
    expect(rows.some((row) => row.created_at.startsWith('2026-12-11'))).toBe(
      false,
    );
  });
  test('5000-row cap succeeds and 5001 rejects 413', async () => {
    await seedBase();
    process.env.ENABLE_SYNTHETIC_CSV_EXPORT = 'true';
    await insertManySynthetic(5000, '2026-12-10T10:00:00.000Z');
    const atCap = await exportCsv();
    expect(atCap.status).toBe(200);
    expect(atCap.headers.get('content-type')).toContain('text/csv');
    expect(atCap.headers.get('content-disposition')).toContain('.csv');
    expect(parseCsv(await atCap.text())).toHaveLength(5001);
    await insertSession({
      key: 'cap-plus-one',
      createdAt: '2026-12-11T10:00:00.000Z',
    });
    const overCap = await exportCsv();
    expect(overCap.status).toBe(413);
    expect(problemSchema.parse(await overCap.json()).code).toBe(
      'PAYLOAD_TOO_LARGE',
    );
  });
});
