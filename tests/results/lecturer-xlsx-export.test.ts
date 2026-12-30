import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { SQL } from 'bun';
import { assertIsolatedTestDatabase } from '../../scripts/database/guard';
import { runMigrations } from '../../scripts/database/migrate';
import {
  createDatabaseClient,
  type DatabaseClient,
} from '../../src/infrastructure/database/client';
import { problemSchema } from '../../src/contracts/dto';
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
  generateLecturerXlsxBulkExport,
  generateLecturerXlsxDetailExport,
} from '../../src/features/results/lecturer-xlsx-export';
import {
  LECTURER_XLSX_MIME,
  expectedLecturerXlsxSheetNames,
  type LecturerXlsxWorkbookInput,
  type LecturerXlsxWorkbookOutput,
  type LecturerXlsxWorkbookRenderer,
} from '../../src/features/results/lecturer-xlsx-types';
import type { LecturerXlsxHttpDeps } from '../../src/features/results/lecturer-xlsx-http';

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
let httpModule: typeof import('../../src/features/results/lecturer-xlsx-http');

let studentId = '';
let studentName = '';
let studentSlug = '';
let withdrawnStudentId = '';
let withdrawnStudentSlug = '';
let primaryLecturerId = '';
let primaryLecturerCookie = '';
let localeLecturerId = '';
let localeLecturerCookie = '';
let otherLecturerId = '';
let otherLecturerCookie = '';
let studentCookie = '';

let conversationFixture: SealedConversationFixture;
let activityFixture: SealedActivityFixture;
let vocabFixture: SealedVocabFixture;
let capFixture: SealedConversationFixture;

interface InsertedSession {
  id: string;
  slug: string;
}

const rich: Record<string, InsertedSession> = {};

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

function makeRenderer(
  capture?: (input: LecturerXlsxWorkbookInput) => void,
): LecturerXlsxWorkbookRenderer {
  return (input): LecturerXlsxWorkbookOutput => {
    capture?.(input);
    const activity =
      input.dataset.sessions.length === 1
        ? input.dataset.sessions[0]!.activityType
        : null;
    return {
      bytes: new Uint8Array([80, 75, 3, 4]),
      sheetNames: expectedLecturerXlsxSheetNames(input.context.scope, activity),
    };
  };
}

async function insertPracticeSession(input: {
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
  key: string;
  interactionStatus?: string;
  endReason?: string | null;
}): Promise<InsertedSession> {
  const slug = newSessionSlug();
  const interactionStatus = input.interactionStatus ?? 'finished';
  const endReason =
    input.endReason === undefined
      ? interactionStatus === 'finished'
        ? 'manual_finish'
        : null
      : input.endReason;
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
        ${input.fixture.configurationVersionId},
        ${input.activityType},
        ${input.fixture.aiConfigurationVersionId},
        ${`xlsx-${input.key}-${crypto.randomUUID()}`},
        ${interactionStatus},
        ${endReason},
        CASE WHEN ${interactionStatus} = 'created' THEN NULL
             ELSE ${input.createdAt}::timestamptz END,
        CASE WHEN ${interactionStatus} IN ('created', 'active') THEN NULL
             ELSE ${input.createdAt}::timestamptz + interval '120 seconds' END,
        ${input.synthetic},
        ${input.createdAt}::timestamptz,
        ${input.createdAt}::timestamptz + interval '120 seconds'
      )
      RETURNING id
    `) as Array<{ id: string }>;
    if (input.activityType === 'conversation') {
      await tx`
        INSERT INTO app.conversation_sessions (session_id) VALUES (${row.id})
      `;
    } else if (input.activityType === 'activity') {
      await tx`
        INSERT INTO app.activity_sessions (
          session_id, configuration_version_id, selection_completed_at
        )
        VALUES (
          ${row.id}, ${input.fixture.configurationVersionId},
          ${input.createdAt}::timestamptz
        )
      `;
    } else {
      await tx`
        INSERT INTO app.vocab_sessions (
          session_id, configuration_version_id, target_item_count
        )
        VALUES (${row.id}, ${input.fixture.configurationVersionId}, 2)
      `;
    }
    return { id: row.id, slug };
  });
}

async function activateSession(
  sessionId: string,
  createdAt: string,
): Promise<void> {
  await sql`
    UPDATE app.practice_sessions
       SET interaction_status = 'active',
           started_at = ${createdAt}::timestamptz,
           updated_at = ${createdAt}::timestamptz
     WHERE id = ${sessionId}
  `;
}

async function finishSession(
  sessionId: string,
  createdAt: string,
): Promise<void> {
  await sql`
    UPDATE app.practice_sessions
       SET interaction_status = 'finished',
           end_reason = 'manual_finish',
           started_at = ${createdAt}::timestamptz,
           ended_at = ${createdAt}::timestamptz + interval '120 seconds',
           updated_at = ${createdAt}::timestamptz + interval '120 seconds'
     WHERE id = ${sessionId}
  `;
}

async function insertCompletedAssessment(
  sessionId: string,
  fixture: { rubricVersionId: string; aiConfigurationVersionId: string },
  input: {
    finalScore: string;
    feedback: string;
    scoreDetails?: unknown;
  },
): Promise<string> {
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
      ${input.finalScore}, ${input.finalScore}, 'B1', 'completed',
      ${input.feedback}, 'en', now(),
      ${input.scoreDetails ?? null}::jsonb,
      1, now()
    )
    RETURNING id
  `) as Array<{ id: string }>;
  return row.id;
}

