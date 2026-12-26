import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { SQL } from 'bun';
import { WebSocket, type RawData } from 'ws';
import {
  connectionTicketSchema,
  conversationSessionSchema,
  serverEventSchema,
  type ServerEvent,
} from '../../src/contracts/dto';
import { MockLiveAdapter } from '../../src/infrastructure/ai/live/mock-live-adapter';
import { MemoryEvidenceStore } from '../../src/infrastructure/evidence/memory-evidence-store';
import {
  encodeBinaryAudioFrame,
  parseBinaryAudioFrame,
  rawDataToUint8Array,
} from '../../src/realtime/binary-frame';
import { CONVERSATION_WS_SUBPROTOCOL } from '../../src/realtime/upgrade-auth';
import { assertIsolatedTestDatabase } from '../../scripts/database/guard';
import { runMigrations } from '../../scripts/database/migrate';
import { createPublishedConversationFixture } from '../conversation/helpers/sealed-fixture';
import { markFixtureAccountVerified } from '../auth/support/verified-accounts';

const BASE_URL = 'http://localhost:3000';
const originalDevUrl = process.env.DATABASE_URL;
const testUrl = process.env.TEST_DATABASE_URL;

if (!testUrl) throw new Error('TEST_DATABASE_URL is required');
if (!originalDevUrl) throw new Error('DATABASE_URL is required');
assertIsolatedTestDatabase(testUrl, originalDevUrl);
process.env.DATABASE_URL = testUrl;

type AuthModule = typeof import('../../src/infrastructure/auth');
type AuthDbModule = typeof import('../../src/infrastructure/auth/database');
type SessionsRoute = typeof import('../../src/app/api/v1/sessions/route');
type SessionDetailRoute =
  typeof import('../../src/app/api/v1/sessions/[sessionSlug]/route');
type TicketRoute =
  typeof import('../../src/app/api/v1/sessions/[sessionSlug]/conversation/ticket/route');
type TicketService =
  typeof import('../../src/features/conversation/ticket-service');
type GatewayModule = typeof import('../../src/realtime/server');

let sql: SQL;
let auth: AuthModule;
let authDb: AuthDbModule;
let sessionsRoute: SessionsRoute;
let sessionDetailRoute: SessionDetailRoute;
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

class TestWsClient {
  public readonly events: ServerEvent[] = [];
  public readonly binaryFrames: Array<{
    audioSequence: bigint;
    playbackGeneration: bigint;
    payload: Uint8Array;
  }> = [];
  public closeCode: number | null = null;
  private readonly closePromise: Promise<number>;
  private readonly waiters: Array<() => void> = [];

  constructor(public readonly socket: WebSocket) {
    this.closePromise = new Promise<number>((resolve) => {
      socket.on('close', (code) => {
        this.closeCode = code;
        this.notify();
        resolve(code);
      });
    });
    socket.on('message', (data: RawData, isBinary: boolean) => {
      if (isBinary) {
        const parsed = parseBinaryAudioFrame(rawDataToUint8Array(data));
        if (parsed.ok) {
          this.binaryFrames.push({
            audioSequence: parsed.frame.audioSequence,
            playbackGeneration: parsed.frame.playbackGeneration,
            payload: parsed.frame.payload,
          });
        }
      } else {
        this.events.push(
          serverEventSchema.parse(
            JSON.parse(Buffer.from(rawDataToUint8Array(data)).toString('utf8')),
          ),
        );
      }
      this.notify();
    });
  }

  private notify(): void {
    while (this.waiters.length > 0) this.waiters.shift()?.();
  }

  async waitOpen(): Promise<void> {
    if (this.socket.readyState === this.socket.OPEN) return;
    await new Promise<void>((resolve, reject) => {
      this.socket.once('open', resolve);
      this.socket.once('error', reject);
    });
  }

  async waitClose(): Promise<number> {
    if (this.closeCode !== null) return this.closeCode;
    return this.closePromise;
  }

