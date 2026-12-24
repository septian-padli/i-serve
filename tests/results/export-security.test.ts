import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { SQL } from 'bun';
import { problemSchema } from '../../src/contracts/dto';
import { assertIsolatedTestDatabase } from '../../scripts/database/guard';
import { runMigrations } from '../../scripts/database/migrate';
import {
  createPublishedConversationFixture,
  type SealedConversationFixture,
} from '../conversation/helpers/sealed-fixture';
import { createPublishedActivityFixture } from '../activity/helpers/sealed-activity-fixture';
import { markFixtureAccountVerified } from '../auth/support/verified-accounts';
import { escapeCsvCell } from '../../src/features/results/lecturer-results';
import { createExportPseudonymizer } from '../../src/features/results/export-pseudonym';

const BASE_URL = 'http://localhost:3000';
const originalDevUrl = process.env.DATABASE_URL;
const originalExportFlag = process.env.ENABLE_SYNTHETIC_CSV_EXPORT;
const originalPrivacyFlag = process.env.ISERVE_PRIVACY_APPROVED;
const originalRealExportFlag = process.env.ENABLE_REAL_CSV_EXPORT;
const testUrl = process.env.TEST_DATABASE_URL;
if (!testUrl) throw new Error('TEST_DATABASE_URL is required');
if (!originalDevUrl) throw new Error('DATABASE_URL is required');
assertIsolatedTestDatabase(testUrl, originalDevUrl);
process.env.DATABASE_URL = testUrl;

let sql: SQL;
let auth: typeof import('../../src/infrastructure/auth');
let authRoute: typeof import('../../src/app/api/auth/[...all]/route');
let exportRoute: typeof import('../../src/app/api/v1/results/export/route');
let studentCookie = '';
let studentSlug = '';
let studentProfileId = '';
let lecturerCookie = '';

let zeroSlug = '';
let pendingSlug = '';
let realSlug = '';

function cookieHeader(response: Response): string {
  return response.headers
    .getSetCookie()
    .map((value) => value.split(';', 1)[0])
    .filter(Boolean)
    .join('; ');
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
  expect(response.status).toBe(200);
  const body = (await response.json()) as { user: { id: string } };
  const [profile] = (await sql`
    SELECT id, slug FROM app.user_profiles WHERE auth_user_id = ${body.user.id}
  `) as Array<{ id: string; slug: string }>;
  await markFixtureAccountVerified(auth.getAuthDb(), email);
  const signIn = await authRoute.POST(
    new Request(`${BASE_URL}/api/auth/sign-in/email`, {
      method: 'POST',
      headers: { origin: BASE_URL, 'content-type': 'application/json' },
      body: JSON.stringify({
        email,
        password: 'Correct-Horse-Battery-9',
      }),
    }),
  );
  expect(signIn.status).toBe(200);
  return {
    cookie: cookieHeader(signIn),
    profileId: profile.id,
    userSlug: profile.slug,
  };
}

/** Minimal RFC 4180 reader used to prove serialization round-trips. */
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

async function insertSession(input: {
  synthetic: boolean;
  createdAt: string;
  creationKey: string;
}) {
  const fixture = await getFixture();
  const slug = `ses-export-${input.creationKey}-${crypto.randomUUID().replaceAll('-', '')}`;
  return sql.begin(async (tx) => {
    const [row] = await tx<{ id: string }[]>`
      INSERT INTO app.practice_sessions (
        student_id, slug, unit_version_id, scenario_version_id,
        activity_configuration_version_id, activity_type,
        ai_configuration_version_id, creation_key, interaction_status,
        end_reason, started_at, ended_at, last_activity_at, synthetic,
        created_at, updated_at
      )
      VALUES (
        ${studentProfileId}, ${slug}, ${fixture.unitVersionId},
        ${fixture.scenarioVersionId}, ${fixture.configurationVersionId},
        'conversation', ${fixture.aiConfigurationVersionId},
        ${input.creationKey}, 'finished', 'manual_finish',
        ${input.createdAt}::timestamptz,
        ${input.createdAt}::timestamptz + interval '1 second',
        ${input.createdAt}::timestamptz + interval '1 second',
        ${input.synthetic},
        ${input.createdAt}::timestamptz,
        ${input.createdAt}::timestamptz + interval '1 second'
      )
      RETURNING id
    `;
    await tx`
      INSERT INTO app.conversation_sessions (session_id) VALUES (${row.id})
    `;
    return { id: row.id, slug };
  });
}

let cachedFixture: SealedConversationFixture | null = null;
async function getFixture() {
  cachedFixture ??= await createPublishedConversationFixture(sql, {
    synthetic: true,
    enabled: true,
  });
  return cachedFixture;
}

