import { expect, test, type Page } from '@playwright/test';
import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { SQL } from 'bun';
import { randomUUID } from 'node:crypto';
import { PgBoss, fromBunSql } from 'pg-boss';
import { e2eDatabaseUrl } from '../../tests/integration/helpers';
import { LECTURER_EMAIL, LECTURER_PASSWORD, requireEnv } from './accounts';
import { registerStudent, signIn, signOut, uniqueStudentEmail } from './auth';
import { createPracticeSession } from './browser-fixtures';
import { startTestSmtpServer } from '../../tests/setup/test-smtp-server';

const MOCK_LIVE_SCRIPT = {
  chunksPerResponse: 2,
  chunkBytes: 320,
  chunkDelayMs: 5,
  framesPerStudentTurn: 2,
  resetTurnCounterOnSilence: true,
  simulationEventsOnTurn: [
    {
      turn: 1,
      eventKey: 'reservation_confirmed',
      outcomeKey: 'details_confirmed',
    },
    { turn: 3, eventKey: 'reservation_changed', outcomeKey: 'details_changed' },
    {
      turn: 5,
      eventKey: 'reservation_reconfirmed',
      outcomeKey: 'details_reconfirmed',
    },
  ],
  objectiveSignalsOnTurn: [
    {
      turn: 2,
      objectiveKey: 'capture-details',
      status: 'met',
      evidence: [
        { eventKey: 'reservation_confirmed', outcomeKey: 'details_confirmed' },
      ],
    },
    {
      turn: 4,
      objectiveKey: 'capture-details',
      status: 'met',
      evidence: [
        { eventKey: 'reservation_confirmed', outcomeKey: 'details_confirmed' },
      ],
    },
    {
      turn: 6,
      objectiveKey: 'capture-details',
      status: 'met',
      evidence: [
        {
          eventKey: 'reservation_reconfirmed',
          outcomeKey: 'details_reconfirmed',
        },
      ],
    },
    { turn: 7, objectiveKey: 'close-call', status: 'met' },
  ],
};

export function baseUrl(): string {
  return (
    process.env.E2E_BASE_URL ??
    `http://127.0.0.1:${process.env.E2E_PORT ?? '3410'}`
  );
}

async function withSql<T>(work: (sql: SQL) => Promise<T>): Promise<T> {
  const sql = new SQL(e2eDatabaseUrl(), { max: 1 });
  try {
    return await work(sql);
  } finally {
    await sql.close({ timeout: 1 });
  }
}

export function workerEnv(
  smtpPort: string,
): NodeJS.ProcessEnv & { NODE_ENV: 'production' } {
  const secret = process.env.BETTER_AUTH_SECRET;
  if (!secret) throw new Error('BETTER_AUTH_SECRET is required for H5R worker');
  return {
    NODE_ENV: 'production',
    PATH: process.env.PATH ?? '',
    HOME: process.env.HOME ?? '',
    TMPDIR: process.env.TMPDIR ?? '',
    TMP: process.env.TMP ?? '',
    TEMP: process.env.TEMP ?? '',
    TZ: process.env.TZ ?? '',
    LANG: process.env.LANG ?? '',
    LC_ALL: process.env.LC_ALL ?? '',
    DATABASE_URL: e2eDatabaseUrl(),
    BETTER_AUTH_SECRET: secret,
    BETTER_AUTH_URL: baseUrl(),
    ...(process.env.TEMPORARY_EVIDENCE_DIR
      ? { TEMPORARY_EVIDENCE_DIR: process.env.TEMPORARY_EVIDENCE_DIR }
      : {}),
    ASSET_STORAGE_DRIVER: 'mock',
    AI_ALLOW_SYNTHETIC_IN_PRODUCTION: 'true',
    AI_PROVIDER_MODE: 'mock',
    AI_LIVE_MODE: 'mock',
    AI_EVALUATOR_MODE: 'mock',
    AI_SPEECH_MODE: 'mock',
    AI_TTS_MODE: 'mock',
    ISE_MOCK_LIVE_SCRIPT_JSON: JSON.stringify(MOCK_LIVE_SCRIPT),
    GEMINI_API_KEY: '',
    GEMINI_LIVE_MODEL: '',
    GEMINI_EVALUATOR_MODEL: '',
    GEMINI_TTS_MODEL: '',
    AZURE_SPEECH_KEY: '',
    AZURE_SPEECH_REGION: '',
    AZURE_SPEECH_ENDPOINT: '',
    ENABLE_QUEUE_DISPATCH: 'false',
    SMTP_HOST: '127.0.0.1',
    SMTP_PORT: smtpPort,
    SMTP_SECURE: 'false',
    SMTP_USER: 'e2e',
    SMTP_PASSWORD: 'e2e',
    EMAIL_FROM_NAME: 'i-serve e2e',
    EMAIL_FROM_ADDRESS: 'noreply@example.test',
    ISERVE_E2E_SPEECH_FIXTURES: 'true',
    ASSESSMENT_RECONCILE_INTERVAL_MS: '250',
    LOG_LEVEL: 'info',
  };
}