async function seedRichConversation(): Promise<void> {
  const session = await insertPracticeSession({
    studentId,
    fixture: conversationFixture,
    activityType: 'conversation',
    synthetic: true,
    createdAt: '2026-12-10T10:00:00.000Z',
    key: 'conv',
  });
  rich.conversation = session;
  const resultId = await insertCompletedAssessment(
    session.id,
    conversationFixture,
    { finalScore: '0', feedback: 'Original overall feedback' },
  );
  const criteria = (await sql`
    SELECT id, criterion_key
      FROM app.rubric_criteria
     WHERE rubric_version_id = ${conversationFixture.rubricVersionId}
     ORDER BY position
     LIMIT 2
  `) as Array<{ id: string; criterion_key: string }>;
  await sql`
    INSERT INTO app.assessment_dimension_results (
      result_id, rubric_version_id, criterion_id, evidence_status,
      rating, weighted_score, feedback, schema_version
    )
    VALUES (
      ${resultId}, ${conversationFixture.rubricVersionId},
      ${criteria[0]!.id}, 'rated', 5, 2.5, 'Original dimension feedback', 1
    )
  `;
  await sql`
    INSERT INTO app.assessment_dimension_results (
      result_id, rubric_version_id, criterion_id, evidence_status,
      rating, weighted_score, feedback, schema_version
    )
    VALUES (
      ${resultId}, ${conversationFixture.rubricVersionId},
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
      ${session.id}, ${conversationFixture.aiConfigurationVersionId}, 1,
      ${`req-${crypto.randomUUID()}`}, 'valid', 'en-US', 'scripted',
      90.5, 80.25, 0, 70, 88, now(), 1
    )
  `;
  await sql`
    INSERT INTO app.speech_assessments (
      conversation_session_id, ai_configuration_version_id, segment_no,
      request_key, status, locale, assessment_mode, failure_code,
      assessed_at, schema_version
    )
    VALUES (
      ${session.id}, ${conversationFixture.aiConfigurationVersionId}, 2,
      ${`req-${crypto.randomUUID()}`}, 'technical_failed', 'en-US',
      'scripted', 'AZURE_TIMEOUT', now(), 1
    )
  `;
}

async function seedRichActivity(): Promise<void> {
  const session = await insertPracticeSession({
    studentId,
    fixture: activityFixture,
    activityType: 'activity',
    synthetic: true,
    createdAt: '2026-12-10T11:00:00.000Z',
    key: 'act',
    interactionStatus: 'created',
    endReason: null,
  });
  rich.activity = session;
  const questions = (await sql`
    SELECT id, position, question_text, question_type
      FROM app.activity_questions
     WHERE configuration_version_id = ${activityFixture.configurationVersionId}
     ORDER BY position
     LIMIT 5
  `) as Array<{
    id: string;
    position: number;
    question_text: string;
    question_type: string | null;
  }>;
  expect(questions).toHaveLength(5);
  for (const question of questions) {
    await sql`
      INSERT INTO app.activity_session_questions (
        session_id, configuration_version_id, question_id, position
      )
      VALUES (
        ${session.id}, ${activityFixture.configurationVersionId},
        ${question.id}, ${question.position}
      )
    `;
  }
  await activateSession(session.id, '2026-12-10T11:00:00.000Z');
  const slots = (await sql`
    SELECT sq.id, sq.position
      FROM app.activity_session_questions sq
     WHERE sq.session_id = ${session.id}
     ORDER BY sq.position
  `) as Array<{ id: string; position: number }>;
  const slotByPosition = new Map(slots.map((slot) => [slot.position, slot.id]));
  await insertCompletedAssessment(session.id, activityFixture, {
    finalScore: '82.5',
    feedback: 'Original activity feedback',
    scoreDetails: {
      comprehension: {
        items: [
          { position: 1, state: 'correct' },
          { position: 2, state: 'incorrect' },
        ],
      },
    },
  });
  await sql`
    INSERT INTO app.activity_answers (
      session_question_id, submission_key, submission_no, status, answer_type,
      boolean_value, submitted_at, accepted_at
    )
    VALUES (
      ${slotByPosition.get(1)!}, ${`sub-${crypto.randomUUID()}`}, 1,
      'superseded', 'boolean', false,
      now() - interval '2 minutes', now() - interval '1 minute'
    )
  `;
  await sql`
    INSERT INTO app.activity_answers (
      session_question_id, submission_key, submission_no, status, answer_type,
      boolean_value, submitted_at, accepted_at
    )
    VALUES (
      ${slotByPosition.get(1)!}, ${`sub-${crypto.randomUUID()}`}, 2,
      'accepted', 'boolean', true,
      now() - interval '50 seconds', now() - interval '40 seconds'
    )
  `;
  const [acceptedAudio] = (await sql`
    INSERT INTO app.activity_answers (
      session_question_id, submission_key, submission_no, status, answer_type,
      submitted_at, accepted_at
    )
    VALUES (
      ${slotByPosition.get(3)!}, ${`sub-${crypto.randomUUID()}`}, 1,
      'accepted', 'audio', now() - interval '30 seconds',
      now() - interval '20 seconds'
    )
    RETURNING id
  `) as Array<{ id: string }>;
  await sql`
    INSERT INTO app.activity_answers (
      session_question_id, submission_key, submission_no, status, answer_type,
      submitted_at, failure_code
    )
    VALUES (
      ${slotByPosition.get(4)!}, ${`sub-${crypto.randomUUID()}`}, 1,
      'technical_failed', 'audio', now() - interval '10 seconds',
      'UPLOAD_FAILED'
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
      85, 75, 65, 55, 81, now(), 1
    )
  `;
  // The accepted audio answer must not produce a Boolean comprehension result.
}

