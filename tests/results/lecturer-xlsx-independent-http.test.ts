/**
 * D's independent end-to-end HTTP acceptance for Lecturer XLSX export.
 *
 * Exercises the real route modules (real renderer + real database) rather than
 * an injected fake renderer, seeds its own fixtures, and parses responses with
 * D's independent XLSX reader.
 */
import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { SQL } from 'bun';
import { assertIsolatedTestDatabase } from '../../scripts/database/guard';
import { runMigrations } from '../../scripts/database/migrate';
import {
  createDatabaseClient,
  type DatabaseClient,
} from '../../src/infrastructure/database/client';
import { problemSchema } from '../../src/contracts/dto';
import {
  LECTURER_XLSX_BULK_SHEET_NAMES,
  LECTURER_XLSX_MIME,
  expectedLecturerXlsxSheetNames,
} from '../../src/features/results/lecturer-xlsx-types';
import { createProfile, newSessionSlug } from '../database/helpers';
import { markFixtureAccountVerified } from '../auth/support/verified-accounts';
import {
  createPublishedConversationFixture,
  type SealedConversationFixture,
} from '../conversation/helpers/sealed-fixture';
import {
  createPublishedActivityFixture,
  type SealedActivityFixture,
} from '../activity/helpers/sealed-activity-fixture';
import {
  createPublishedVocabFixture,
  type SealedVocabFixture,
} from '../vocab-focus/helpers/sealed-vocab-fixture';
import {
  excelSerialToIsoDate,
  findFormulaAndHyperlinkCells,
  listPackagePaths,
  parseWorkbook,
  unzipPackage,
  type ParsedWorkbook,
} from './helpers/xlsx-reader';

const BASE_URL = 'http://localhost:3000';
const originalDevUrl = process.env.DATABASE_URL;
const testUrl = process.env.TEST_DATABASE_URL;
if (!testUrl) throw new Error('TEST_DATABASE_URL is required');
if (!originalDevUrl) throw new Error('DATABASE_URL is required');
assertIsolatedTestDatabase(testUrl, originalDevUrl);
process.env.DATABASE_URL = testUrl;

let sql: SQL;
let dbClient: DatabaseClient;
let auth: typeof import('../../src/infrastructure/auth');
let authRoute: typeof import('../../src/app/api/auth/[...all]/route');
let bulkRoute: typeof import('../../src/app/api/v1/results/export/xlsx/route');
let detailRoute: typeof import('../../src/app/api/v1/results/[sessionSlug]/export/xlsx/route');
let csvRoute: typeof import('../../src/app/api/v1/results/export/route');

let qaLecturerId = '';
let qaLecturerCookie = '';
let otherLecturerId = '';
let otherLecturerCookie = '';
let localeLecturerId = '';
let localeLecturerCookie = '';
let studentId = '';
let studentCookie = '';
let studentName = '';
let withdrawnStudentId = '';
let studentSlug = '';

let conversationFixture: SealedConversationFixture;
let activityFixture: SealedActivityFixture;
let vocabFixture: SealedVocabFixture;

interface InsertedSession {
  id: string;
  slug: string;
  createdAt: string;
}

const sequence = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;

function cookieHeader(response: Response): string {
  const values =
    typeof response.headers.getSetCookie === 'function'
      ? response.headers.getSetCookie()
      : [];
  return (
    values
      .map((value) => value.split(';', 1)[0])
      .filter(Boolean)
      .join('; ') ||
    (response.headers.get('set-cookie') ?? '').split(';', 1)[0]!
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
    slug: profile.slug,
  };
}

async function insertSession(input: {
  studentId: string;
  fixture: {
    unitVersionId: string;
    scenarioVersionId: string;
    configurationVersionId: string;
    aiConfigurationVersionId: string;
  };
  activityType: 'conversation' | 'activity' | 'vocab_focus';
  synthetic: boolean;
  createdAt: string;
  interactionStatus?: string;
}): Promise<InsertedSession> {
  const slug = newSessionSlug();
  const interactionStatus = input.interactionStatus ?? 'finished';
  return sql.begin(async (tx) => {
    const [row] = (await tx`
      INSERT INTO app.practice_sessions (
        student_id, slug, unit_version_id, scenario_version_id,
        activity_configuration_version_id, activity_type,
        ai_configuration_version_id, creation_key, interaction_status,
        end_reason, started_at, ended_at, synthetic, created_at, updated_at
      )
      VALUES (
        ${input.studentId}, ${slug}, ${input.fixture.unitVersionId},
        ${input.fixture.scenarioVersionId},
        ${input.fixture.configurationVersionId}, ${input.activityType},
        ${input.fixture.aiConfigurationVersionId},
        ${`d-xlsx-${crypto.randomUUID()}`}, ${interactionStatus},
        ${interactionStatus === 'finished' ? 'manual_finish' : null},
        ${input.createdAt}::timestamptz,
        ${input.createdAt}::timestamptz + interval '125 seconds',
        ${input.synthetic}, ${input.createdAt}::timestamptz,
        ${input.createdAt}::timestamptz + interval '125 seconds'
      )
      RETURNING id
    `) as Array<{ id: string }>;
    if (input.activityType === 'conversation') {
      await tx`INSERT INTO app.conversation_sessions (session_id) VALUES (${row.id})`;
    } else if (input.activityType === 'activity') {
      await tx`
        INSERT INTO app.activity_sessions (
          session_id, configuration_version_id, selection_completed_at
        )
        VALUES (${row.id}, ${input.fixture.configurationVersionId}, ${input.createdAt}::timestamptz)
      `;
    } else {
      await tx`
        INSERT INTO app.vocab_sessions (
          session_id, configuration_version_id, target_item_count
        )
        VALUES (${row.id}, ${input.fixture.configurationVersionId}, 2)
      `;
    }
    return { id: row.id, slug, createdAt: input.createdAt };
  });
}