export function startWorker(
  env: NodeJS.ProcessEnv & { NODE_ENV: 'production' },
): ChildProcessWithoutNullStreams {
  return spawn('bun', ['scripts/runtime/start-worker.ts'], {
    cwd: process.cwd(),
    env,
    stdio: 'pipe',
  });
}

export function waitForWorkerReady(
  worker: ChildProcessWithoutNullStreams,
): Promise<void> {
  return new Promise((resolve, reject) => {
    let output = '';
    const timer = setTimeout(() => {
      cleanup();
      reject(new Error(`Worker readiness timed out: ${output.slice(-500)}`));
    }, 25_000);
    const onData = (chunk: Buffer) => {
      output += chunk.toString('utf8');
      if (output.includes('Background worker ready')) {
        cleanup();
        resolve();
      }
    };
    const onExit = (code: number | null) => {
      cleanup();
      reject(
        new Error(
          `Worker exited before ready (${code}): ${output.slice(-500)}`,
        ),
      );
    };
    const cleanup = () => {
      clearTimeout(timer);
      worker.stdout.off('data', onData);
      worker.stderr.off('data', onData);
      worker.off('exit', onExit);
    };
    worker.stdout.on('data', onData);
    worker.stderr.on('data', onData);
    worker.once('exit', onExit);
  });
}

export async function stopWorker(
  worker: ChildProcessWithoutNullStreams,
): Promise<void> {
  if (worker.exitCode !== null) return;
  worker.kill('SIGTERM');
  const exited = new Promise<void>((resolve) =>
    worker.once('exit', () => resolve()),
  );
  const timedOut = await Promise.race([
    exited.then(() => false),
    new Promise<boolean>((resolve) => setTimeout(() => resolve(true), 8_000)),
  ]);
  if (timedOut && worker.exitCode === null) worker.kill('SIGKILL');
}

export async function signInAsLecturer(page: Page): Promise<void> {
  await page.goto('/login');
  await signIn(
    page,
    requireEnv(LECTURER_EMAIL, 'BOOTSTRAP_LECTURER_EMAIL'),
    requireEnv(LECTURER_PASSWORD, 'BOOTSTRAP_LECTURER_PASSWORD'),
  );
  await expect(page).toHaveURL(/\/admin(\?|$)/);
}

export async function completeConversationViaBrowser(
  page: Page,
): Promise<void> {
  await page.goto(
    '/app/learning/telephone-courtesy/reservation-call/conversation',
  );
  await page.getByRole('button', { name: 'Start conversation' }).click();
  await expect(page).toHaveURL(/\/conversation\/live(\?|$)/);
  const studentTurn = page.getByRole('button', { name: 'Student turn' });
  await studentTurn.click();
  await expect(
    page.getByRole('button', { name: 'Interrupt Guest (barge-in)' }),
  ).toBeVisible();
  await studentTurn.click();
  await page.getByRole('button', { name: 'End call' }).click();
  await page.getByRole('button', { name: 'Finish conversation' }).click();
  await expect(
    page.getByText('Post-session assessment pending', { exact: true }).first(),
  ).toBeVisible();
}