async function seedRichVocab(): Promise<void> {
  const session = await insertPracticeSession({
    studentId,
    fixture: vocabFixture,
    activityType: 'vocab_focus',
    synthetic: true,
    createdAt: '2026-12-10T12:00:00.000Z',
    key: 'vocab',
    interactionStatus: 'created',
    endReason: null,
  });
  rich.vocab = session;
  rich.vocab_focus = session;
  const refs = (await sql`
    SELECT id, reference_text, text_kind
      FROM app.vocab_references
     WHERE configuration_version_id = ${vocabFixture.configurationVersionId}
     ORDER BY position
     LIMIT 2
  `) as Array<{ id: string; reference_text: string; text_kind: string }>;
  const items: Array<{ id: string }> = [];
  for (const [index, ref] of refs.entries()) {
    const [item] = (await sql`
      INSERT INTO app.vocab_session_items (
        session_id, configuration_version_id, reference_id, position
      )
      VALUES (
        ${session.id}, ${vocabFixture.configurationVersionId},
        ${ref.id}, ${index + 1}
      )
      RETURNING id
    `) as Array<{ id: string }>;
    items.push(item);
  }
  await finishSession(session.id, '2026-12-10T12:00:00.000Z');
  const [failedAttempt] = (await sql`
    INSERT INTO app.vocab_item_attempts (
      item_id, submission_key, submission_no, status, submitted_at,
      failure_code
    )
    VALUES (
      ${items[0]!.id}, ${`sub-${crypto.randomUUID()}`}, 1,
      'technical_failed', now() - interval '20 seconds', 'SPEECH_TIMEOUT'
    )
    RETURNING id
  `) as Array<{ id: string }>;
  const [assessedAttempt] = (await sql`
    INSERT INTO app.vocab_item_attempts (
      item_id, submission_key, submission_no, academic_attempt_no, status,
      item_score, meets_threshold, feedback, submitted_at, assessed_at
    )
    VALUES (
      ${items[0]!.id}, ${`sub-${crypto.randomUUID()}`}, 2, 1,
      'assessed', '82.5', true, 'Original attempt feedback',
      now() - interval '10 seconds', now() - interval '5 seconds'
    )
    RETURNING id
  `) as Array<{ id: string }>;
  await sql`
    UPDATE app.vocab_session_items
       SET status = 'passed', selected_attempt_id = ${assessedAttempt.id},
           resolved_at = now()
     WHERE id = ${items[0]!.id}
  `;
  await sql`
    UPDATE app.vocab_session_items
       SET status = 'skipped', resolved_at = now()
     WHERE id = ${items[1]!.id}
  `;
  await sql`
    INSERT INTO app.speech_assessments (
      vocab_attempt_id, ai_configuration_version_id, segment_no,
      request_key, status, locale, assessment_mode, failure_code,
      assessed_at, schema_version
    )
    VALUES (
      ${failedAttempt.id}, ${vocabFixture.aiConfigurationVersionId}, 1,
      ${`req-${crypto.randomUUID()}`}, 'technical_failed', 'en-US',
      'scripted', 'SPEECH_TIMEOUT', now(), 1
    )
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
      0, 88.5, 77.25, 66.5, 82.75, now(), 1
    )
  `;
}