async function insertCompletedAssessment(
  sessionId: string,
  fixture: { rubricVersionId: string; aiConfigurationVersionId: string },
  input: {
    finalScore: string;
    cefrLevel?: string | null;
    feedback: string;
    feedbackLanguage?: string;
    scoreDetails?: unknown;
  },
) {
  const [row] = (await sql`
    INSERT INTO app.assessment_results (
      session_id, rubric_version_id, ai_configuration_version_id,
      status, final_score, weighted_mean, cefr_level, feedback_status,
      feedback, feedback_language, feedback_at, score_details,
      score_schema_version, assessed_at
    )
    VALUES (
      ${sessionId}, ${fixture.rubricVersionId},
      ${fixture.aiConfigurationVersionId}, 'completed',
      ${input.finalScore}, ${input.finalScore}, ${input.cefrLevel ?? null},
      'completed', ${input.feedback}, ${input.feedbackLanguage ?? 'en'}, now(),
      ${input.scoreDetails ?? null}::jsonb, 1, now()
    )
    RETURNING id
  `) as Array<{ id: string }>;
  return row.id;
}

function bulkRequest(query = '', cookie = qaLecturerCookie): Request {
  const ownSearch = `search=${encodeURIComponent(sequence)}`;
  const scoped =
    query.includes('search=') || query.includes('unitSlug=')
      ? query
      : `${query ? `${query}${query.includes('?') ? '&' : '?'}` : '?'}${ownSearch}`;
  return new Request(`${BASE_URL}/api/v1/results/export/xlsx${scoped}`, {
    headers: cookie ? { cookie } : {},
  });
}
function detailRequest(slug: string, cookie = qaLecturerCookie): Request {
  return new Request(`${BASE_URL}/api/v1/results/${slug}/export/xlsx`, {
    headers: cookie ? { cookie } : {},
  });
}
async function callDetail(slug: string, cookie = qaLecturerCookie) {
  return detailRoute.GET(detailRequest(slug, cookie), {
    params: Promise.resolve({ sessionSlug: slug }),
  });
}

async function parseXlsx(response: Response) {
  const bytes = new Uint8Array(await response.arrayBuffer());
  const pkg = unzipPackage(bytes);
  const parsed = parseWorkbook(bytes);
  return { bytes, pkg, parsed };
}
function sheet(parsed: ParsedWorkbook, name: string) {
  const found = parsed.sheets.find((candidate) => candidate.name === name);
  if (!found) throw new Error(`Missing sheet ${name}`);
  return found;
}
function sheetText(parsed: ParsedWorkbook, name: string): string {
  return sheet(parsed, name)
    .rows.flatMap((row) => row.map((value) => value ?? ''))
    .join(' | ');
}

const sessions: Record<
  'conversation' | 'activity' | 'vocab' | 'withdrawn' | 'real',
  InsertedSession