export async function signInAsNewStudent(page: Page): Promise<string> {
  const email = uniqueStudentEmail();
  await page.goto('/login');
  await registerStudent(page, 'QA H5R Student', email);
  await expect(page).toHaveURL(/\/app(\?|$)/);
  return email;
}

export interface H5rResultRow {
  status: string;
  final_score: string | null;
  assessed_at: string | null;
  failure_code: string | null;
  synthetic: boolean;
  activity_type: string;
}

export async function readResultRow(slug: string): Promise<H5rResultRow> {
  return withSql(async (sql) => {
    const rows = await sql`
      SELECT ar.status, ar.final_score, ar.assessed_at, ar.failure_code,
             ps.synthetic, ps.activity_type
        FROM app.assessment_results ar
        JOIN app.practice_sessions ps ON ps.id = ar.session_id
       WHERE ps.slug = ${slug}
       LIMIT 1
    `;
    expect(rows.length).toBe(1);
    return rows[0] as unknown as Awaited<ReturnType<typeof readResultRow>>;
  });
}

export async function waitForTerminalRow(
  slug: string,
  statuses: string[],
): Promise<H5rResultRow> {
  const deadline = Date.now() + 30_000;
  let last: H5rResultRow | null = null;
  while (Date.now() < deadline) {
    last = await readResultRow(slug);
    if (statuses.includes(last.status)) return last;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error(`Session ${slug} stayed at ${JSON.stringify(last)}`);
}

export async function createConversation(
  page: Page,
  key: string,
): Promise<string> {
  const created = await page.request.post('/api/v1/sessions', {
    headers: { 'idempotency-key': `h5r-conv-${key}-${randomUUID()}` },
    data: {
      unitSlug: 'telephone-courtesy',
      scenarioSlug: 'reservation-call',
      activityType: 'conversation',
    },
  });
  expect(
    created.ok(),
    `session creation failed (${created.status()}): ${await created.text()}`,
  ).toBe(true);
  const createdBody = (await created.json()) as {
    summary?: { status?: { sessionSlug?: string } };
  };
  const slug = createdBody.summary?.status?.sessionSlug;
  expect(slug).toBeTruthy();
  return slug!;
}

export async function completeConversation(
  page: Page,
  slug: string,
): Promise<void> {
  for (let turn = 1; turn <= 7; turn += 1) {
    const response = await page.request.post(
      `/api/v1/sessions/${slug}/conversation/responses`,
      {
        headers: { 'idempotency-key': `h5r-turn-${slug}-${turn}` },
        data: {
          clientTurnId: `h5r-turn-${slug}-${turn}`,
          transcript: `Synthetic hospitality response turn ${turn}.`,
        },
      },
    );
    expect(response.ok(), `turn ${turn} failed: ${await response.text()}`).toBe(
      true,
    );
    const body = (await response.json()) as {
      data?: { turnEnded?: boolean; final?: boolean };
      turnEnded?: boolean;
      final?: boolean;
    };
    if (turn === 7) break;
    expect(body.data?.turnEnded ?? body.turnEnded ?? true).toBe(true);
  }
  const finished = await page.request.post(`/api/v1/sessions/${slug}/finish`, {
    headers: { 'idempotency-key': `h5r-finish-${slug}` },
    data: {},
  });
  expect(finished.ok(), `finish failed: ${await finished.text()}`).toBe(true);
}

export async function createBoss(): Promise<PgBoss> {
  const sql = new SQL(e2eDatabaseUrl(), { max: 2 });
  const boss = new PgBoss({
    db: fromBunSql(sql),
    schema: 'pgboss',
    supervise: false,
    schedule: false,
    registerInstance: false,
    migrate: false,
    createSchema: false,
  });
  await boss.start();
  return boss;
}

/** Finds the newest session of an activity type owned by the signed-in student. */
export async function latestSessionSlug(
  page: Page,
  activityType: 'conversation' | 'activity' | 'vocab_focus',
): Promise<string> {
  const unitSlug =
    activityType === 'vocab_focus' ? 'vocab-focus-b05' : 'catch-the-point';
  const scenarioSlug =
    activityType === 'vocab_focus' ? 'vocab-learning' : 'categorized-activity';
  const response = await page.request.get(
    `/api/v1/sessions?unitSlug=${unitSlug}&scenarioSlug=${scenarioSlug}&activityType=${activityType}`,
  );
  expect(response.ok()).toBe(true);
  const body = (await response.json()) as {
    items: Array<{ status: { sessionSlug: string } }>;
  };
  expect(body.items.length).toBeGreaterThan(0);
  return body.items[0]!.status.sessionSlug;
}

/** Creates a finished conversation on the Catch the Point scenario to satisfy its prerequisite. */
export async function satisfyCatchPrerequisite(
  page: Page,
  key: string,
): Promise<string> {
  const created = await page.request.post('/api/v1/sessions', {
    headers: { 'idempotency-key': `h5r-catch-pre-${key}-${randomUUID()}` },
    data: {
      unitSlug: 'catch-the-point',
      scenarioSlug: 'categorized-activity',
      activityType: 'conversation',
    },
  });
  expect(
    created.ok(),
    `prerequisite create failed: ${await created.text()}`,
  ).toBe(true);
  const createdBody = (await created.json()) as {
    summary: { status: { sessionSlug: string } };
  };
  const slug = createdBody.summary.status.sessionSlug;
  const detail = await page.request.get(`/api/v1/sessions/${slug}`);
  expect(detail.ok()).toBe(true);
  const etag = detail.headers()['etag'];
  expect(etag).toBeTruthy();
  const finished = await page.request.post(`/api/v1/sessions/${slug}/finish`, {
    headers: {
      'idempotency-key': `h5r-catch-pre-fin-${slug}`,
      'if-match': etag!,
    },
    data: {},
  });
  expect(
    finished.ok(),
    `prerequisite finish failed: ${await finished.text()}`,
  ).toBe(true);
  return slug;
}

/** Creates a Catch the Point activity session via its real API path. */
export async function createCatchActivity(
  page: Page,
  key: string,
): Promise<string> {
  const created = await page.request.post('/api/v1/sessions', {
    headers: { 'idempotency-key': `h5r-act-${key}-${randomUUID()}` },
    data: {
      unitSlug: 'catch-the-point',
      scenarioSlug: 'categorized-activity',
      activityType: 'activity',
    },
  });
  expect(created.ok(), `activity create failed: ${await created.text()}`).toBe(
    true,
  );
  const createdBody = (await created.json()) as {
    summary: { status: { sessionSlug: string }; activityType: string };
    progress: {
      questions: Array<{
        position: number;
        questionType: string | null;
        accepted: boolean;
      }>;
    };
  };
  expect(createdBody.summary.status.sessionSlug).toBeTruthy();
  return createdBody.summary.status.sessionSlug;
}

/** Submits a recognized Boolean True/False answer to a true_false slot. */
export async function submitBooleanAnswer(
  page: Page,
  slug: string,
  position: number,
  value: boolean,
): Promise<void> {
  const detail = await page.request.get(`/api/v1/sessions/${slug}`);
  expect(detail.ok()).toBe(true);
  const etag = detail.headers()['etag'];
  expect(etag).toBeTruthy();
  const response = await page.request.post(
    `/api/v1/sessions/${slug}/activity/questions/${position}/answers`,
    {
      headers: {
        'content-type': 'application/json',
        'idempotency-key': `h5r-bool-${slug}-${position}-${randomUUID()}`,
        'if-match': etag!,
      },
      data: { value },
    },
  );
  expect(
    response.ok(),
    `boolean submit failed (${response.status()}): ${await response.text()}`,
  ).toBe(true);
}

/** Submits a short PCM WAV upload to a spoken activity slot. */
export async function submitSpokenAnswer(
  page: Page,
  slug: string,
  position: number,
): Promise<void> {
  const detail = await page.request.get(`/api/v1/sessions/${slug}`);
  expect(detail.ok()).toBe(true);
  const etag = detail.headers()['etag'];
  expect(etag).toBeTruthy();
  const wav = buildSilentWav();
  const response = await page.request.post(
    `/api/v1/sessions/${slug}/activity/questions/${position}/answers`,
    {
      headers: {
        'idempotency-key': `h5r-spoken-${slug}-${position}-${randomUUID()}`,
        'if-match': etag!,
      },
      multipart: {
        audio: {
          name: 'answer.wav',
          mimeType: 'audio/wav',
          buffer: wav,
        },
      },
    },
  );
  expect(
    response.ok(),
    `spoken submit failed (${response.status()}): ${await response.text()}`,
  ).toBe(true);
}

function buildSilentWav(): Buffer {
  const sampleRate = 16_000;
  const samples = 16_000;
  const dataBytes = samples * 2;
  const wav = Buffer.alloc(44 + dataBytes);
  wav.write('RIFF', 0);
  wav.writeUInt32LE(36 + dataBytes, 4);
  wav.write('WAVE', 8);
  wav.write('fmt ', 12);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(sampleRate, 24);
  wav.writeUInt32LE(sampleRate * 2, 28);
  wav.writeUInt16LE(2, 32);
  wav.writeUInt16LE(16, 34);
  wav.write('data', 36);
  wav.writeUInt32LE(dataBytes, 40);
  return wav;
}

/** Finishes a practice session using its current ETag. */
export async function finishSession(page: Page, slug: string): Promise<void> {
  const detail = await page.request.get(`/api/v1/sessions/${slug}`);
  expect(detail.ok()).toBe(true);
  const etag = detail.headers()['etag'];
  expect(etag).toBeTruthy();
  const response = await page.request.post(`/api/v1/sessions/${slug}/finish`, {
    headers: {
      'idempotency-key': `h5r-fin-${slug}-${randomUUID()}`,
      'if-match': etag!,
    },
    data: {},
  });
  expect(
    response.ok(),
    `finish failed (${response.status()}): ${await response.text()}`,
  ).toBe(true);
}

/** Creates a Vocab Focus session via its real API path. */
export async function createVocabSession(
  page: Page,
  key: string,
): Promise<string> {
  const created = await page.request.post('/api/v1/sessions', {
    headers: { 'idempotency-key': `h5r-vocab-${key}-${randomUUID()}` },
    data: {
      unitSlug: 'vocab-focus-b05',
      scenarioSlug: 'vocab-learning',
      activityType: 'vocab_focus',
    },
  });
  expect(created.ok(), `vocab create failed: ${await created.text()}`).toBe(
    true,
  );
  const body = (await created.json()) as {
    summary: { status: { sessionSlug: string } };
  };
  expect(body.summary.status.sessionSlug).toBeTruthy();
  return body.summary.status.sessionSlug;
}

/** Submits a silent PCM WAV reading for one Vocab Focus item. */
export async function submitVocabAttempt(
  page: Page,
  slug: string,
  position: number,
): Promise<void> {
  const detail = await page.request.get(`/api/v1/sessions/${slug}`);
  expect(detail.ok()).toBe(true);
  const etag = detail.headers()['etag'];
  expect(etag).toBeTruthy();
  const response = await page.request.post(
    `/api/v1/sessions/${slug}/vocab-focus/items/${position}/attempts`,
    {
      headers: {
        'idempotency-key': `h5r-vocab-att-${slug}-${position}-${randomUUID()}`,
        'if-match': etag!,
      },
      multipart: {
        audio: {
          name: 'reading.wav',
          mimeType: 'audio/wav',
          buffer: buildSilentWav(),
        },
      },
    },
  );
  expect(
    response.ok(),
    `vocab attempt failed (${response.status()}): ${await response.text()}`,
  ).toBe(true);
}

/** Waits for the worker-persisted assessment row to reach a terminal status. */
export async function waitForResultStatus(
  slug: string,
  statuses: string[],
  timeoutMs = 30_000,
): Promise<H5rResultRow> {
  const deadline = Date.now() + timeoutMs;
  let last: H5rResultRow | null = null;
  while (Date.now() < deadline) {
    last = await readResultRow(slug);
    if (statuses.includes(last.status)) return last;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error(`Session ${slug} stayed at ${JSON.stringify(last)}`);
}

/** Sets temporary_evidence_refs.expires_at to the past for an EVIDENCE_EXPIRED run. */
export async function expireEvidenceRefs(sessionSlug: string): Promise<void> {
  await withSql(async (sql) => {
    await sql`
      UPDATE app.temporary_evidence_refs
         SET created_at = now() - interval '2 minutes',
             expires_at = now() - interval '1 minute'
       WHERE session_id = (SELECT id FROM app.practice_sessions WHERE slug = ${sessionSlug})
    `;
  });
}

/** Reads the stored accepted boolean answer values for a Catch the Point session. */
export async function readBooleanAnswers(slug: string): Promise<boolean[]> {
  return withSql(async (sql) => {
    const rows = await sql`
      SELECT aa.boolean_value
        FROM app.activity_answers aa
        JOIN app.activity_session_questions AS asq
          ON asq.id = aa.session_question_id
        JOIN app.practice_sessions ps ON ps.id = asq.session_id
       WHERE ps.slug = ${slug}
         AND aa.status = 'accepted'
         AND aa.boolean_value IS NOT NULL
       ORDER BY asq.position
    `;
    return (rows as Array<{ boolean_value: boolean | null }>).map((row) =>
      Boolean(row.boolean_value),
    );
  });
}

/** Enqueues a real assessment job onto the pg-boss queue owned by the worker. */
export async function enqueueAssessment(
  queue: 'conversation' | 'activity' | 'vocab',
  slug: string,
): Promise<void> {
  const boss = await createBoss();
  try {
    const sessionId = await withSql(async (sql) => {
      const rows = await sql`
        SELECT id FROM app.practice_sessions WHERE slug = ${slug} LIMIT 1
      `;
      expect(rows.length).toBe(1);
      return String(rows[0]!.id);
    });
    const queueName =
      queue === 'conversation'
        ? 'assess-conversation'
        : queue === 'activity'
          ? 'assess-activity'
          : 'assess-vocab';
    const payload = { sessionId };
    await ensureQueues(boss);
    await boss.send(queueName, payload, { singletonKey: sessionId });
  } finally {
    await boss.stop({ graceful: false, close: false });
  }
}

async function ensureQueues(boss: PgBoss): Promise<void> {
  await boss.createQueue('assess-conversation', { policy: 'short' });
  await boss.createQueue('assess-activity', { policy: 'short' });
  await boss.createQueue('assess-vocab', { policy: 'short' });
  await boss.createQueue('cleanup-evidence', { policy: 'short' });
  await boss.createQueue('recompute-statistics', { policy: 'short' });
}

/** Reads session status fields used to drive UI refresh assertions. */
export async function readSessionStatus(slug: string): Promise<{
  interaction_status: string;
  poll_after_ms: number | null;
}> {
  return withSql(async (sql) => {
    const rows = await sql`
      SELECT ps.interaction_status,
             CASE
               WHEN ps.interaction_status <> 'finished' THEN NULL
               WHEN ar.status IS NULL OR ar.status IN ('pending', 'processing')
                 OR ar.feedback_status IN ('pending', 'processing') THEN 1200
               ELSE NULL
             END AS poll_after_ms
        FROM app.practice_sessions ps
        LEFT JOIN app.assessment_results ar ON ar.session_id = ps.id
       WHERE ps.slug = ${slug}
       LIMIT 1
    `;
    expect(rows.length).toBe(1);
    return {
      interaction_status: String(rows[0]!.interaction_status),
      poll_after_ms:
        rows[0]!.poll_after_ms === null ? null : Number(rows[0]!.poll_after_ms),
    };
  });
}