beforeAll(async () => {
  sql = new SQL(testUrl, { max: 2 });
  await sql`DROP SCHEMA IF EXISTS app CASCADE`;
  await sql`DROP SCHEMA IF EXISTS drizzle CASCADE`;
  await sql`DROP SCHEMA IF EXISTS pgboss CASCADE`;
  await runMigrations(testUrl);
  dbClient = createDatabaseClient(testUrl, { max: 2 });
  auth = await import('../../src/infrastructure/auth');
  authRoute = await import('../../src/app/api/auth/[...all]/route');
  httpModule = await import('../../src/features/results/lecturer-xlsx-http');

  const suffix = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
  const student = await createProfile(sql, 'student');
  studentId = student.profileId;
  studentName = `[SYNTHETIC] Export Student ${suffix}`;
  await sql`UPDATE app.users SET name = ${studentName} WHERE id = ${student.authUserId}`;
  const [studentRow] = (await sql`
    SELECT slug FROM app.user_profiles WHERE id = ${studentId}
  `) as Array<{ slug: string }>;
  studentSlug = studentRow.slug;

  const withdrawn = await createProfile(sql, 'student');
  withdrawnStudentId = withdrawn.profileId;
  const [withdrawnRow] = (await sql`
    SELECT slug FROM app.user_profiles WHERE id = ${withdrawnStudentId}
  `) as Array<{ slug: string }>;
  withdrawnStudentSlug = withdrawnRow.slug;
  await sql`
    INSERT INTO app.research_consents (
      subject_profile_id, policy_version, scope, decision, recorded_by
    )
    VALUES (
      ${withdrawnStudentId}, 'v1', 'protected_processing', 'withdrawn',
      'xlsx-test'
    )
  `;

  const allow = await signUp(
    `xlsx-allow.${suffix}@example.test`,
    'Allowlisted Lecturer',
  );
  primaryLecturerId = allow.profileId;
  primaryLecturerCookie = allow.cookie;
  await sql`
    UPDATE app.user_profiles SET role = 'lecturer' WHERE id = ${primaryLecturerId}
  `;
  const locale = await signUp(
    `xlsx-locale.${suffix}@example.test`,
    'Locale Lecturer',
  );
  localeLecturerId = locale.profileId;
  localeLecturerCookie = locale.cookie;
  await sql`
    UPDATE app.user_profiles
       SET role = 'lecturer', preferred_locale = 'id'
     WHERE id = ${localeLecturerId}
  `;
  const other = await signUp(
    `xlsx-other.${suffix}@example.test`,
    'Other Lecturer',
  );
  otherLecturerId = other.profileId;
  otherLecturerCookie = other.cookie;
  await sql`
    UPDATE app.user_profiles SET role = 'lecturer' WHERE id = ${otherLecturerId}
  `;
  const studentAuth = await signUp(
    `xlsx-student.${suffix}@example.test`,
    'Student Caller',
  );
  studentCookie = studentAuth.cookie;

  conversationFixture = await createPublishedConversationFixture(sql, {
    synthetic: true,
    enabled: true,
  });
  activityFixture = await createPublishedActivityFixture(sql, {
    questionCount: 5,
    lecturerProfileId: primaryLecturerId,
    questionTexts: [
      '[SYNTHETIC] True or false: the guest ordered tea.',
      '[SYNTHETIC] Spoken question two.',
      '[SYNTHETIC] Spoken question three.',
      '[SYNTHETIC] Spoken question four.',
      '[SYNTHETIC] Spoken question five.',
    ],
    questionTypes: [
      'true_false',
      'short_answer',
      'short_answer',
      'short_answer',
      'short_answer',
    ],
    referenceAnswers: ['true', null, null, null, null],
    questionBankMode: 'categorized',
  });
  vocabFixture = await createPublishedVocabFixture(sql, {
    referenceCount: 2,
    itemCount: 2,
    referenceAudioEnabled: false,
    withAudioAssets: false,
    lecturerProfileId: primaryLecturerId,
  });

  await seedRichConversation();
  await seedRichActivity();
  await seedRichVocab();

  // Session created by real app use (synthetic = false): exported too.
  rich.real = await insertPracticeSession({
    studentId,
    fixture: conversationFixture,
    activityType: 'conversation',
    synthetic: false,
    createdAt: '2026-12-10T13:00:00.000Z',
    key: 'real',
  });

  // Withdrawn student: excluded before aggregation/response.
  rich.withdrawn = await insertPracticeSession({
    studentId: withdrawnStudentId,
    fixture: conversationFixture,
    activityType: 'conversation',
    synthetic: true,
    createdAt: '2026-12-10T14:00:00.000Z',
    key: 'withdrawn',
  });

  capFixture = await createPublishedConversationFixture(sql, {
    synthetic: true,
    enabled: true,
  });
}, 30_000);

afterAll(async () => {
  if (auth) await auth.closeAuth();
  if (dbClient) await dbClient.close();
  if (sql) await sql.close();
  process.env.DATABASE_URL = originalDevUrl;
}, 30_000);

function handlerEnv(
  overrides: Record<string, string | undefined> = {},
): Record<string, string | undefined> {
  return {
    ENABLE_LECTURER_XLSX_EXPORT: 'true',
    LECTURER_XLSX_RELEASE_STUDENT_NAME: 'true',
    LECTURER_XLSX_RELEASE_QUESTION_TEXT: 'true',
    ...overrides,
  };
}

function request(query = '', cookie = primaryLecturerCookie): Request {
  return new Request(`${BASE_URL}/api/v1/results/export/xlsx${query}`, {
    headers: { cookie },
  });
}

const releaseBoth = { studentName: true, questionText: true };