> = {} as typeof sessions;
const savedEnv: Record<string, string | undefined> = {};
function setQaEnv(overrides: Record<string, string | undefined> = {}) {
  const values: Record<string, string | undefined> = {
    ENABLE_LECTURER_XLSX_QA_EXPORT: 'true',
    LECTURER_XLSX_QA_EXPORT_PROFILE_IDS: `${qaLecturerId},${localeLecturerId}`,
    LECTURER_XLSX_RELEASE_STUDENT_NAME: 'true',
    LECTURER_XLSX_RELEASE_QUESTION_TEXT: 'true',
    ...overrides,
  };
  for (const [key, value] of Object.entries(values)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
}

beforeAll(async () => {
  for (const key of [
    'ENABLE_LECTURER_XLSX_QA_EXPORT',
    'LECTURER_XLSX_QA_EXPORT_PROFILE_IDS',
    'LECTURER_XLSX_RELEASE_STUDENT_NAME',
    'LECTURER_XLSX_RELEASE_QUESTION_TEXT',
    'ENABLE_SYNTHETIC_CSV_EXPORT',
  ]) {
    savedEnv[key] = process.env[key];
    delete process.env[key];
  }
  await runMigrations(testUrl);
  sql = new SQL(testUrl, { max: 2 });
  dbClient = createDatabaseClient(testUrl, { max: 2 });
  auth = await import('../../src/infrastructure/auth');
  authRoute = await import('../../src/app/api/auth/[...all]/route');
  bulkRoute = await import('../../src/app/api/v1/results/export/xlsx/route');
  detailRoute =
    await import('../../src/app/api/v1/results/[sessionSlug]/export/xlsx/route');
  csvRoute = await import('../../src/app/api/v1/results/export/route');

  const student = await createProfile(sql, 'student');
  studentId = student.profileId;
  studentName = `[SYNTHETIC] D Export Student ${sequence}`;
  await sql`UPDATE app.users SET name = ${studentName} WHERE id = ${student.authUserId}`;
  const [studentRow] = (await sql`
    SELECT slug FROM app.user_profiles WHERE id = ${studentId}
  `) as Array<{ slug: string }>;
  studentSlug = studentRow.slug;

  const withdrawn = await createProfile(sql, 'student');
  withdrawnStudentId = withdrawn.profileId;
  await sql`
    INSERT INTO app.research_consents (
      subject_profile_id, policy_version, scope, decision, recorded_by
    )
    VALUES (${withdrawnStudentId}, 'v1', 'protected_processing', 'withdrawn', 'xlsx-d-test')
  `;

  const qa = await signUp(
    `xlsx-d-qa.${sequence}@example.test`,
    'QA Export Lecturer',
  );
  qaLecturerId = qa.profileId;
  qaLecturerCookie = qa.cookie;
  await sql`UPDATE app.user_profiles SET role = 'lecturer' WHERE id = ${qaLecturerId}`;

  const locale = await signUp(
    `xlsx-d-id.${sequence}@example.test`,
    'Locale Export Lecturer',
  );
  localeLecturerId = locale.profileId;
  localeLecturerCookie = locale.cookie;
  await sql`
    UPDATE app.user_profiles
       SET role = 'lecturer', preferred_locale = 'id'
     WHERE id = ${localeLecturerId}
  `;

  const other = await signUp(
    `xlsx-d-other.${sequence}@example.test`,
    'Other Lecturer',
  );
  otherLecturerId = other.profileId;
  otherLecturerCookie = other.cookie;
  await sql`UPDATE app.user_profiles SET role = 'lecturer' WHERE id = ${otherLecturerId}`;

  const studentAuth = await signUp(
    `xlsx-d-student.${sequence}@example.test`,
    'Student Caller',
  );
  studentCookie = studentAuth.cookie;

  conversationFixture = await createPublishedConversationFixture(sql, {
    synthetic: true,
    enabled: true,
  });
  activityFixture = await createPublishedActivityFixture(sql, {
    questionCount: 5,
    lecturerProfileId: qaLecturerId,
    questionTexts: [
      '[SYNTHETIC] The guest wants a quiet room.',
      '[SYNTHETIC] The guest asks for breakfast at six.',
      '[SYNTHETIC] The pool closes at nine.',
      '[SYNTHETIC] @SUM(1,2)',
      '[SYNTHETIC] The guest requests a late checkout.',
    ],
    questionTypes: [
      'true_false',
      'true_false',
      'true_false',
      'true_false',
      'true_false',
    ],
    referenceAnswers: ['true', 'false', 'false', 'true', 'false'],
    questionBankMode: 'categorized',
  });
  vocabFixture = await createPublishedVocabFixture(sql, {
    referenceCount: 2,
    itemCount: 2,
    referenceAudioEnabled: false,
    withAudioAssets: false,
    lecturerProfileId: qaLecturerId,
  });

  // Conversation session with original feedback, dimensions and speech rows.
  sessions.conversation = await insertSession({
    studentId,
    fixture: conversationFixture,
    activityType: 'conversation',
    synthetic: true,
    createdAt: '2026-12-01T01:00:00.000Z',
  });
  const convResult = await insertCompletedAssessment(
    sessions.conversation.id,
    conversationFixture,
    {
      finalScore: '80.50',
      cefrLevel: 'B1',
      feedback: 'Clear greeting. "Good morning" delivered naturally.',
    },
  );
  const criteria = (await sql`
    SELECT id, criterion_key, label, weight
      FROM app.rubric_criteria
     WHERE rubric_version_id = ${conversationFixture.rubricVersionId}
     ORDER BY position
     LIMIT 2
  `) as Array<{ id: string; criterion_key: string; weight: string }>;
  await sql`
    INSERT INTO app.assessment_dimension_results (
      result_id, rubric_version_id, criterion_id, evidence_status,
      rating, weighted_score, feedback, schema_version
    )
    VALUES (
      ${convResult}, ${conversationFixture.rubricVersionId},
      ${criteria[0]!.id}, 'rated', 4, 2.0, 'Warm opening.', 1
    )
  `;
  await sql`
    INSERT INTO app.assessment_dimension_results (
      result_id, rubric_version_id, criterion_id, evidence_status,
      rating, weighted_score, feedback, schema_version
    )
    VALUES (
      ${convResult}, ${conversationFixture.rubricVersionId},
      ${criteria[1]!.id}, 'ne', NULL, NULL, NULL, 1
    )
  `;
  await sql`
    INSERT INTO app.speech_assessments (
      conversation_session_id, ai_configuration_version_id, segment_no,
      request_key, status, locale, assessment_mode, accuracy_score,
      fluency_score, completeness_score, prosody_score, pronunciation_score,
      assessed_at, schema_version
    )
    VALUES (
      ${sessions.conversation.id}, ${conversationFixture.aiConfigurationVersionId}, 1,
      ${`req-${crypto.randomUUID()}`}, 'valid', 'en-US', 'scripted',
      85.5, 80, 90, 75, 82.5, now(), 1
    )
  `;

  // Catch the Point session with zero score (zero must be preserved).
  sessions.activity = await insertSession({
    studentId,
    fixture: activityFixture,
    activityType: 'activity',
    synthetic: true,
    createdAt: '2026-12-02T02:00:00.000Z',
    interactionStatus: 'created',
  });
  const actResult = await insertCompletedAssessment(
    sessions.activity.id,
    activityFixture,
    {
      finalScore: '0',
      cefrLevel: 'A1',
      feedback: 'No correct Boolean answers yet.',
      feedbackLanguage: 'id',
      scoreDetails: {
        comprehension: {
          items: [
            { position: 1, state: 'correct' },
            { position: 2, state: 'incorrect' },
          ],
        },
      },
    },
  );
  await sql`
    INSERT INTO app.assessment_dimension_results (
      result_id, rubric_version_id, criterion_id, evidence_status,
      rating, weighted_score, feedback, schema_version
    )
    SELECT ${actResult}, ${activityFixture.rubricVersionId}, id, 'rated', 3, 1.5, 'Dimension note.', 1
      FROM app.rubric_criteria
     WHERE rubric_version_id = ${activityFixture.rubricVersionId}
     ORDER BY position
     LIMIT 1
  `;
  const actQuestions = (await sql`
    SELECT id, position FROM app.activity_questions
     WHERE configuration_version_id = ${activityFixture.configurationVersionId}
     ORDER BY position
  `) as Array<{ id: string; position: number }>;
  const slots: Array<{ id: string; position: number }> = [];
  for (const question of actQuestions) {
    const [slotRow] = (await sql`
      INSERT INTO app.activity_session_questions (
        session_id, configuration_version_id, question_id, position
      )
      VALUES (
        ${sessions.activity.id}, ${activityFixture.configurationVersionId},
        ${question.id}, ${question.position}
      )
      RETURNING id
    `) as Array<{ id: string }>;
    slots.push({ id: slotRow.id, position: question.position });
  }
  const [acceptedAudio] = (await sql`
    INSERT INTO app.activity_answers (
      session_question_id, submission_key, submission_no, status, answer_type,
      boolean_value, submitted_at, accepted_at
    )
    VALUES (
      ${slots[0]!.id}, ${`sub-${crypto.randomUUID()}`}, 1, 'accepted', 'boolean',
      true, now(), now()
    )
    RETURNING id
  `) as Array<{ id: string }>;
  await sql`
    INSERT INTO app.activity_answers (
      session_question_id, submission_key, submission_no, status, answer_type,
      boolean_value, submitted_at, accepted_at
    )
    VALUES (
      ${slots[1]!.id}, ${`sub-${crypto.randomUUID()}`}, 1, 'accepted', 'audio',
      NULL, now(), now()
    )
  `;
  await sql`
    INSERT INTO app.speech_assessments (
      activity_answer_id, ai_configuration_version_id, segment_no,
      request_key, status, locale, assessment_mode, accuracy_score,
      fluency_score, completeness_score, prosody_score, pronunciation_score,
      assessed_at, schema_version
    )
    VALUES (
      ${acceptedAudio.id}, ${activityFixture.aiConfigurationVersionId}, 1,
      ${`req-${crypto.randomUUID()}`}, 'valid', 'en-GB', 'scripted',
      70, 72, 68, 69, 71.25, now(), 1
    )
  `;
  await sql`
    UPDATE app.practice_sessions
       SET interaction_status = 'active',
           started_at = '2026-12-02T02:00:00.000Z'::timestamptz
     WHERE id = ${sessions.activity.id}
  `;

  // Language Boost session.
  sessions.vocab = await insertSession({
    studentId,
    fixture: vocabFixture,
    activityType: 'vocab_focus',
    synthetic: true,
    createdAt: '2026-12-03T03:00:00.000Z',
  });
  await insertCompletedAssessment(sessions.vocab.id, vocabFixture, {
    finalScore: '100.00',
    cefrLevel: 'A2',
    feedback: 'All chosen words pronounced accurately.',
  });
  const refs = (await sql`
    SELECT id FROM app.vocab_references
     WHERE configuration_version_id = ${vocabFixture.configurationVersionId}
     ORDER BY position LIMIT 2
  `) as Array<{ id: string }>;
  const itemRows: Array<{ id: string }> = [];
  for (const [index, ref] of refs.entries()) {
    const [item] = (await sql`
      INSERT INTO app.vocab_session_items (
        session_id, configuration_version_id, reference_id, position
      )
      VALUES (${sessions.vocab.id}, ${vocabFixture.configurationVersionId}, ${ref.id}, ${index + 1})
      RETURNING id
    `) as Array<{ id: string }>;
    itemRows.push(item);
  }
  const [assessedAttempt] = (await sql`
    INSERT INTO app.vocab_item_attempts (
      item_id, submission_key, submission_no, academic_attempt_no, status,
      item_score, meets_threshold, feedback, submitted_at, assessed_at
    )
    VALUES (
      ${itemRows[0]!.id}, ${`sub-${crypto.randomUUID()}`}, 1, 1,
      'assessed', '95.00', true, 'Clear pronunciation.',
      now() - interval '10 seconds', now() - interval '5 seconds'
    )
    RETURNING id
  `) as Array<{ id: string }>;
  await sql`
    UPDATE app.vocab_session_items
       SET status = 'passed', selected_attempt_id = ${assessedAttempt.id}, resolved_at = now()
     WHERE id = ${itemRows[0]!.id}
  `;
  await sql`
    UPDATE app.vocab_session_items SET status = 'skipped', resolved_at = now()
     WHERE id = ${itemRows[1]!.id}
  `;
  await sql`
    INSERT INTO app.speech_assessments (
      vocab_attempt_id, ai_configuration_version_id, segment_no,
      request_key, status, locale, assessment_mode, accuracy_score,
      fluency_score, completeness_score, prosody_score, pronunciation_score,
      assessed_at, schema_version
    )
    VALUES (
      ${assessedAttempt.id}, ${vocabFixture.aiConfigurationVersionId}, 1,
      ${`req-${crypto.randomUUID()}`}, 'valid', 'en-US', 'scripted',
      90, 88, 92, 86, 90, now(), 1
    )
  `;

  // Withdrawn participant: excluded before aggregation.
  sessions.withdrawn = await insertSession({
    studentId: withdrawnStudentId,
    fixture: conversationFixture,
    activityType: 'conversation',
    synthetic: true,
    createdAt: '2026-12-04T04:00:00.000Z',
  });
  // Real participant session: never exported even with synthetic fixtures.
  sessions.real = await insertSession({
    studentId,
    fixture: conversationFixture,
    activityType: 'conversation',
    synthetic: false,
    createdAt: '2026-12-05T05:00:00.000Z',
  });

  // One session for formula-like text and timezone checks.
  await sql.begin(async (tx) => {
    const [formulaSession] = (await tx`
      INSERT INTO app.practice_sessions (
        student_id, slug, unit_version_id, scenario_version_id,
        activity_configuration_version_id, activity_type,
        ai_configuration_version_id, creation_key, interaction_status,
        end_reason, started_at, ended_at, synthetic, created_at, updated_at
      )
      VALUES (
        ${studentId}, ${newSessionSlug()}, ${conversationFixture.unitVersionId},
        ${conversationFixture.scenarioVersionId},
        ${conversationFixture.configurationVersionId}, 'conversation',
        ${conversationFixture.aiConfigurationVersionId},
        ${`d-formula-${crypto.randomUUID()}`}, 'finished', 'manual_finish',
        '2026-12-06T06:00:00.000Z', '2026-12-06T06:01:00.000Z', true,
        '2026-12-06T06:00:00.000Z', '2026-12-06T06:01:00.000Z'
      )
      RETURNING id
    `) as Array<{ id: string }>;
    await tx`INSERT INTO app.conversation_sessions (session_id) VALUES (${formulaSession.id})`;
  });
  await sql`
    UPDATE app.users SET name = ${`=1+1 ${sequence}`} WHERE id = ${student.authUserId}
  `;
}, 60_000);

afterAll(async () => {
  if (auth) await auth.closeAuth();
  if (dbClient) await dbClient.close();
  if (sql) await sql.close();
  for (const [key, value] of Object.entries(savedEnv)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  process.env.DATABASE_URL = originalDevUrl;
}, 30_000);

describe('authorization and QA policy on real endpoints', () => {
  test('anonymous, student and non-allowlisted lecturer are denied on both endpoints', async () => {
    setQaEnv();
    for (const [cookie, expectedStatus, expectedCode] of [
      ['', 401, 'UNAUTHENTICATED'],
      [studentCookie, 403, 'PERMISSION_DENIED'],
      [otherLecturerCookie, 403, 'PERMISSION_DENIED'],
    ] as const) {
      const bulk = await bulkRoute.GET(bulkRequest('', cookie));
      expect(bulk.status).toBe(expectedStatus);
      expect(bulk.headers.get('content-type')).toContain(
        'application/problem+json',
      );
      expect(bulk.headers.get('cache-control')).toBe('no-store');
      expect(problemSchema.parse(await bulk.json()).code).toBe(expectedCode);
      const detail = await callDetail(sessions.conversation.slug, cookie);
      expect(detail.status).toBe(expectedStatus);
      expect(detail.headers.get('cache-control')).toBe('no-store');
    }
  });

  test('missing or malformed QA configuration fails closed with 503', async () => {
    setQaEnv({ ENABLE_LECTURER_XLSX_QA_EXPORT: undefined });
    const disabled = await bulkRoute.GET(bulkRequest());
    expect(disabled.status).toBe(503);
    expect(problemSchema.parse(await disabled.json()).code).toBe(
      'EXPORT_POLICY_REQUIRED',
    );
    setQaEnv({ LECTURER_XLSX_QA_EXPORT_PROFILE_IDS: 'not-a-uuid,also-bad' });
    const malformed = await bulkRoute.GET(bulkRequest());
    expect(malformed.status).toBe(503);
    expect(problemSchema.parse(await malformed.json()).code).toBe(
      'EXPORT_POLICY_REQUIRED',
    );
    setQaEnv();
  });

  test('detail hides missing, withdrawn and real participant sessions', async () => {
    setQaEnv();
    const missing = await callDetail('ses-00000000000000000000000000000000');
    expect(missing.status).toBe(404);
    expect(problemSchema.parse(await missing.json()).code).toBe(
      'RESOURCE_NOT_FOUND',
    );
    const withdrawn = await callDetail(sessions.withdrawn.slug);
    expect(withdrawn.status).toBe(404);
    const real = await callDetail(sessions.real.slug);
    expect(real.status).toBe(404);
  });

  test('inactive allowlisted lecturer is denied on both XLSX routes', async () => {
    setQaEnv();
    await sql`UPDATE app.user_profiles SET status = 'inactive' WHERE id = ${qaLecturerId}`;
    try {
      const bulk = await bulkRoute.GET(bulkRequest());
      expect(bulk.status).toBe(403);
      expect(bulk.headers.get('cache-control')).toBe('no-store');
      expect(problemSchema.parse(await bulk.json()).code).toBe(
        'ACCOUNT_INACTIVE',
      );
      const detail = await callDetail(sessions.conversation.slug);
      expect(detail.status).toBe(403);
      expect(detail.headers.get('cache-control')).toBe('no-store');
      expect(problemSchema.parse(await detail.json()).code).toBe(
        'ACCOUNT_INACTIVE',
      );
    } finally {
      await sql`UPDATE app.user_profiles SET status = 'active' WHERE id = ${qaLecturerId}`;
    }
  });
});
describe('bulk workbook through the real integrated route', () => {
  test('returns a valid six-sheet XLSX with headers, opaque consistent refs and eligible cohort only', async () => {
    setQaEnv();
    const response = await bulkRoute.GET(bulkRequest());
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toBe(LECTURER_XLSX_MIME);
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(response.headers.get('x-content-type-options')).toBe('nosniff');
    expect(response.headers.get('x-request-id')).toBeTruthy();
    expect(response.headers.get('content-disposition')).toMatch(
      /^attachment; filename="i-serve-lecturer-export-\d{8}T\d{6}Z\.xlsx"$/,
    );
    const { pkg, parsed } = await parseXlsx(response);
    expect(parsed.sheetNames).toEqual([...LECTURER_XLSX_BULK_SHEET_NAMES]);
    expect(findFormulaAndHyperlinkCells(pkg, parsed)).toEqual([]);
    const paths = listPackagePaths(pkg);
    expect(paths.some((path) => path.includes('vbaProject'))).toBe(false);
    expect(paths.some((path) => path.includes('externalLink'))).toBe(false);

    const sessionSheet = sheet(parsed, '03 Sessions');
    const header = sessionSheet.rows[0]!;
    expect(header.map((value) => value.toLowerCase())).toContain('session ref');
    const dataRows = sessionSheet.rows
      .slice(1)
      .filter((row) => row.some((cell) => (cell ?? '').trim() !== ''));
    // 3 curated sessions + 1 formula-text session; real and withdrawn excluded.
    expect(dataRows.length).toBe(4);
    const refs = dataRows.map((row) => row[0]!);
    expect(new Set(refs).size).toBe(refs.length);
    expect(refs.every((ref) => ref.length > 0)).toBe(true);

    const allText = parsed.sheets
      .flatMap((entry) =>
        entry.rows.flatMap((row) => row.map((value) => value ?? '')),
      )
      .join('\n');
    expect(allText).not.toContain(studentSlug);
    expect(allText).not.toContain(studentId);
    expect(allText).not.toContain(qaLecturerId);
    expect(allText).not.toContain('@example.test');
    expect(allText).toContain(
      'Clear greeting. "Good morning" delivered naturally.',
    );
    expect(allText).toContain('All chosen words pronounced accurately.');
    expect(allText).toContain('No correct Boolean answers yet.');
  });

  test('release flags control names and question text independently', async () => {
    setQaEnv({
      LECTURER_XLSX_RELEASE_STUDENT_NAME: undefined,
      LECTURER_XLSX_RELEASE_QUESTION_TEXT: undefined,
    });
    const hidden = await parseXlsx(await bulkRoute.GET(bulkRequest()));
    expect(sheetText(hidden.parsed, '03 Sessions')).not.toContain('=1+1');
    expect(sheetText(hidden.parsed, '05 Responses')).not.toContain(
      'quiet room',
    );
    setQaEnv({ LECTURER_XLSX_RELEASE_QUESTION_TEXT: undefined });
    const namesOnly = await parseXlsx(await bulkRoute.GET(bulkRequest()));
    expect(sheetText(namesOnly.parsed, '03 Sessions')).toContain('=1+1');
    expect(sheetText(namesOnly.parsed, '05 Responses')).not.toContain(
      'quiet room',
    );
    setQaEnv({
      LECTURER_XLSX_RELEASE_STUDENT_NAME: undefined,
    });
    const questionsOnly = await parseXlsx(await bulkRoute.GET(bulkRequest()));
    expect(sheetText(questionsOnly.parsed, '03 Sessions')).not.toContain(
      '=1+1',
    );
    expect(sheetText(questionsOnly.parsed, '05 Responses')).toContain(
      'quiet room',
    );
    setQaEnv();
  });

  test('filters narrow the cohort and invalid ranges fail 422', async () => {
    setQaEnv();
    const filtered = await parseXlsx(
      await bulkRoute.GET(
        bulkRequest(
          `?activityType=vocab_focus&page=2&pageSize=1&sort=studentName&direction=asc`,
        ),
      ),
    );
    const rows = sheet(filtered.parsed, '03 Sessions')
      .rows.slice(1)
      .filter((row) => row.some((cell) => (cell ?? '').trim() !== ''));
    expect(rows.length).toBe(1);
    const text = sheetText(filtered.parsed, '03 Sessions');
    expect(text).toContain('Language Boost');

    const empty = await parseXlsx(
      await bulkRoute.GET(bulkRequest('?search=no-such-participant-zzz')),
    );
    expect(empty.parsed.sheetNames).toEqual([
      ...LECTURER_XLSX_BULK_SHEET_NAMES,
    ]);
    const emptyRows = sheet(empty.parsed, '03 Sessions')
      .rows.slice(1)
      .filter((row) => row.some((cell) => (cell ?? '').trim() !== ''));
    expect(emptyRows.length).toBe(0);

    const invalid = await bulkRoute.GET(
      bulkRequest('?from=2026-12-10T00:00:00.000Z&to=2026-12-01T00:00:00.000Z'),
    );
    expect(invalid.status).toBe(422);
    expect(problemSchema.parse(await invalid.json()).code).toBe(
      'VALIDATION_FAILED',
    );
  });

  test('timezone preference changes displayed dates and zone labels', async () => {
    setQaEnv();
    await sql`
      UPDATE app.user_profiles
         SET preferred_time_zone = 'Asia/Makassar'
       WHERE id = ${qaLecturerId}
    `;
    try {
      const response = await parseXlsx(await bulkRoute.GET(bulkRequest()));
      const overview = sheetText(response.parsed, '01 Overview');
      expect(overview).toContain('Asia/Makassar');
      expect(overview).not.toContain('Asia/Jakarta');
      const sessionsText = sheetText(response.parsed, '03 Sessions');
      expect(sessionsText).toContain('Asia/Makassar');
    } finally {
      await sql`
        UPDATE app.user_profiles
           SET preferred_time_zone = 'Asia/Jakarta'
         WHERE id = ${qaLecturerId}
      `;
    }
  });

  test('exactly 1500 eligible sessions succeeds and 1501 is localized 413', async () => {
    setQaEnv();
    const unit = await createPublishedConversationFixture(sql, {
      synthetic: true,
      enabled: true,
    });
    await sql.begin(async (tx) => {
      await tx`
        INSERT INTO app.practice_sessions (
          student_id, slug, unit_version_id, scenario_version_id,
          activity_configuration_version_id, activity_type,
          ai_configuration_version_id, creation_key, interaction_status,
          end_reason, started_at, ended_at, synthetic, created_at, updated_at
        )
        SELECT
          ${studentId}, 'ses-' || md5('d-cap:' || g::text),
          ${unit.unitVersionId}, ${unit.scenarioVersionId},
          ${unit.configurationVersionId}, 'conversation',
          ${unit.aiConfigurationVersionId}, 'd-cap:' || g::text, 'finished',
          'manual_finish', '2026-12-09T00:00:00Z'::timestamptz,
          '2026-12-09T00:02:05Z'::timestamptz, true,
          '2026-12-09T00:00:00Z'::timestamptz,
          '2026-12-09T00:02:05Z'::timestamptz
        FROM generate_series(1, 1500) AS g
      `;
      await tx`
        INSERT INTO app.conversation_sessions (session_id)
        SELECT id FROM app.practice_sessions
         WHERE creation_key LIKE 'd-cap:%'
        ON CONFLICT DO NOTHING
      `;
    });
    const allowed = await bulkRoute.GET(
      bulkRequest(`?unitSlug=${unit.unitSlug}`),
    );
    expect(allowed.status).toBe(200);
    const parsedAllowed = await parseXlsx(allowed);
    expect(parsedAllowed.parsed.sheetNames).toEqual([
      ...LECTURER_XLSX_BULK_SHEET_NAMES,
    ]);
    const rows = sheet(parsedAllowed.parsed, '03 Sessions')
      .rows.slice(1)
      .filter((row) => row.some((cell) => (cell ?? '').trim() !== ''));
    expect(rows.length).toBe(1500);

    await sql.begin(async (tx) => {
      const [oneMore] = (await tx`
        INSERT INTO app.practice_sessions (
          student_id, slug, unit_version_id, scenario_version_id,
          activity_configuration_version_id, activity_type,
          ai_configuration_version_id, creation_key, interaction_status,
          end_reason, started_at, ended_at, synthetic, created_at, updated_at
        )
        VALUES (
          ${studentId}, ${newSessionSlug()}, ${unit.unitVersionId},
          ${unit.scenarioVersionId}, ${unit.configurationVersionId}, 'conversation',
          ${unit.aiConfigurationVersionId}, ${`d-cap-over-${crypto.randomUUID()}`},
          'finished', 'manual_finish', '2026-12-09T00:00:00Z', '2026-12-09T00:02:05Z',
          true, '2026-12-09T00:00:00Z', '2026-12-09T00:02:05Z'
        )
        RETURNING id
      `) as Array<{ id: string }>;
      await tx`INSERT INTO app.conversation_sessions (session_id) VALUES (${oneMore.id})`;
    });

    const over = await bulkRoute.GET(
      bulkRequest(`?unitSlug=${unit.unitSlug}`, localeLecturerCookie),
    );
    expect(over.status).toBe(413);
    const problem = problemSchema.parse(await over.json());
    expect(problem.code).toBe('PAYLOAD_TOO_LARGE');
    expect(problem.detail).toContain('1500');
    expect(problem.detail).toMatch(/batas|limit/i);
    expect(over.headers.get('cache-control')).toBe('no-store');
  }, 60_000);
});

describe('detail workbooks and CSV regression through real routes', () => {
  for (const activityType of [
    'conversation',
    'activity',
    'vocab_focus',
  ] as const) {
    test(`${activityType} detail is a valid workbook with contract sheets`, async () => {
      setQaEnv();
      const slug =
        activityType === 'conversation'
          ? sessions.conversation.slug
          : activityType === 'activity'
            ? sessions.activity.slug
            : sessions.vocab.slug;
      const response = await callDetail(slug);
      expect(response.status).toBe(200);
      expect(response.headers.get('content-type')).toBe(LECTURER_XLSX_MIME);
      expect(response.headers.get('content-disposition')).toMatch(
        /^attachment; filename="i-serve-session-summary-\d{8}T\d{6}Z\.xlsx"$/,
      );
      const { pkg, parsed } = await parseXlsx(response);
      expect(parsed.sheetNames).toEqual(
        expectedLecturerXlsxSheetNames('detail', activityType),
      );
      expect(findFormulaAndHyperlinkCells(pkg, parsed)).toEqual([]);
      const summary = sheet(parsed, '01 Session Summary')
        .rows.flatMap((row) =>
          row.map((value) => excelSerialToIsoDate(value ?? '') ?? value ?? ''),
        )
        .join(' | ');
      expect(summary).toContain('=1+1');
      expect(summary).toContain(
        activityType === 'conversation'
          ? '2026-12-01'
          : activityType === 'activity'
            ? '2026-12-02'
            : '2026-12-03',
      );
      if (activityType === 'conversation') {
        expect(summary).toContain(
          'Clear greeting. "Good morning" delivered naturally.',
        );
        expect(sheetText(parsed, '02 Dimensions')).toContain('Warm opening.');
        expect(sheetText(parsed, '03 Speech Metrics')).toContain('82.5');
      } else if (activityType === 'activity') {
        expect(summary).toContain('No correct Boolean answers yet.');
        expect(sheetText(parsed, '03 Responses')).toContain('quiet room');
        expect(sheetText(parsed, '04 Speech Metrics')).toContain('71.25');
      } else {
        expect(summary).toContain('All chosen words pronounced accurately.');
        expect(sheetText(parsed, '02 Responses')).toContain(
          'Clear pronunciation.',
        );
        expect(sheetText(parsed, '03 Speech Metrics')).toContain('90');
      }
    });
  }

  test('synthetic CSV export backend remains unchanged when enabled', async () => {
    process.env.ENABLE_SYNTHETIC_CSV_EXPORT = 'true';
    try {
      const response = await csvRoute.GET(
        new Request(`${BASE_URL}/api/v1/results/export`, {
          headers: { cookie: qaLecturerCookie },
        }),
      );
      expect(response.status).toBe(200);
      expect(response.headers.get('content-type')).toContain('text/csv');
      expect(response.headers.get('content-disposition')).toContain(
        'i-serve-synthetic-results.csv',
      );
      const csv = await response.text();
      expect(csv).toContain('"record_id","participant_ref"');
      expect(csv).not.toContain('student_name');
      expect(csv).not.toContain('student_slug');
    } finally {
      delete process.env.ENABLE_SYNTHETIC_CSV_EXPORT;
    }
  });

  test('optional sample capture writes the four final workbooks', async () => {
    const dir = process.env.XLSX_SAMPLE_DIR;
    if (!dir) return;
    mkdirSync(dir, { recursive: true });
    setQaEnv();
    const bulk = await bulkRoute.GET(
      bulkRequest('?to=2026-12-08T00:00:00.000Z'),
    );
    expect(bulk.status).toBe(200);
    writeFileSync(
      join(dir, 'bulk-mixed.xlsx'),
      new Uint8Array(await bulk.arrayBuffer()),
    );
    for (const [name, slug] of [
      ['detail-meet-the-guest.xlsx', sessions.conversation.slug],
      ['detail-catch-the-point.xlsx', sessions.activity.slug],
      ['detail-language-boost.xlsx', sessions.vocab.slug],
    ] as const) {
      const detail = await callDetail(slug);
      expect(detail.status).toBe(200);
      writeFileSync(
        join(dir, name),
        new Uint8Array(await detail.arrayBuffer()),
      );
    }
  });
});