  async waitForEvent(
    predicate: (event: ServerEvent) => boolean,
    timeoutMs = 5000,
  ): Promise<ServerEvent> {
    const deadline = Date.now() + timeoutMs;
    while (true) {
      const match = this.events.find(predicate);
      if (match) return match;
      const remaining = deadline - Date.now();
      if (remaining <= 0) {
        throw new Error(
          `Timed out waiting for WS event; received: ${this.events.map((e) => e.type).join(', ')}`,
        );
      }
      await new Promise<void>((resolve) => {
        const t = setTimeout(resolve, Math.min(remaining, 100));
        this.waiters.push(() => {
          clearTimeout(t);
          resolve();
        });
      });
    }
  }

  async waitForBinaryCount(count: number, timeoutMs = 5000): Promise<void> {
    const deadline = Date.now() + timeoutMs;
    while (this.binaryFrames.length < count) {
      const remaining = deadline - Date.now();
      if (remaining <= 0) {
        throw new Error(
          `Timed out waiting for ${count} binary frames; got ${this.binaryFrames.length}`,
        );
      }
      await new Promise<void>((resolve) => {
        const t = setTimeout(resolve, Math.min(remaining, 100));
        this.waiters.push(() => {
          clearTimeout(t);
          resolve();
        });
      });
    }
  }

  sendHello(
    ticket: string,
    resumeAfterServerSequence: string | null = null,
  ): void {
    this.socket.send(
      JSON.stringify({
        type: 'hello',
        sequence: '1',
        payload: {
          protocolVersion: '1.0',
          ticket,
          supportedInputFormats: [
            {
              codec: 'pcm_s16le',
              sampleRateHz: 16000,
              channels: 1,
              frameDurationMs: 100,
            },
          ],
          supportedOutputFormats: [
            {
              codec: 'pcm_s16le',
              sampleRateHz: 24000,
              channels: 1,
              frameDurationMs: 100,
            },
          ],
          resumeAfterServerSequence,
        },
      }),
    );
  }

  sendControl(
    type: string,
    payload: Record<string, unknown>,
    sequence = '2',
  ): void {
    this.socket.send(JSON.stringify({ type, sequence, payload }));
  }

  sendAudio(audioSequence: bigint, payload?: Uint8Array): void {
    this.socket.send(
      encodeBinaryAudioFrame({
        audioSequence,
        playbackGeneration: 0n,
        captureOffsetMs: 0n,
        payload: payload ?? new Uint8Array(120).fill(9),
      }),
      { binary: true },
    );
  }
}

function openWs(
  port: number,
  sessionSlug: string,
  cookie = studentCookie,
): WebSocket {
  return new WebSocket(
    `ws://127.0.0.1:${port}/ws/v1/conversation/${sessionSlug}`,
    [CONVERSATION_WS_SUBPROTOCOL],
    { headers: { origin: BASE_URL, cookie } },
  );
}

async function createSessionAndTicket(unitSlug: string, scenarioSlug: string) {
  const createRes = await sessionsRoute.POST(
    new Request(`${BASE_URL}/api/v1/sessions`, {
      method: 'POST',
      headers: {
        origin: BASE_URL,
        cookie: studentCookie,
        'content-type': 'application/json',
        'idempotency-key': `idem-${crypto.randomUUID()}`,
      },
      body: JSON.stringify({
        unitSlug,
        scenarioSlug,
        activityType: 'conversation',
      }),
    }),
  );
  expect(createRes.status).toBe(201);
  const session = conversationSessionSchema.parse(await createRes.json());
  const sessionSlug = session.summary.status.sessionSlug;
  return { session, sessionSlug, ticket: await issueFreshTicket(sessionSlug) };
}

async function issueFreshTicket(sessionSlug: string) {
  const ticketRes = await ticketRoute.POST(
    new Request(
      `${BASE_URL}/api/v1/sessions/${sessionSlug}/conversation/ticket`,
      { method: 'POST', headers: { origin: BASE_URL, cookie: studentCookie } },
    ),
    { params: Promise.resolve({ sessionSlug }) },
  );
  expect(ticketRes.status).toBe(200);
  return connectionTicketSchema.parse(await ticketRes.json());
}