async function insertAssessment(sessionId: string, finalScore: string) {
  const fixture = await getFixture();
  await sql`
    INSERT INTO app.assessment_results (
      session_id, rubric_version_id, ai_configuration_version_id,
      status, final_score, weighted_mean, cefr_level, feedback_status,
      score_schema_version, assessed_at
    )
    VALUES (
      ${sessionId}, ${fixture.rubricVersionId},
      ${fixture.aiConfigurationVersionId}, 'completed', ${finalScore},
      NULL, NULL, 'pending', 1, now()
    )
  `;
}

async function exportCsv(query = '') {
  return exportRoute.GET(
    new Request(`${BASE_URL}/api/v1/results/export${query}`, {
      headers: { cookie: lecturerCookie },
    }),
  );
}

beforeAll(async () => {
  sql = new SQL(testUrl, { max: 2 });
  await sql`DROP SCHEMA IF EXISTS app CASCADE`;
  await sql`DROP SCHEMA IF EXISTS drizzle CASCADE`;
  await sql`DROP SCHEMA IF EXISTS pgboss CASCADE`;
  await runMigrations(testUrl);
  auth = await import('../../src/infrastructure/auth');
  authRoute = await import('../../src/app/api/auth/[...all]/route');
  exportRoute = await import('../../src/app/api/v1/results/export/route');

  const suffix = Date.now().toString(36);
  const student = await signUp(
    `export.student.${suffix}@example.test`,
    'Export Student',
  );
  studentCookie = student.cookie;
  studentProfileId = student.profileId;
  studentSlug = student.userSlug;

  const lecturer = await signUp(
    `export.lecturer.${suffix}@example.test`,
    'Export Lecturer',
  );
  lecturerCookie = lecturer.cookie;
  await sql`
    UPDATE app.user_profiles SET role = 'lecturer' WHERE id = ${lecturer.profileId}
  `;

  const fixture = await getFixture();
  await createPublishedActivityFixture(sql, {
    questionCount: 5,
    lecturerProfileId: lecturer.profileId,
  });
  expect(fixture.unitSlug).toContain('synthetic');

  const zero = await insertSession({
    synthetic: true,
    createdAt: '2026-12-10T10:00:00.000Z',
    creationKey: 'zero',
  });
  zeroSlug = zero.slug;
  await insertAssessment(zero.id, '0');

  const pending = await insertSession({
    synthetic: true,
    createdAt: '2026-12-10T12:00:00.000Z',
    creationKey: 'pending',
  });
  pendingSlug = pending.slug;

  const real = await insertSession({
    synthetic: false,
    createdAt: '2026-12-10T11:00:00.000Z',
    creationKey: 'real',
  });
  realSlug = real.slug;
  await insertAssessment(real.id, '99');
}, 30_000);

afterAll(async () => {
  delete process.env.ENABLE_SYNTHETIC_CSV_EXPORT;
  restoreEnv('ISERVE_PRIVACY_APPROVED', originalPrivacyFlag);
  restoreEnv('ENABLE_REAL_CSV_EXPORT', originalRealExportFlag);
  if (originalExportFlag === undefined) {
    delete process.env.ENABLE_SYNTHETIC_CSV_EXPORT;
  } else {
    process.env.ENABLE_SYNTHETIC_CSV_EXPORT = originalExportFlag;
  }
  if (auth) await auth.closeAuth();
  if (sql) await sql.close();
  process.env.DATABASE_URL = originalDevUrl;
}, 30_000);

function restoreEnv(key: string, value: string | undefined) {
  if (value === undefined) delete process.env[key];
  else process.env[key] = value;
}