describe('lecturer XLSX raw projection', () => {
  test('projects conversation, activity and vocab data at original grain without PII leaks', async () => {
    let captured: LecturerXlsxWorkbookInput | null = null;
    const outcome = await generateLecturerXlsxBulkExport({
      db: dbClient.db,
      searchParams: new URLSearchParams(
        'page=99&pageSize=1&sort=studentName&direction=asc',
      ),
      timeZone: 'Asia/Jakarta',
      release: releaseBoth,
      renderer: makeRenderer((input) => {
        captured = input;
      }),
      now: new Date('2026-12-30T22:00:00.000Z'),
    });
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    expect(outcome.filename).toBe(
      'i-serve-lecturer-export-20261230T220000Z.xlsx',
    );
    expect(outcome.sheetNames).toEqual([
      '01 Overview',
      '02 Student Summary',
      '03 Sessions',
      '04 Dimensions',
      '05 Responses',
      '06 Speech Metrics',
    ]);
    expect(captured).not.toBeNull();
    const { context, dataset } = captured!;
    expect(context.scope).toBe('bulk');
    expect(context.timeZone).toBe('Asia/Jakarta');
    expect(context.release).toEqual(releaseBoth);
    expect(context.filters).toEqual({
      unitSlug: null,
      scenarioSlug: null,
      activityType: null,
      from: null,
      to: null,
      interactionStatus: null,
      assessmentStatus: null,
      studentFilterApplied: false,
      searchApplied: false,
    });

    const sessionRefs = dataset.sessions.map((s) => s.sessionRef);
    expect(new Set(sessionRefs).size).toBe(dataset.sessions.length);
    expect(sessionRefs).toHaveLength(4);
    for (const ref of sessionRefs) {
      expect(ref).toMatch(/^rec_[0-9a-f]{24}$/);
    }
    for (const s of dataset.sessions) {
      expect(s.participantRef).toMatch(/^prt_[0-9a-f]{24}$/);
      expect(s.studentName).toBe(studentName);
      expect(s.sessionRef).not.toContain(rich.conversation.slug);
      expect(s.participantRef).not.toContain(studentSlug);
    }
    // Deterministic createdAt DESC ordering.
    expect(dataset.sessions.map((s) => s.activityType)).toEqual([
      'conversation',
      'vocab_focus',
      'activity',
      'conversation',
    ]);

    // Newest first, so the seeded conversation follows the real one.
    const conv = dataset.sessions
      .filter((s) => s.activityType === 'conversation')
      .at(-1)!;
    expect(conv).toMatchObject({
      assessmentStatus: 'completed',
      finalScore: '0',
      weightedMean: '0',
      cefrLevel: 'B1',
      feedbackStatus: 'completed',
      feedbackLanguage: 'en',
      feedback: 'Original overall feedback',
      interactionStatus: 'finished',
      endReason: 'manual_finish',
      durationSeconds: 120,
      questionCount: 0,
      acceptedCount: 0,
      vocabItemCount: 0,
    });
    expect(conv.assessedAt).not.toBeNull();

    const act = dataset.sessions.find((s) => s.activityType === 'activity')!;
    expect(act).toMatchObject({
      assessmentStatus: 'completed',
      finalScore: '82.5',
      questionCount: 5,
      acceptedCount: 2,
      vocabItemCount: 0,
    });
    const vocab = dataset.sessions.find(
      (s) => s.activityType === 'vocab_focus',
    )!;
    expect(vocab).toMatchObject({
      assessmentStatus: null,
      finalScore: null,
      weightedMean: null,
      cefrLevel: null,
      feedback: null,
      questionCount: 0,
      acceptedCount: 0,
      vocabItemCount: 2,
    });

    // Dimensions: stored criterion rows only.
    expect(dataset.dimensions).toHaveLength(2);
    const rated = dataset.dimensions.find((d) => d.evidenceStatus === 'rated')!;
    expect(rated).toMatchObject({
      sessionRef: conv.sessionRef,
      participantRef: conv.participantRef,
      rating: '5',
      weightedScore: '2.5',
      historicalWeight: expect.any(String),
      feedback: 'Original dimension feedback',
      rubricVersion: 1,
    });
    const ne = dataset.dimensions.find((d) => d.evidenceStatus === 'ne')!;
    expect(ne.rating).toBeNull();
    expect(ne.weightedScore).toBeNull();
    expect(ne.feedback).toBeNull();

    // Responses: one per submission/attempt + one placeholder per unanswered item.
    const convResponses = dataset.responses.filter(
      (r) => r.sessionRef === conv.sessionRef,
    );
    expect(convResponses).toHaveLength(0);
    const actResponses = dataset.responses.filter(
      (r) => r.sessionRef === act.sessionRef,
    );
    expect(actResponses.map((r) => [r.position, r.submissionNo])).toEqual([
      [1, 1],
      [1, 2],
      [2, null],
      [3, 1],
      [4, 1],
      [5, null],
    ]);
    const acceptedBoolean = actResponses.find(
      (r) => r.position === 1 && r.submissionNo === 2,
    )!;
    expect(acceptedBoolean).toMatchObject({
      responseType: 'catch_the_point',
      itemType: 'true_false',
      questionText: '[SYNTHETIC] True or false: the guest ordered tea.',
      responseStatus: 'accepted',
      booleanValue: true,
      comprehensionResult: 'correct',
    });
    expect(acceptedBoolean.acceptedAt).not.toBeNull();
    const supersededBoolean = actResponses.find(
      (r) => r.position === 1 && r.submissionNo === 1,
    )!;
    expect(supersededBoolean.responseStatus).toBe('superseded');
    expect(supersededBoolean.booleanValue).toBe(false);
    expect(supersededBoolean.comprehensionResult).toBeNull();
    const placeholder = actResponses.find((r) => r.position === 2)!;
    expect(placeholder).toMatchObject({
      submissionNo: null,
      responseStatus: null,
      itemType: 'short_answer',
      questionText: '[SYNTHETIC] Spoken question two.',
    });
    const acceptedAudio = actResponses.find(
      (r) => r.position === 3 && r.submissionNo === 1,
    )!;
    expect(acceptedAudio).toMatchObject({
      responseStatus: 'accepted',
      itemType: 'short_answer',
      booleanValue: null,
      comprehensionResult: null,
      itemScore: null,
    });
    const techFailed = actResponses.find(
      (r) => r.position === 4 && r.submissionNo === 1,
    )!;
    expect(techFailed).toMatchObject({
      responseStatus: 'technical_failed',
      comprehensionResult: null,
    });

    const vocabResponses = dataset.responses.filter(
      (r) => r.sessionRef === vocab.sessionRef,
    );
    expect(vocabResponses.map((r) => [r.position, r.submissionNo])).toEqual([
      [1, 1],
      [1, 2],
      [2, null],
    ]);
    expect(vocabResponses[0]).toMatchObject({
      responseType: 'language_boost',
      itemType: 'word',
      submissionNo: 1,
      academicAttemptNo: null,
      responseStatus: 'technical_failed',
      itemScore: null,
      meetsThreshold: null,
      selected: false,
      itemFinalStatus: 'passed',
      feedback: null,
    });
    expect(vocabResponses[1]).toMatchObject({
      responseType: 'language_boost',
      submissionNo: 2,
      academicAttemptNo: 1,
      responseStatus: 'assessed',
      itemScore: '82.5',
      meetsThreshold: true,
      selected: true,
      itemFinalStatus: 'passed',
      feedback: 'Original attempt feedback',
    });
    expect(vocabResponses[1]!.assessedAt).not.toBeNull();
    expect(vocabResponses[2]).toMatchObject({
      submissionNo: null,
      responseStatus: null,
      selected: null,
      itemFinalStatus: 'skipped',
    });

    // Speech metrics: one row per stored measurement, technical failures separate.
    const speech = dataset.speechMetrics;
    expect(speech.map((s) => [s.sourceType, s.measurementStatus])).toEqual([
      ['vocab_attempt', 'technical_failed'],
      ['vocab_attempt', 'valid'],
      ['activity_answer', 'valid'],
      ['conversation', 'valid'],
      ['conversation', 'technical_failed'],
    ]);
    const convValid = speech.find(
      (s) => s.sourceType === 'conversation' && s.measurementStatus === 'valid',
    )!;
    expect(convValid).toMatchObject({
      sessionRef: conv.sessionRef,
      segmentNo: 1,
      accuracyScore: '90.5',
      fluencyScore: '80.25',
      completenessScore: '0',
      prosodyScore: '70',
      pronunciationScore: '88',
      locale: 'en-US',
    });
    const convFailed = speech.find(
      (s) =>
        s.sourceType === 'conversation' &&
        s.measurementStatus === 'technical_failed',
    )!;
    expect(convFailed.accuracyScore).toBeNull();
    expect(convFailed.pronunciationScore).toBeNull();
    const actSpeech = speech.find((s) => s.sourceType === 'activity_answer')!;
    expect(actSpeech).toMatchObject({
      sessionRef: act.sessionRef,
      position: 3,
      submissionNo: 1,
      segmentNo: 1,
      accuracyScore: '85',
      locale: 'en-GB',
    });
    const vocabSpeechValid = speech.find(
      (s) =>
        s.sourceType === 'vocab_attempt' && s.measurementStatus === 'valid',
    )!;
    expect(vocabSpeechValid).toMatchObject({
      sessionRef: vocab.sessionRef,
      position: 1,
      submissionNo: 2,
      segmentNo: 1,
      accuracyScore: '0',
      pronunciationScore: '82.75',
    });
  });

  test('withholds restricted names and question text, excludes withdrawn students', async () => {
    let captured: LecturerXlsxWorkbookInput | null = null;
    const outcome = await generateLecturerXlsxBulkExport({
      db: dbClient.db,
      searchParams: new URLSearchParams(`studentSlug=${studentSlug}`),
      timeZone: 'Asia/Makassar',
      release: { studentName: false, questionText: false },
      renderer: makeRenderer((input) => {
        captured = input;
      }),
    });
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    const { dataset, context } = captured!;
    expect(context.filters).toEqual({
      unitSlug: null,
      scenarioSlug: null,
      activityType: null,
      from: null,
      to: null,
      interactionStatus: null,
      assessmentStatus: null,
      studentFilterApplied: true,
      searchApplied: false,
    });
    expect(dataset.sessions).toHaveLength(4);
    for (const s of dataset.sessions) {
      expect(s.studentName).toBeNull();
    }
    for (const r of dataset.responses) {
      expect(r.questionText).toBeNull();
    }

    const released = await generateLecturerXlsxBulkExport({
      db: dbClient.db,
      searchParams: new URLSearchParams(`studentSlug=${studentSlug}`),
      timeZone: 'Asia/Makassar',
      release: releaseBoth,
      renderer: makeRenderer(),
    });
    expect(released.ok).toBe(true);
    if (released.ok) expect(released.sessionCount).toBe(4);

    let withdrawnCaptured: LecturerXlsxWorkbookInput | null = null;
    const withdrawnOutcome = await generateLecturerXlsxBulkExport({
      db: dbClient.db,
      searchParams: new URLSearchParams(`studentSlug=${withdrawnStudentSlug}`),
      timeZone: 'Asia/Makassar',
      release: releaseBoth,
      renderer: makeRenderer((input) => {
        withdrawnCaptured = input;
      }),
    });
    expect(withdrawnOutcome.ok).toBe(true);
    if (withdrawnOutcome.ok) expect(withdrawnOutcome.sessionCount).toBe(0);
    expect(withdrawnCaptured!.dataset.sessions).toEqual([]);
    expect(withdrawnCaptured!.dataset.dimensions).toEqual([]);
    expect(withdrawnCaptured!.dataset.responses).toEqual([]);
    expect(withdrawnCaptured!.dataset.speechMetrics).toEqual([]);
  });

  test('rejects invalid filters with 422', async () => {
    const outcome = await generateLecturerXlsxBulkExport({
      db: dbClient.db,
      searchParams: new URLSearchParams('scenarioSlug=missing-unit-scenario'),
      timeZone: 'Asia/Makassar',
      release: releaseBoth,
      renderer: makeRenderer(),
    });
    expect(outcome.ok).toBe(false);
    if (!outcome.ok && 'failure' in outcome) {
      expect(outcome.failure.status).toBe(422);
      expect(outcome.failure.code).toBe('VALIDATION_FAILED');
    }
  });

  test('detail supports seeded and real sessions and hides withdrawn ones', async () => {
    for (const activityType of [
      'vocab_focus',
      'activity',
      'conversation',
    ] as const) {
      const slug = rich[activityType].slug;
      let captured: LecturerXlsxWorkbookInput | null = null;
      const outcome = await generateLecturerXlsxDetailExport({
        db: dbClient.db,
        sessionSlug: slug,
        timeZone: 'Asia/Jayapura',
        release: releaseBoth,
        renderer: makeRenderer((input) => {
          captured = input;
        }),
        now: new Date('2026-12-30T22:05:00.000Z'),
      });
      expect(outcome.ok).toBe(true);
      if (!outcome.ok) continue;
      expect(outcome.filename).toBe(
        'i-serve-session-summary-20261230T220500Z.xlsx',
      );
      expect(outcome.sheetNames).toEqual(
        expectedLecturerXlsxSheetNames('detail', activityType),
      );
      expect(captured!.context.scope).toBe('detail');
      expect(captured!.context.filters).toEqual({
        unitSlug: null,
        scenarioSlug: null,
        activityType: null,
        from: null,
        to: null,
        interactionStatus: null,
        assessmentStatus: null,
        studentFilterApplied: false,
        searchApplied: false,
      });
      expect(captured!.dataset.sessions).toHaveLength(1);
      expect(captured!.dataset.sessions[0]!.activityType).toBe(activityType);
    }

    const real = await generateLecturerXlsxDetailExport({
      db: dbClient.db,
      sessionSlug: rich.real.slug,
      timeZone: 'Asia/Makassar',
      release: releaseBoth,
      renderer: makeRenderer(),
    });
    expect(real.ok).toBe(true);

    for (const slug of [rich.withdrawn.slug, newSessionSlug()]) {
      const outcome = await generateLecturerXlsxDetailExport({
        db: dbClient.db,
        sessionSlug: slug,
        timeZone: 'Asia/Makassar',
        release: releaseBoth,
        renderer: makeRenderer(),
      });
      expect(outcome.ok).toBe(false);
      if (!outcome.ok && 'failure' in outcome) {
        expect(outcome.failure.status).toBe(404);
        expect(outcome.failure.code).toBe('RESOURCE_NOT_FOUND');
      }
    }
  });

  test('returns aborted without rendering when the signal is aborted', async () => {
    let rendered = false;
    const controller = new AbortController();
    controller.abort();
    const outcome = await generateLecturerXlsxBulkExport({
      db: dbClient.db,
      searchParams: new URLSearchParams(),
      timeZone: 'Asia/Makassar',
      release: releaseBoth,
      renderer: makeRenderer(() => {
        rendered = true;
      }),
      signal: controller.signal,
    });
    expect(outcome).toEqual({ ok: false, aborted: true });
    expect(rendered).toBe(false);
  });
});