async function getStatus(sessionSlug: string) {
  const res = await sessionDetailRoute.GET(
    new Request(`${BASE_URL}/api/v1/sessions/${sessionSlug}`, {
      headers: { origin: BASE_URL, cookie: studentCookie },
    }),
    { params: Promise.resolve({ sessionSlug }) },
  );
  expect(res.status).toBe(200);
  return conversationSessionSchema.parse(await res.json());
}

beforeAll(async () => {
  sql = new SQL(testUrl, { max: 2 });
  await sql`DROP SCHEMA IF EXISTS app CASCADE`;
  await sql`DROP SCHEMA IF EXISTS drizzle CASCADE`;
  await sql`DROP SCHEMA IF EXISTS pgboss CASCADE`;
  await runMigrations(testUrl);

  auth = await import('../../src/infrastructure/auth');
  authDb = await import('../../src/infrastructure/auth/database');
  sessionsRoute = await import('../../src/app/api/v1/sessions/route');
  sessionDetailRoute =
    await import('../../src/app/api/v1/sessions/[sessionSlug]/route');
  ticketRoute =
    await import('../../src/app/api/v1/sessions/[sessionSlug]/conversation/ticket/route');
  ticketService =
    await import('../../src/features/conversation/ticket-service');
  gatewayMod = await import('../../src/realtime/server');

  studentCookie = await signUpStudent(
    `ws-resil.${Date.now().toString(36)}@example.test`,
    'Resilience Student',
  );
});

afterAll(async () => {
  await sql?.end();
});

async function signUpStudent(email: string, name: string): Promise<string> {
  const response = await auth.getAuth().api.signUpEmail({
    body: { email, password, name },
    headers: new Headers({ origin: BASE_URL }),
    asResponse: true,
  });
  expect(response.status).toBe(200);
  expect(cookieHeader(response)).toBe('');
  await markFixtureAccountVerified(auth.getAuthDb(), email);
  const signInResponse = await auth.getAuth().api.signInEmail({
    body: { email, password },
    headers: new Headers({ origin: BASE_URL }),
    asResponse: true,
  });
  expect(signInResponse.status).toBe(200);
  return cookieHeader(signInResponse);
}