describe('CSV serialization hardening', () => {
  test('round-trips dangerous values through a real CSV parser', () => {
    const cases = [
      '=SUM(A1:A2)',
      '+cmd',
      '-2+3',
      '@import',
      '\t=1+1',
      '\r=1+1',
      '\n=1+1',
      '  =1+1',
      '\u0000=1+1',
      '\ufeff=1+1',
      'safe,with,commas',
      'quote "inside"',
      'multi\nline',
      'Ünïcode café',
      '',
    ];
    const serialized = cases.map(escapeCsvCell).join('\r\n');
    const parsed = parseCsv(serialized).map((row) => row[0]);
    for (const [index, value] of cases.entries()) {
      const dangerous =
        /^[\s\u0000-\u001f\u007f-\u009f\ufeff]/.test(value) ||
        /^[=+\-@]/.test(value);
      expect(parsed[index]).toBe(dangerous ? `'${value}` : value);
    }
    expect(escapeCsvCell(null)).toBe('""');
    expect(escapeCsvCell(undefined)).toBe('""');
    expect(escapeCsvCell(0)).toBe('"0"');
  });

  test('pseudonym references are keyed, scoped and opaque', () => {
    const keyA = new Uint8Array(32).fill(7);
    const keyB = new Uint8Array(32).fill(8);
    const a = createExportPseudonymizer(keyA);
    const b = createExportPseudonymizer(keyB);
    const refA = a.participantReference(studentProfileId);
    expect(refA).toMatch(/^prt_[0-9a-f]{24}$/);
    expect(a.participantReference(studentProfileId)).toBe(refA);
    expect(b.participantReference(studentProfileId)).not.toBe(refA);
    expect(refA).not.toContain(studentProfileId);
    expect(refA).not.toContain(studentSlug);
    expect(() => a.participantReference('')).toThrow();
    const recordRef = a.recordReference(zeroSlug);
    expect(recordRef).toMatch(/^rec_[0-9a-f]{24}$/);
    expect(a.recordReference(zeroSlug)).toBe(recordRef);
    expect(b.recordReference(zeroSlug)).not.toBe(recordRef);
    expect(recordRef).not.toContain(zeroSlug);
    expect(a.recordReference(zeroSlug)).not.toBe(
      a.participantReference(zeroSlug),
    );
    expect(() => a.recordReference('')).toThrow();
    expect(() => createExportPseudonymizer(new Uint8Array(8))).toThrow();
  });
});

