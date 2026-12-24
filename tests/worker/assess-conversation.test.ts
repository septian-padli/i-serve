import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { Writable } from 'node:stream';
import { SQL } from 'bun';
import { WebSocket } from 'ws';
import {
  connectionTicketSchema,
  conversationSessionSchema,
  resultDetailSchema,
  sessionStatusSchema,
  type ServerEvent,
} from '../../src/contracts/dto';
import { MockGeminiEvaluatorAdapter } from '../../src/infrastructure/ai/evaluator/mock-gemini-evaluator-adapter';
import { MockLiveAdapter } from '../../src/infrastructure/ai/live/mock-live-adapter';
import { MockAzureSpeechAdapter } from '../../src/infrastructure/ai/speech/mock-azure-speech-adapter';
import { MemoryEvidenceStore } from '../../src/infrastructure/evidence/memory-evidence-store';
import { createLogger } from '../../src/infrastructure/observability/logger';
import {
  createQueueBoss,
  enqueueAssessConversation,
} from '../../src/infrastructure/queue/boss';
import { encodeBinaryAudioFrame } from '../../src/realtime/binary-frame';
import { CONVERSATION_WS_SUBPROTOCOL } from '../../src/realtime/upgrade-auth';
import { createConversationWorker } from '../../src/worker';
import { processAssessConversationJob } from '../../src/worker/handlers/assess-conversation';
import { sweepOrphanedEvidence } from '../../src/worker/handlers/cleanup-evidence';
import { runMigrations } from '../../scripts/database/migrate';
import { createPublishedConversationFixture } from '../conversation/helpers/sealed-fixture';
import { qaDatabaseUrl } from '../integration/helpers';
import { markFixtureAccountVerified } from '../auth/support/verified-accounts';

const BASE_URL = 'http://localhost:3000';
const originalDevUrl = process.env.DATABASE_URL;
const qaUrl = qaDatabaseUrl();
process.env.DATABASE_URL = qaUrl;

type AuthModule = typeof import('../../src/infrastructure/auth');
type AuthDbModule = typeof import('../../src/infrastructure/auth/database');
type SessionsRoute = typeof import('../../src/app/api/v1/sessions/route');
type StatusRoute =
  typeof import('../../src/app/api/v1/sessions/[sessionSlug]/status/route');
type ResultRoute =
  typeof import('../../src/app/api/v1/sessions/[sessionSlug]/result/route');
type TicketRoute =
  typeof import('../../src/app/api/v1/sessions/[sessionSlug]/conversation/ticket/route');
type TicketService =
  typeof import('../../src/features/conversation/ticket-service');
type GatewayModule = typeof import('../../src/realtime/server');

let sql: SQL;
let auth: AuthModule;
let authDb: AuthDbModule;
let sessionsRoute: SessionsRoute;
let statusRoute: StatusRoute;
let resultRoute: ResultRoute;
let ticketRoute: TicketRoute;
let ticketService: TicketService;
let gatewayMod: GatewayModule;
let studentCookie = '';
const password = 'Correct-Horse-Battery-9';

function cookieHeader(response: Response): string {
  return response.headers
    .getSetCookie()
    .map((value) => value.split(';', 1)[0])
    .filter(Boolean)
    .join('; ');
}

async function createStudentCookie(
  email: string,
  name: string,
): Promise<string> {
  const response = await auth.getAuth().api.signUpEmail({
    body: { email, password, name },
    headers: new Headers({ origin: BASE_URL }),
    asResponse: true,
  });
  expect(response.status).toBe(200);
  expect(cookieHeader(response)).toBe('');
  await markFixtureAccountVerified(auth.getAuthDb(), email);
  // Registration issues no session until the address is verified.
  const signInResponse = await auth.getAuth().api.signInEmail({
    body: { email, password },
    headers: new Headers({ origin: BASE_URL }),
    asResponse: true,
  });
  expect(signInResponse.status).toBe(200);
  return cookieHeader(signInResponse);
}