describe('Run 5 H2 - conversation resilience gateway', () => {
  test('P13-A01/A02/A05/A11: barge-in interrupt stops stale playback generation', async () => {
    const fixture = await createPublishedConversationFixture(sql, {
      synthetic: true,
      initiator: 'ai',
    });
    const liveAdapter = new MockLiveAdapter({
      chunksPerResponse: 6,
      chunkDelayMs: 15,
    });
    const gateway = await gatewayMod.createConversationGateway({
      db: authDb.getAuthDb(),
      ticketStore: ticketService.getTicketStore(),
      evidenceStore: new MemoryEvidenceStore(),
      liveAdapter,
    });
    try {
      const { sessionSlug, ticket } = await createSessionAndTicket(
        fixture.unitSlug,
        fixture.scenarioSlug,
      );
      const client = new TestWsClient(openWs(gateway.port, sessionSlug));
      await client.waitOpen();
      client.sendHello(ticket.ticket);
      const ready = await client.waitForEvent((e) => e.type === 'ready');
      if (ready.type !== 'ready') throw new Error('Expected ready');
      await client.waitForBinaryCount(1);
      const start = client.events.find((e) => e.type === 'playback_start');
      if (!start || start.type !== 'playback_start') {
        throw new Error('Expected playback_start');
      }
      const gen = start.payload.playbackGeneration;
      client.sendControl('interrupt', { playbackGeneration: gen }, '3');
      const stop = await client.waitForEvent((e) => e.type === 'playback_stop');
      if (stop.type !== 'playback_stop')
        throw new Error('Expected playback_stop');
      expect(stop.payload.playbackGeneration).toBe(gen);
      expect(stop.payload.reason).toBe('interrupt');
      const staleFrames = client.binaryFrames.length;
      await new Promise((resolve) => setTimeout(resolve, 120));
      expect(client.binaryFrames.length).toBe(staleFrames);
      client.socket.close();
    } finally {
      await gateway.close();
    }
  });

  test('P13-A03/A07/A12/A13: reconnect resumes durable state and supersedes old epoch', async () => {
    const fixture = await createPublishedConversationFixture(sql, {
      synthetic: true,
      initiator: 'student',
    });
    const gateway = await gatewayMod.createConversationGateway({
      db: authDb.getAuthDb(),
      ticketStore: ticketService.getTicketStore(),
      evidenceStore: new MemoryEvidenceStore(),
      liveAdapter: new MockLiveAdapter({ framesPerStudentTurn: 1 }),
    });
    try {
      const { sessionSlug, ticket } = await createSessionAndTicket(
        fixture.unitSlug,
        fixture.scenarioSlug,
      );
      const c1 = new TestWsClient(openWs(gateway.port, sessionSlug));
      await c1.waitOpen();
      c1.sendHello(ticket.ticket);
      const ready1 = await c1.waitForEvent((e) => e.type === 'ready');
      if (ready1.type !== 'ready') throw new Error('Expected ready');
      expect(ready1.payload.resumed).toBe(false);
      c1.sendAudio(1n);
      await c1.waitForBinaryCount(1);

      const fresh = await issueFreshTicket(sessionSlug);
      const c2 = new TestWsClient(openWs(gateway.port, sessionSlug));
      await c2.waitOpen();
      c2.sendHello(fresh.ticket);
      const ready2 = await c2.waitForEvent((e) => e.type === 'ready');
      if (ready2.type !== 'ready') throw new Error('Expected ready');
      expect(ready2.payload.resumed).toBe(true);
      expect(Number(ready2.payload.connectionEpoch)).toBeGreaterThan(
        Number(ready1.payload.connectionEpoch),
      );
      expect(Number(ready2.payload.stateRevision)).toBeGreaterThanOrEqual(
        Number(ready1.payload.stateRevision),
      );
      expect(await c1.waitClose()).toBe(1008);
      c2.socket.close();
    } finally {
      await gateway.close();
    }
  });

  test('P13-A14/A15/A16: manual finish with stale revision fails closed and valid revision is idempotent', async () => {
    const fixture = await createPublishedConversationFixture(sql, {
      synthetic: true,
      initiator: 'student',
    });
    const gateway = await gatewayMod.createConversationGateway({
      db: authDb.getAuthDb(),
      ticketStore: ticketService.getTicketStore(),
      evidenceStore: new MemoryEvidenceStore(),
      liveAdapter: new MockLiveAdapter({ framesPerStudentTurn: 1 }),
    });
    try {
      const { sessionSlug, ticket } = await createSessionAndTicket(
        fixture.unitSlug,
        fixture.scenarioSlug,
      );
      const client = new TestWsClient(openWs(gateway.port, sessionSlug));
      await client.waitOpen();
      client.sendHello(ticket.ticket);
      const ready = await client.waitForEvent((e) => e.type === 'ready');
      if (ready.type !== 'ready') throw new Error('Expected ready');

      client.sendControl('finish', { expectedStateRevision: '0' }, '3');
      const err = await client.waitForEvent((e) => e.type === 'error');
      if (err.type !== 'error') throw new Error('Expected error');
      expect(err.payload.code).toBe('STALE_VERSION');
      expect(client.socket.readyState).toBe(client.socket.OPEN);

      client.sendControl(
        'finish',
        { expectedStateRevision: ready.payload.stateRevision },
        '4',
      );
      const terminal = await client.waitForEvent((e) => e.type === 'terminal');
      if (terminal.type !== 'terminal') throw new Error('Expected terminal');
      expect(terminal.payload.status.interactionStatus).toBe('finished');
      expect(terminal.payload.status.endReason).toBe('manual_finish');
      expect(await client.waitClose()).toBe(1000);
      const detail = await getStatus(sessionSlug);
      expect(detail.summary.status.interactionStatus).toBe('finished');
      expect(detail.summary.status.endReason).toBe('manual_finish');
    } finally {
      await gateway.close();
    }
  });

  test('counts student turns when transcription is never flagged final', async () => {
    const fixture = await createPublishedConversationFixture(sql, {
      synthetic: true,
      initiator: 'student',
    });
    // Gemini Live streams fragments without a `finished` flag.
    const mock = new MockLiveAdapter({ framesPerStudentTurn: 1 });
    const liveAdapter: typeof mock = Object.create(mock);
    liveAdapter.connect = (config, callbacks) =>
      mock.connect(config, {
        ...callbacks,
        onInputTranscript: (text) => {
          callbacks.onInputTranscript(text.slice(0, 5), false);
          callbacks.onInputTranscript(text.slice(5), false);
        },
        onOutputTranscript: (text) => callbacks.onOutputTranscript(text, false),
      });
    const evidenceStore = new MemoryEvidenceStore();
    const gateway = await gatewayMod.createConversationGateway({
      db: authDb.getAuthDb(),
      ticketStore: ticketService.getTicketStore(),
      evidenceStore,
      liveAdapter,
    });
    try {
      const { sessionSlug, ticket } = await createSessionAndTicket(
        fixture.unitSlug,
        fixture.scenarioSlug,
      );
      const client = new TestWsClient(openWs(gateway.port, sessionSlug));
      await client.waitOpen();
      client.sendHello(ticket.ticket);
      const ready = await client.waitForEvent((e) => e.type === 'ready');
      if (ready.type !== 'ready') throw new Error('Expected ready');
      client.sendAudio(1n);
      await client.waitForBinaryCount(1);
      await Bun.sleep(100);
      client.sendControl(
        'finish',
        { expectedStateRevision: ready.payload.stateRevision },
        '3',
      );
      await client.waitForEvent((e) => e.type === 'terminal');
      const [row] = await sql`
        SELECT c.session_id AS "sessionId",
               c.student_turn_count AS "turns"
        FROM app.conversation_sessions c
        JOIN app.practice_sessions p ON p.id = c.session_id
        WHERE p.slug = ${sessionSlug}
      `;
      expect(row.turns).toBe(1);
      const evidence = await evidenceStore.loadSessionEvidence(row.sessionId);
      expect(evidence?.timeline.map((entry) => entry.speaker)).toEqual([
        'student',
        'guest',
      ]);
      expect(evidence?.timeline[0]?.text).toContain('SYNTHETIC STUDENT TURN 1');
      expect(evidence?.timeline[1]?.text).not.toBe('');
    } finally {
      await gateway.close();
    }
  });

  test('P13-A18: repeated session creation idempotency key replays same session', async () => {
    const fixture = await createPublishedConversationFixture(sql, {
      synthetic: true,
      initiator: 'student',
    });
    const idemKey = `idem-resil-${crypto.randomUUID()}`;
    const body = JSON.stringify({
      unitSlug: fixture.unitSlug,
      scenarioSlug: fixture.scenarioSlug,
      activityType: 'conversation',
    });
    const request = () =>
      sessionsRoute.POST(
        new Request(`${BASE_URL}/api/v1/sessions`, {
          method: 'POST',
          headers: {
            origin: BASE_URL,
            cookie: studentCookie,
            'content-type': 'application/json',
            'idempotency-key': idemKey,
          },
          body,
        }),
      );
    const first = await request();
    expect(first.status).toBe(201);
    const second = await request();
    expect(second.status).toBe(201);
    const a = conversationSessionSchema.parse(await first.json());
    const b = conversationSessionSchema.parse(await second.json());
    expect(b.summary.status.sessionSlug).toBe(a.summary.status.sessionSlug);
  });
});