describe('B10 synthetic-only export policy', () => {
  test('fails closed by default and for out-of-policy env flags', async () => {
    delete process.env.ENABLE_SYNTHETIC_CSV_EXPORT;
    process.env.ISERVE_PRIVACY_APPROVED = 'true';
    process.env.ENABLE_REAL_CSV_EXPORT = 'true';
    const blocked = await exportCsv();
    expect(blocked.status).toBe(503);
    const problem = problemSchema.parse(await blocked.json());
    expect(problem.code).toBe('EXPORT_POLICY_REQUIRED');
  });

  test('rejects unauthenticated and Student roles', async () => {
    const unauth = await exportRoute.GET(
      new Request(`${BASE_URL}/api/v1/results/export`),
    );
    expect(unauth.status).toBe(401);
    const student = await exportRoute.GET(
      new Request(`${BASE_URL}/api/v1/results/export`, {
        headers: { cookie: studentCookie },
      }),
    );
    expect(student.status).toBe(403);
  });

  test('exports synthetic-only records with the minimized allowlist', async () => {
    process.env.ENABLE_SYNTHETIC_CSV_EXPORT = 'true';
    const response = await exportCsv();
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toContain('text/csv');
    expect(response.headers.get('content-disposition')).toBe(
      'attachment; filename="i-serve-synthetic-results.csv"',
    );
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(response.headers.get('x-content-type-options')).toBe('nosniff');
    expect(response.headers.get('x-request-id')).toBeTruthy();
    const body = await response.text();
    const rows = parseCsv(body);
    const header = rows[0];
    expect(header).toEqual([
      'record_id',
      'participant_ref',
      'unit_slug',
      'unit_version',
      'scenario_slug',
      'scenario_version',
      'configuration_version',
      'activity_type',
      'interaction_status',
      'end_reason',
      'assessment_status',
      'final_score',
      'rubric_key',
      'rubric_version',
      'formula_key',
      'score_min',
      'score_max',
      'synthetic',
      'created_at',
      'assessed_at',
    ]);
    const records = rows
      .slice(1)
      .map((row) =>
        Object.fromEntries(header.map((key, index) => [key, row[index]])),
      );
    expect(records).toHaveLength(2);
    const recordIds = records.map((row) => row.record_id);
    expect(new Set(recordIds).size).toBe(records.length);
    expect(
      records.every((row) => /^rec_[0-9a-f]{24}$/.test(row.record_id)),
    ).toBe(true);
    expect(records.some((row) => row.record_id === zeroSlug)).toBe(false);
    expect(records.some((row) => row.record_id === pendingSlug)).toBe(false);
    expect(records.some((row) => row.record_id === realSlug)).toBe(false);
    expect(
      records.find((row) => row.final_score === '0')?.assessment_status,
    ).toBe('completed');
    const pendingRecord = records.find((row) => row.final_score === '');
    expect(pendingRecord?.assessment_status).toBe('');
    expect(pendingRecord?.assessed_at).toBe('');
    for (const row of records) {
      expect(row.synthetic).toBe('true');
      expect(row.participant_ref).toMatch(/^prt_[0-9a-f]{24}$/);
    }
    expect(body).not.toContain(zeroSlug);
    expect(body).not.toContain(pendingSlug);
    expect(body).not.toContain(realSlug);
    expect(body).not.toContain(studentSlug);
    expect(body).not.toContain('Export Student');
    expect(body).not.toContain('export.student.');
    expect(body).not.toContain('student_slug');
    expect(body).not.toContain('student_name');
    expect(body).not.toContain('feedback');
    expect(body).not.toContain('audio');
  });

  test('filters cannot broaden the synthetic scope and date boundaries stay [from,to)', async () => {
    process.env.ENABLE_SYNTHETIC_CSV_EXPORT = 'true';
    const narrowed = await exportCsv(
      '?from=2026-12-10T10:00:00.000Z&to=2026-12-10T12:00:00.000Z',
    );
    expect(narrowed.status).toBe(200);
    const narrowedRows = parseCsv(await narrowed.text());
    expect(narrowedRows).toHaveLength(2);
    const narrowedRecord = Object.fromEntries(
      narrowedRows[0].map((key, index) => [key, narrowedRows[1][index]]),
    );
    expect(narrowedRecord.record_id).toMatch(/^rec_[0-9a-f]{24}$/);
    expect(narrowedRecord.record_id).not.toBe(zeroSlug);
    expect(narrowedRecord.final_score).toBe('0');
    expect(narrowedRecord.created_at).toBe('2026-12-10T10:00:00.000Z');

    const byStudent = await exportCsv(`?studentSlug=${studentSlug}`);
    expect(byStudent.status).toBe(200);
    const byStudentBody = await byStudent.text();
    const byStudentRows = parseCsv(byStudentBody);
    expect(byStudentRows).toHaveLength(3);
    expect(
      byStudentRows.slice(1).every((row) => /^rec_[0-9a-f]{24}$/.test(row[0])),
    ).toBe(true);
    expect(byStudentRows.slice(1).some((row) => row[0] === realSlug)).toBe(
      false,
    );
    expect(byStudentBody).not.toContain(realSlug);

    const unrelatedActivity = await exportCsv('?activityType=vocab_focus');
    expect(unrelatedActivity.status).toBe(200);
    expect(parseCsv(await unrelatedActivity.text())).toHaveLength(1);
  });

  test('returns a header-only CSV for an empty filtered dataset', async () => {
    process.env.ENABLE_SYNTHETIC_CSV_EXPORT = 'true';
    const response = await exportCsv('?unitSlug=no-matching-unit');
    expect(response.status).toBe(200);
    const rows = parseCsv(await response.text());
    expect(rows).toHaveLength(1);
    expect(rows[0]).toHaveLength(20);

    const single = await exportCsv(
      '?from=2026-12-10T11:30:00.000Z&to=2026-12-10T12:30:00.000Z',
    );
    expect(single.status).toBe(200);
    const singleRows = parseCsv(await single.text());
    expect(singleRows).toHaveLength(2);
    const record = Object.fromEntries(
      singleRows[0]!.map((key, index) => [key, singleRows[1]![index]]),
    );
    expect(record.assessment_status).toBe('');
    expect(record.final_score).toBe('');
    expect(record.record_id).toMatch(/^rec_[0-9a-f]{24}$/);
  });

  test('allows exactly 5000 rows and rejects 5001 without silent truncation', async () => {
    process.env.ENABLE_SYNTHETIC_CSV_EXPORT = 'true';
    const fixture = await getFixture();
    const insertBulk = async (count: number, start: number) => {
      await sql.begin(async (tx) => {
        await tx`
          INSERT INTO app.practice_sessions (
            student_id, slug, unit_version_id, scenario_version_id,
            activity_configuration_version_id, activity_type,
            ai_configuration_version_id, creation_key, interaction_status,
            synthetic, created_at, updated_at
          )
          SELECT
            ${studentProfileId},
            'ses-bulk-' || lpad(i::text, 6, '0') || '-' || md5(i::text || random()::text),
            ${fixture.unitVersionId}, ${fixture.scenarioVersionId},
            ${fixture.configurationVersionId}, 'conversation',
            ${fixture.aiConfigurationVersionId}, 'bulk-' || i,
            'created', true, now(), now()
          FROM generate_series(${start}, ${start + count - 1}) AS series(i)
        `;
        await tx`
          INSERT INTO app.conversation_sessions (session_id)
          SELECT id FROM app.practice_sessions
           WHERE creation_key LIKE 'bulk-%'
          ON CONFLICT DO NOTHING
        `;
      });
    };
    // Two synthetic sessions exist from beforeAll: fill to exactly the cap.
    await insertBulk(4998, 1);
    const atCap = await exportCsv();
    expect(atCap.status).toBe(200);
    const rowsAtCap = parseCsv(await atCap.text());
    expect(rowsAtCap).toHaveLength(5001);

    await insertBulk(1, 4999);
    const overCap = await exportCsv();
    expect(overCap.status).toBe(413);
    const problem = problemSchema.parse(await overCap.json());
    expect(problem.code).toBe('PAYLOAD_TOO_LARGE');
  }, 60_000);
});