async function createSessionAndFinishViaWs(params: {
  unitSlug: string;
  scenarioSlug: string;
  evidenceStore: MemoryEvidenceStore;
}): Promise<{ sessionId: string; sessionSlug: string }> {
  const createRes = await sessionsRoute.POST(
    new Request(`${BASE_URL}/api/v1/sessions`, {
      method: 'POST',
      headers: {
        origin: BASE_URL,
        cookie: studentCookie,
        'idempotency-key': `e2e-${crypto.randomUUID()}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        unitSlug: params.unitSlug,
        scenarioSlug: params.scenarioSlug,
        activityType: 'conversation',
      }),
    }),
  );
  expect(createRes.status).toBe(201);
  const created = conversationSessionSchema.parse(await createRes.json());
  const sessionSlug = created.summary.status.sessionSlug;

  const ticketRes = await ticketRoute.POST(
    new Request(
      `${BASE_URL}/api/v1/sessions/${sessionSlug}/conversation/ticket`,
      {
        method: 'POST',
        headers: { origin: BASE_URL, cookie: studentCookie },
      },
    ),
    { params: Promise.resolve({ sessionSlug }) },
  );
  expect(ticketRes.status).toBe(200);
  const ticket = connectionTicketSchema.parse(await ticketRes.json());

  const gateway = await gatewayMod.createConversationGateway({
    db: authDb.getAuthDb(),
    ticketStore: ticketService.getTicketStore(),
    evidenceStore: params.evidenceStore,
    liveAdapter: new MockLiveAdapter({ framesPerStudentTurn: 1 }),
  });

  try {
    const events: ServerEvent[] = [];
    const {
      promise: donePromise,
      resolve,
      reject,
    } = Promise.withResolvers<void>();

    const ws = new WebSocket(
      `ws://127.0.0.1:${gateway.port}/ws/v1/conversation/${sessionSlug}`,
      [CONVERSATION_WS_SUBPROTOCOL],
      { headers: { origin: BASE_URL, cookie: studentCookie } },
    );

    ws.on('error', reject);
    ws.on('message', (data, isBinary) => {
      if (isBinary) return;
      const evt = JSON.parse(data.toString()) as ServerEvent;
      events.push(evt);
      if (evt.type === 'terminal') {
        resolve();
      }
    });

    await new Promise<void>((res, rej) => {
      ws.once('open', () => res());
      ws.once('error', rej);
    });

    ws.send(
      JSON.stringify({
        type: 'hello',
        sequence: '1',
        payload: {
          protocolVersion: '1.0',
          ticket: ticket.ticket,
          supportedInputFormats: [
            {
              codec: 'pcm_s16le',
              sampleRateHz: 16000,
              channels: 1,
              frameDurationMs: 20,
            },
          ],
          supportedOutputFormats: [
            {
              codec: 'pcm_s16le',
              sampleRateHz: 24000,
              channels: 1,
              frameDurationMs: 20,
            },
          ],
          resumeAfterServerSequence: null,
        },
      }),
    );

    // Wait until ready event arrives
    for (let i = 0; i < 40; i += 1) {
      if (events.some((e) => e.type === 'ready')) break;
      await Bun.sleep(20);
    }

    // Send 2 student audio frames + finish
    for (const seq of [1n, 2n]) {
      ws.send(
        encodeBinaryAudioFrame({
          audioSequence: seq,
          playbackGeneration: 0n,
          captureOffsetMs: seq * 20n,
          payload: new Uint8Array(640).fill(Number(seq)),
        }),
        { binary: true },
      );
    }

    for (let i = 0; i < 40; i += 1) {
      if (
        events.filter((e) => e.type === 'audio_ack').length >= 2 &&
        events.some((e) => e.type === 'playback_start')
      ) {
        break;
      }
      await Bun.sleep(20);
    }

    ws.send(
      JSON.stringify({
        type: 'finish',
        sequence: '2',
        payload: { expectedStateRevision: '1' },
      }),
    );

    await donePromise;
    ws.close();

    const [sessionRow] = await sql`
      SELECT id FROM app.practice_sessions WHERE slug = ${sessionSlug}
    `;
    return { sessionId: sessionRow.id, sessionSlug };
  } finally {
    await gateway.close();
  }
}

beforeAll(async () => {
  sql = new SQL(qaUrl, { max: 3 });
  await sql`DROP SCHEMA IF EXISTS app CASCADE`;
  await sql`DROP SCHEMA IF EXISTS drizzle CASCADE`;
  await sql`DROP SCHEMA IF EXISTS pgboss CASCADE`;
  await runMigrations(qaUrl);

  auth = await import('../../src/infrastructure/auth');
  authDb = await import('../../src/infrastructure/auth/database');
  sessionsRoute = await import('../../src/app/api/v1/sessions/route');
  statusRoute =
    await import('../../src/app/api/v1/sessions/[sessionSlug]/status/route');
  resultRoute =
    await import('../../src/app/api/v1/sessions/[sessionSlug]/result/route');
  ticketRoute =
    await import('../../src/app/api/v1/sessions/[sessionSlug]/conversation/ticket/route');
  ticketService =
    await import('../../src/features/conversation/ticket-service');
  gatewayMod = await import('../../src/realtime/server');

  studentCookie = await createStudentCookie(
    `worker.${Date.now().toString(36)}@example.test`,
    'Worker E2E Student',
  );
}, 30_000);

afterAll(async () => {
  await sql`DROP SCHEMA IF EXISTS pgboss CASCADE`;
  await authDb.closeAuthDatabase();
  await auth.closeAuth();
  await sql.close({ timeout: 1 });
  process.env.DATABASE_URL = originalDevUrl;
});

describe('Phase 3 pg-boss assessment worker & E2E pipeline', () => {
  test('runs REST -> WS -> pg-boss worker -> GET /status & GET /result cleanly and enforces idempotency + evidence purge', async () => {
    const fixture = await createPublishedConversationFixture(sql, {
      synthetic: true,
      initiator: 'ai',
    });
    const evidenceStore = new MemoryEvidenceStore();
    const speechAdapter = new MockAzureSpeechAdapter({ defaultMode: 'valid' });
    const evaluatorAdapter = new MockGeminiEvaluatorAdapter({
      defaultStep: { mode: 'worked_example' },
    });

    const { sessionId, sessionSlug } = await createSessionAndFinishViaWs({
      unitSlug: fixture.unitSlug,
      scenarioSlug: fixture.scenarioSlug,
      evidenceStore,
    });

    const boss = createQueueBoss(sql);
    await boss.start();
    const recomputed: string[] = [];
    const worker = createConversationWorker({
      db: authDb.getAuthDb(),
      boss,
      evidenceStore,
      speechAdapter,
      evaluatorAdapter,
      pollingIntervalSeconds: 0.5,
      onStatisticsRecomputed: (id) => {
        recomputed.push(id);
      },
    });
    await worker.start();

    try {
      const jobId = await enqueueAssessConversation(boss, { sessionId });
      expect(jobId).toBeString();

      // Duplicate enqueue with identical singletonKey deduplicates cleanly while queued
      await enqueueAssessConversation(boss, { sessionId });

      // Poll until worker commits result & enqueues statistics recompute
      let terminalStatus = '';
      for (let i = 0; i < 80; i += 1) {
        const [ar] = await sql`
            SELECT status FROM app.assessment_results WHERE session_id = ${sessionId}
          `;
        terminalStatus = ar.status;
        if (terminalStatus === 'completed' && recomputed.length >= 1) break;
        await Bun.sleep(50);
      }
      expect(terminalStatus).toBe('completed');
      expect(recomputed).toEqual([sessionId]);

      // Verify GET /status
      const statusRes = await statusRoute.GET(
        new Request(`${BASE_URL}/api/v1/sessions/${sessionSlug}/status`, {
          headers: { origin: BASE_URL, cookie: studentCookie },
        }),
        { params: Promise.resolve({ sessionSlug }) },
      );
      expect(statusRes.status).toBe(200);
      const statusBody = sessionStatusSchema.parse(await statusRes.json());
      expect(statusBody.interactionStatus).toBe('finished');
      expect(statusBody.assessmentStatus).toBe('completed');

      // Verify GET /result projects exact worked-example score & zero private reference leaks
      const resultRes = await resultRoute.GET(
        new Request(`${BASE_URL}/api/v1/sessions/${sessionSlug}/result`, {
          headers: { origin: BASE_URL, cookie: studentCookie },
        }),
        { params: Promise.resolve({ sessionSlug }) },
      );
      expect(resultRes.status).toBe(200);
      const rawText = await resultRes.text();
      expect(rawText).not.toContain('PRIVATE_REFERENCE_DIALOGUE');
      const detail = resultDetailSchema.parse(JSON.parse(rawText));
      expect(detail.assessment?.status).toBe('completed');
      expect(detail.assessment?.finalScore).toBe('60.833333333333');
      expect(detail.assessment?.weightedMean).toBe('3.65');
      expect(detail.assessment?.cefrLevel).toBe('B2');
      expect(detail.assessment?.dimensions).toHaveLength(6);
      expect(detail.speechMetrics.length).toBeGreaterThanOrEqual(1);
      expect(detail.provenance).toMatchObject({
        rubricVersion: expect.any(Number),
        aiConfigurationVersion: expect.any(Number),
      });
      expect('capabilities' in (detail.provenance ?? {})).toBe(false);

      // Verify temporary audio and DB refs were completely purged
      expect(await evidenceStore.loadSessionEvidence(sessionId)).toBeNull();
      const refs = await sql`
          SELECT id FROM app.temporary_evidence_refs WHERE session_id = ${sessionId}
        `;
      expect(refs).toHaveLength(0);

      // Re-running worker job after completion is a safe no-op (guard_assessment_result intact)
      const rerun = await processAssessConversationJob(
        {
          db: authDb.getAuthDb(),
          evidenceStore,
          speechAdapter,
          evaluatorAdapter,
        },
        { sessionId },
      );
      expect(rerun).toEqual({
        outcome: 'already_terminal',
        status: 'completed',
      });
    } finally {
      await worker.stop();
    }
  }, 30_000);

  test('withholds score/CEFR on NE dimension without imputing and purges evidence', async () => {
    const fixture = await createPublishedConversationFixture(sql, {
      synthetic: true,
      initiator: 'student',
    });
    const evidenceStore = new MemoryEvidenceStore();
    const { sessionId, sessionSlug } = await createSessionAndFinishViaWs({
      unitSlug: fixture.unitSlug,
      scenarioSlug: fixture.scenarioSlug,
      evidenceStore,
    });

    const outcome = await processAssessConversationJob(
      {
        db: authDb.getAuthDb(),
        evidenceStore,
        speechAdapter: new MockAzureSpeechAdapter(),
        evaluatorAdapter: new MockGeminiEvaluatorAdapter({
          defaultStep: { mode: 'ne', neKey: 'fluency' },
        }),
      },
      { sessionId },
    );

    expect(outcome.outcome).toBe('withheld');

    const resultRes = await resultRoute.GET(
      new Request(`${BASE_URL}/api/v1/sessions/${sessionSlug}/result`, {
        headers: { origin: BASE_URL, cookie: studentCookie },
      }),
      { params: Promise.resolve({ sessionSlug }) },
    );
    expect(resultRes.status).toBe(200);
    const detail = resultDetailSchema.parse(await resultRes.json());
    expect(detail.assessment?.status).toBe('withheld');
    expect(detail.assessment?.finalScore).toBeNull();
    expect(detail.assessment?.weightedMean).toBeNull();
    expect(detail.assessment?.cefrLevel).toBeNull();
    expect(
      detail.assessment?.dimensions.find((d) => d.criterionKey === 'fluency')
        ?.evidenceStatus,
    ).toBe('ne');

    expect(await evidenceStore.loadSessionEvidence(sessionId)).toBeNull();
    const refs = await sql`
      SELECT id FROM app.temporary_evidence_refs WHERE session_id = ${sessionId}
    `;
    expect(refs).toHaveLength(0);
  });

  test('retries malformed evaluator output cleanly (recovery + exhaustion) and handles expired evidence safely', async () => {
    const fixture = await createPublishedConversationFixture(sql, {
      synthetic: true,
      initiator: 'student',
    });

    let retryClockMs = Date.now();
    const retryTiming = {
      now: () => retryClockMs,
      sleep: async (ms: number) => {
        retryClockMs += ms;
      },
    };
    // 1) Recover on 2nd attempt after 1 malformed response
    const store1 = new MemoryEvidenceStore();
    const s1 = await createSessionAndFinishViaWs({
      unitSlug: fixture.unitSlug,
      scenarioSlug: fixture.scenarioSlug,
      evidenceStore: store1,
    });
    const retryingEvaluator = new MockGeminiEvaluatorAdapter();
    retryingEvaluator.enqueueSteps(
      { mode: 'malformed' },
      { mode: 'worked_example' },
    );

    const recovered = await processAssessConversationJob(
      {
        db: authDb.getAuthDb(),
        evidenceStore: store1,
        speechAdapter: new MockAzureSpeechAdapter(),
        evaluatorAdapter: retryingEvaluator,
        maxEvaluatorRetries: 2,
        ...retryTiming,
      },
      { sessionId: s1.sessionId },
    );
    expect(recovered.outcome).toBe('completed');
    const usageRows = await sql`
      SELECT capability, status FROM app.ai_usage_records
       WHERE session_id = ${s1.sessionId} AND capability = 'evaluator'
       ORDER BY started_at ASC
    `;
    expect(usageRows.map((r: { status: string }) => r.status)).toEqual([
      'failed',
      'succeeded',
    ]);

    // 2) Exhaust bounded retries -> failed without score fabrication
    const store2 = new MemoryEvidenceStore();
    const s2 = await createSessionAndFinishViaWs({
      unitSlug: fixture.unitSlug,
      scenarioSlug: fixture.scenarioSlug,
      evidenceStore: store2,
    });
    const alwaysBadEvaluator = new MockGeminiEvaluatorAdapter({
      defaultStep: { mode: 'malformed' },
    });

    const exhausted = await processAssessConversationJob(
      {
        db: authDb.getAuthDb(),
        evidenceStore: store2,
        speechAdapter: new MockAzureSpeechAdapter(),
        evaluatorAdapter: alwaysBadEvaluator,
        maxEvaluatorRetries: 1,
        ...retryTiming,
      },
      { sessionId: s2.sessionId },
    );
    expect(exhausted).toEqual({
      outcome: 'failed',
      resultId: expect.any(String),
      failureCode: 'INVALID_PROVIDER_JUDGMENT',
    });
    expect(await store2.loadSessionEvidence(s2.sessionId)).toBeNull();

    // 3) Missing / expired evidence fails safely without calling adapters
    const store3 = new MemoryEvidenceStore();
    const s3 = await createSessionAndFinishViaWs({
      unitSlug: fixture.unitSlug,
      scenarioSlug: fixture.scenarioSlug,
      evidenceStore: store3,
    });
    await store3.deleteSession(s3.sessionId);

    const speechSpy = new MockAzureSpeechAdapter();
    const evalSpy = new MockGeminiEvaluatorAdapter();
    const expiredOutcome = await processAssessConversationJob(
      {
        db: authDb.getAuthDb(),
        evidenceStore: store3,
        speechAdapter: speechSpy,
        evaluatorAdapter: evalSpy,
      },
      { sessionId: s3.sessionId },
    );
    expect(expiredOutcome).toEqual({
      outcome: 'failed',
      resultId: expect.any(String),
      failureCode: 'EVIDENCE_EXPIRED',
    });
    expect(speechSpy.recordedCalls).toHaveLength(0);
    expect(evalSpy.recordedCalls).toHaveLength(0);
  });

  test('sweeps orphaned expired evidence and enforces Pino redaction on sensitive fields', async () => {
    const fixture = await createPublishedConversationFixture(sql, {
      synthetic: true,
      initiator: 'student',
    });
    const store = new MemoryEvidenceStore();
    const { sessionId } = await createSessionAndFinishViaWs({
      unitSlug: fixture.unitSlug,
      scenarioSlug: fixture.scenarioSlug,
      evidenceStore: store,
    });

    // Force DB expiry & mark orphan
    await sql`
      UPDATE app.temporary_evidence_refs
         SET created_at = now() - interval '2 hours',
             expires_at = now() - interval '1 hour'
       WHERE session_id = ${sessionId}
    `;

    const swept = await sweepOrphanedEvidence(authDb.getAuthDb(), store);
    expect(swept.sweptCount).toBeGreaterThanOrEqual(1);
    expect(swept.failedCount).toBe(0);
    expect(await store.loadSessionEvidence(sessionId)).toBeNull();
    const remainingRefs = await sql`
      SELECT id FROM app.temporary_evidence_refs WHERE session_id = ${sessionId}
    `;
    expect(remainingRefs).toHaveLength(0);

    // Pino redaction verification (REDACT_PATHS)
    let logged = '';
    const sink = new Writable({
      write(chunk, _encoding, cb) {
        logged += chunk.toString();
        cb();
      },
    });
    const logger = createLogger({
      destination: sink,
      name: 'redaction-test',
      level: 'info',
    });
    logger.info(
      {
        sessionId,
        transcript: 'SECRET_STUDENT_TRANSCRIPT',
        transcriptText: 'SECRET_DELTA',
        audio: 'BASE64_RAW_AUDIO_BYTES',
        token: 'SECRET_TICKET_OR_TOKEN',
        cookie: 'better-auth.session_token=secret',
        authorization: 'Bearer secret-key',
      },
      'Redaction smoke log',
    );

    expect(logged).toContain('[REDACTED]');
    expect(logged).not.toContain('SECRET_STUDENT_TRANSCRIPT');
    expect(logged).not.toContain('SECRET_DELTA');
    expect(logged).not.toContain('BASE64_RAW_AUDIO_BYTES');
    expect(logged).not.toContain('SECRET_TICKET_OR_TOKEN');
    expect(logged).not.toContain('better-auth.session_token=secret');
    expect(logged).not.toContain('Bearer secret-key');
  });

  test('persists Azure technical_failed and insufficient speech statuses cleanly without violating DB CHECK constraints', async () => {
    const fixture = await createPublishedConversationFixture(sql, {
      synthetic: true,
      initiator: 'student',
    });

    // 1) technical_failed speech segment
    const storeTech = new MemoryEvidenceStore();
    const sTech = await createSessionAndFinishViaWs({
      unitSlug: fixture.unitSlug,
      scenarioSlug: fixture.scenarioSlug,
      evidenceStore: storeTech,
    });
    const outTech = await processAssessConversationJob(
      {
        db: authDb.getAuthDb(),
        evidenceStore: storeTech,
        speechAdapter: new MockAzureSpeechAdapter({
          defaultMode: 'technical_failed',
        }),
        evaluatorAdapter: new MockGeminiEvaluatorAdapter({
          defaultStep: { mode: 'worked_example' },
        }),
      },
      { sessionId: sTech.sessionId },
    );
    expect(outTech.outcome).toBe('withheld');
    const [techAssessment] = (await sql`
      SELECT ar.status, ar.final_score, ar.cefr_level
        FROM app.assessment_results ar
       WHERE ar.session_id = ${sTech.sessionId}
    `) as Array<{
      status: string;
      final_score: string | null;
      cefr_level: string | null;
    }>;
    expect(techAssessment.status).toBe('withheld');
    expect(techAssessment.final_score).toBeNull();
    expect(techAssessment.cefr_level).toBeNull();
    const [techPronunciation] = (await sql`
      SELECT adr.evidence_status, adr.rating
        FROM app.assessment_dimension_results adr
        JOIN app.rubric_criteria rc ON rc.id = adr.criterion_id
        JOIN app.assessment_results ar ON ar.id = adr.result_id
       WHERE ar.session_id = ${sTech.sessionId}
         AND rc.criterion_key = 'pronunciation'
    `) as Array<{ evidence_status: string; rating: string | null }>;
    expect(techPronunciation.evidence_status).toBe('ne');
    expect(techPronunciation.rating).toBeNull();
    const techRows = await sql`
      SELECT status, accuracy_score, metrics_details, failure_code
        FROM app.speech_assessments
       WHERE conversation_session_id = ${sTech.sessionId}
    `;
    expect(techRows.length).toBeGreaterThanOrEqual(1);
    expect(techRows[0].status).toBe('technical_failed');
    expect(techRows[0].accuracy_score).toBeNull();
    expect(techRows[0].metrics_details).toBeNull();
    expect(techRows[0].failure_code).toBe('SPEECH_PROVIDER_TIMEOUT');

    const techResultRes = await resultRoute.GET(
      new Request(`${BASE_URL}/api/v1/sessions/${sTech.sessionSlug}/result`, {
        headers: { origin: BASE_URL, cookie: studentCookie },
      }),
      { params: Promise.resolve({ sessionSlug: sTech.sessionSlug }) },
    );
    expect(techResultRes.status).toBe(200);
    const techDetail = resultDetailSchema.parse(await techResultRes.json());
    expect(techDetail.speechMetrics[0]?.status).toBe('technical_failed');
    expect(techDetail.speechMetrics[0]?.metrics).toBeNull();

    // 2) insufficient speech segment
    const storeIns = new MemoryEvidenceStore();
    const sIns = await createSessionAndFinishViaWs({
      unitSlug: fixture.unitSlug,
      scenarioSlug: fixture.scenarioSlug,
      evidenceStore: storeIns,
    });
    const outIns = await processAssessConversationJob(
      {
        db: authDb.getAuthDb(),
        evidenceStore: storeIns,
        speechAdapter: new MockAzureSpeechAdapter({
          defaultMode: 'insufficient',
        }),
        evaluatorAdapter: new MockGeminiEvaluatorAdapter({
          defaultStep: { mode: 'ne', neKey: 'pronunciation' },
        }),
      },
      { sessionId: sIns.sessionId },
    );
    expect(outIns.outcome).toBe('withheld');

    const insRows = await sql`
      SELECT status, failure_code FROM app.speech_assessments
       WHERE conversation_session_id = ${sIns.sessionId}
    `;
    expect(insRows[0].status).toBe('insufficient');
    expect(insRows[0].failure_code).toBe('INSUFFICIENT_SPEECH');
  });
});