describe('lecturer XLSX endpoint policy and count boundaries', () => {
  test('authorizes independently: disabled, student and any lecturer', async () => {
    const deps = (
      env: Record<string, string | undefined>,
    ): LecturerXlsxHttpDeps => ({
      renderer: makeRenderer(),
      db: dbClient.db,
      env,
    });
    const disabled = await httpModule.handleLecturerXlsxBulkRequest(
      request(),
      deps(handlerEnv({ ENABLE_LECTURER_XLSX_EXPORT: 'false' })),
    );
    expect(disabled.status).toBe(503);
    expect(problemSchema.parse(await disabled.json()).code).toBe(
      'EXPORT_POLICY_REQUIRED',
    );
    expect(disabled.headers.get('cache-control')).toBe('no-store');

    const other = await httpModule.handleLecturerXlsxBulkRequest(
      request('', otherLecturerCookie),
      deps(handlerEnv()),
    );
    expect(other.status).toBe(200);

    const student = await httpModule.handleLecturerXlsxBulkRequest(
      request('', studentCookie),
      deps(handlerEnv()),
    );
    expect(student.status).toBe(403);

    let captured: LecturerXlsxWorkbookInput | null = null;
    const allowed = await httpModule.handleLecturerXlsxBulkRequest(request(), {
      renderer: makeRenderer((input) => {
        captured = input;
      }),
      db: dbClient.db,
      env: handlerEnv(),
    });
    expect(allowed.status).toBe(200);
    expect(allowed.headers.get('content-type')).toBe(LECTURER_XLSX_MIME);
    expect(allowed.headers.get('cache-control')).toBe('no-store');
    expect(allowed.headers.get('x-content-type-options')).toBe('nosniff');
    expect(allowed.headers.get('content-disposition')).toMatch(
      /^attachment; filename="i-serve-lecturer-export-\d{8}T\d{6}Z\.xlsx"$/,
    );
    expect(new Uint8Array(await allowed.arrayBuffer())).toEqual(
      new Uint8Array([80, 75, 3, 4]),
    );
    expect(captured!.context.release).toEqual(releaseBoth);

    const detail = await httpModule.handleLecturerXlsxDetailRequest(
      request('', primaryLecturerCookie),
      rich.activity.slug,
      { renderer: makeRenderer(), db: dbClient.db, env: handlerEnv() },
    );
    expect(detail.status).toBe(200);
    expect(detail.headers.get('content-type')).toBe(LECTURER_XLSX_MIME);
    expect(detail.headers.get('content-disposition')).toMatch(
      /^attachment; filename="i-serve-session-summary-\d{8}T\d{6}Z\.xlsx"$/,
    );

    const detailOther = await httpModule.handleLecturerXlsxDetailRequest(
      request('', otherLecturerCookie),
      rich.real.slug,
      { renderer: makeRenderer(), db: dbClient.db, env: handlerEnv() },
    );
    expect(detailOther.status).toBe(200);

    const detailStudent = await httpModule.handleLecturerXlsxDetailRequest(
      request('', studentCookie),
      rich.real.slug,
      { renderer: makeRenderer(), db: dbClient.db, env: handlerEnv() },
    );
    expect(detailStudent.status).toBe(403);
  });

  test('accepts exactly 1500 eligible sessions and rejects 1501 with localized 413', async () => {
    const prefix = `cap-${Date.now().toString(36)}`;
    const insertRows = async (count: number, start: number) => {
      await sql.begin(async (tx) => {
        await tx`
          INSERT INTO app.practice_sessions (
            student_id, slug, unit_version_id, scenario_version_id,
            activity_configuration_version_id, activity_type,
            ai_configuration_version_id, creation_key, interaction_status,
            synthetic, created_at, updated_at
          )
          SELECT
            ${studentId},
            'ses-' || md5(${prefix} || ':' || i::text),
            ${capFixture.unitVersionId}, ${capFixture.scenarioVersionId},
            ${capFixture.configurationVersionId}, 'conversation',
            ${capFixture.aiConfigurationVersionId},
            ${prefix} || ':' || i,
            'created', true,
            '2026-12-11T00:00:00.000Z'::timestamptz + (i || ' seconds')::interval,
            '2026-12-11T00:00:00.000Z'::timestamptz + (i || ' seconds')::interval
          FROM generate_series(${start}, ${start + count - 1}) AS series(i)
        `;
        await tx`
          INSERT INTO app.conversation_sessions (session_id)
          SELECT id FROM app.practice_sessions
           WHERE creation_key LIKE ${`${prefix}:%`}
          ON CONFLICT DO NOTHING
        `;
      });
    };
    const search = new URLSearchParams(`unitSlug=${capFixture.unitSlug}`);
    await insertRows(1500, 1);
    let renderedAtCap = 0;
    const atCap = await generateLecturerXlsxBulkExport({
      db: dbClient.db,
      searchParams: search,
      timeZone: 'Asia/Makassar',
      release: releaseBoth,
      renderer: makeRenderer(() => {
        renderedAtCap += 1;
      }),
    });
    expect(atCap.ok).toBe(true);
    if (atCap.ok) expect(atCap.sessionCount).toBe(1500);
    expect(renderedAtCap).toBe(1);

    await insertRows(1, 1501);
    let renderedOver = 0;
    const over = await generateLecturerXlsxBulkExport({
      db: dbClient.db,
      searchParams: search,
      timeZone: 'Asia/Makassar',
      release: releaseBoth,
      renderer: makeRenderer(() => {
        renderedOver += 1;
      }),
    });
    expect(over.ok).toBe(false);
    if (!over.ok && 'failure' in over) {
      expect(over.failure.status).toBe(413);
      expect(over.failure.code).toBe('PAYLOAD_TOO_LARGE');
    }
    expect(renderedOver).toBe(0);

    const localized = await httpModule.handleLecturerXlsxBulkRequest(
      request(`?unitSlug=${capFixture.unitSlug}`, localeLecturerCookie),
      { renderer: makeRenderer(), db: dbClient.db, env: handlerEnv() },
    );
    expect(localized.status).toBe(413);
    const problem = problemSchema.parse(await localized.json());
    expect(problem.code).toBe('PAYLOAD_TOO_LARGE');
    expect(problem.detail).toContain('batas 1500 sesi');
    expect(localized.headers.get('content-type')).toContain(
      'application/problem+json',
    );
  });
});
