import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { EventEmitter } from 'node:events';
import { createConnection } from 'node:net';
import { SQL } from 'bun';
import { WebSocket, type RawData } from 'ws';
import {
  connectionTicketSchema,
  conversationSessionSchema,
  serverEventSchema,
  type ServerEvent,
} from '../../src/contracts/dto';
import { MockLiveAdapter } from '../../src/infrastructure/ai/live/mock-live-adapter';
import {
  GeminiLiveAdapter,
  type GeminiLiveSocket,
} from '../../src/infrastructure/ai/live/gemini-live-adapter';
import type {
  LiveAdapter,
  LiveSessionCallbacks,
  LiveSessionConfig,
  LiveSessionHandle,
} from '../../src/infrastructure/ai/live/types';
import { persistConversationObjectiveState } from '../../src/features/conversation/session-lifecycle';
import { MemoryEvidenceStore } from '../../src/infrastructure/evidence/memory-evidence-store';
import {
  BINARY_HEADER_BYTES,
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

let student1Cookie = '';
let student2Cookie = '';
let student1ProfileId = '';
const password = 'Correct-Horse-Battery-9';

function cookieHeader(response: Response): string {
  return response.headers
    .getSetCookie()
    .map((value) => value.split(';', 1)[0])
    .filter(Boolean)
    .join('; ');
}

async function signUpStudent(email: string, name: string) {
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

async function createSessionAndTicket(
  cookie: string,
  unitSlug: string,
  scenarioSlug: string,
) {
  const createRes = await sessionsRoute.POST(
    new Request(`${BASE_URL}/api/v1/sessions`, {
      method: 'POST',
      headers: {
        origin: BASE_URL,
        cookie,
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

  const ticketRes = await ticketRoute.POST(
    new Request(
      `${BASE_URL}/api/v1/sessions/${sessionSlug}/conversation/ticket`,
      {
        method: 'POST',
        headers: { origin: BASE_URL, cookie },
      },
    ),
    { params: Promise.resolve({ sessionSlug }) },
  );
  expect(ticketRes.status).toBe(200);
  const ticket = connectionTicketSchema.parse(await ticketRes.json());
  return { session, sessionSlug, ticket };
}

async function issueFreshTicket(cookie: string, sessionSlug: string) {
  const ticketRes = await ticketRoute.POST(
    new Request(
      `${BASE_URL}/api/v1/sessions/${sessionSlug}/conversation/ticket`,
      {
        method: 'POST',
        headers: { origin: BASE_URL, cookie },
      },
    ),
    { params: Promise.resolve({ sessionSlug }) },
  );
  expect(ticketRes.status).toBe(200);
  return connectionTicketSchema.parse(await ticketRes.json());
}

class FakeGeminiSocket extends EventEmitter implements GeminiLiveSocket {
  readonly OPEN = 1;
  readyState = 0;
  readonly sentMessages: string[] = [];

  send(data: string): void {
    this.sentMessages.push(data);
  }

  close(code?: number, reason?: string): void {
    this.readyState = 3;
    this.emit('close', code ?? 1000, Buffer.from(reason ?? ''));
  }

  simulateOpen(): void {
    this.readyState = 1;
    this.emit('open');
  }

  simulateMessage(payload: unknown): void {
    this.emit('message', JSON.stringify(payload));
  }
}

class ManualLiveAdapter implements LiveAdapter {
  public readonly callbackSets: LiveSessionCallbacks[] = [];
  public closedCount = 0;

  async connect(
    _config: LiveSessionConfig,
    callbacks: LiveSessionCallbacks,
  ): Promise<LiveSessionHandle> {
    this.callbackSets.push(callbacks);
    return {
      sendAudio: async () => {},
      triggerAiGreeting: async () => {},
      cancelCurrentResponse: async () => {},
      close: async () => {
        this.closedCount += 1;
      },
    };
  }
}

function sendStudentAudioPayload(
  client: TestWsClient,
  audioSequence: bigint,
  payload: Uint8Array,
): void {
  client.socket.send(
    encodeBinaryAudioFrame({
      audioSequence,
      playbackGeneration: 0n,
      captureOffsetMs: 0n,
      payload,
    }),
    { binary: true },
  );
}
function sendStudentAudio(client: TestWsClient, audioSequence: bigint): void {
  sendStudentAudioPayload(client, audioSequence, new Uint8Array([1, 2, 3, 4]));
}

function sendFinish(
  client: TestWsClient,
  expectedStateRevision: string,
  sequence: string,
): void {
  client.socket.send(
    JSON.stringify({
      type: 'finish',
      sequence,
      payload: { expectedStateRevision },
    }),
  );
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
        const event = serverEventSchema.parse(
          JSON.parse(Buffer.from(rawDataToUint8Array(data)).toString('utf8')),
        );
        this.events.push(event);
      }
      this.notify();
    });
  }

  private notify(): void {
    while (this.waiters.length > 0) {
      this.waiters.shift()?.();
    }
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

  sendHello(ticket: string, override: Record<string, unknown> = {}): void {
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
          resumeAfterServerSequence: null,
          ...override,
        },
      }),
    );
  }
}

function openWs(
  port: number,
  sessionSlug: string,
  options: {
    cookie?: string;
    origin?: string;
    protocols?: string | string[];
  } = {},
): WebSocket {
  const protocols =
    options.protocols === undefined
      ? [CONVERSATION_WS_SUBPROTOCOL]
      : options.protocols;
  return new WebSocket(
    `ws://127.0.0.1:${port}/ws/v1/conversation/${sessionSlug}`,
    protocols,
    {
      headers: {
        origin: options.origin ?? BASE_URL,
        ...(options.cookie ? { cookie: options.cookie } : {}),
      },
    },
  );
}

function rawUpgradeHttpStatus(
  port: number,
  sessionSlug: string,
  headers: Record<string, string>,
): Promise<string> {
  const { promise, resolve, reject } = Promise.withResolvers<string>();
  const socket = createConnection({ host: '127.0.0.1', port }, () => {
    const lines = [
      `GET /ws/v1/conversation/${sessionSlug} HTTP/1.1`,
      `Host: 127.0.0.1:${port}`,
      'Connection: Upgrade',
      'Upgrade: websocket',
      'Sec-WebSocket-Version: 13',
      'Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==',
      ...Object.entries(headers).map(([k, v]) => `${k}: ${v}`),
      '',
      '',
    ];
    socket.write(lines.join('\r\n'));
  });
  let raw = '';
  socket.on('data', (chunk) => {
    raw += chunk.toString('utf8');
    const line = raw.split('\r\n')[0];
    if (line) {
      socket.destroy();
      resolve(line);
    }
  });
  socket.on('error', reject);
  return promise;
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

  const suffix = Date.now().toString(36);
  const e1 = `ws1.${suffix}@example.test`;
  const e2 = `ws2.${suffix}@example.test`;
  student1Cookie = await signUpStudent(e1, 'WS Student One');
  student2Cookie = await signUpStudent(e2, 'WS Student Two');

  const [p1] = await sql`
    SELECT p.id FROM app.user_profiles p
    JOIN app.users u ON u.id = p.auth_user_id
    WHERE u.email = ${e1}
  `;
  student1ProfileId = p1.id;
}, 30_000);

afterAll(async () => {
  await authDb.closeAuthDatabase();
  await auth.closeAuth();
  await sql.close();
  process.env.DATABASE_URL = originalDevUrl;
});

describe('CON-01 realtime gateway upgrade, handshake, and epoch security', () => {
  test('rejects bad origin, missing cookie, wrong owner, missing subprotocol, pre-hello binary, ticket replay, format mismatch, and timeout', async () => {
    const fixture = await createPublishedConversationFixture(sql, {
      synthetic: true,
      initiator: 'student',
    });
    const evidenceStore = new MemoryEvidenceStore();
    const liveAdapter = new MockLiveAdapter();
    const gateway = await gatewayMod.createConversationGateway({
      db: authDb.getAuthDb(),
      ticketStore: ticketService.getTicketStore(),
      evidenceStore,
      liveAdapter,
      helloTimeoutMs: 150,
    });

    try {
      const { sessionSlug, ticket } = await createSessionAndTicket(
        student1Cookie,
        fixture.unitSlug,
        fixture.scenarioSlug,
      );

      // 1) Untrusted Origin -> 403
      const badOrigin = await rawUpgradeHttpStatus(gateway.port, sessionSlug, {
        Origin: 'https://evil.example',
        Cookie: student1Cookie,
        'Sec-WebSocket-Protocol': CONVERSATION_WS_SUBPROTOCOL,
      });
      expect(badOrigin).toContain(' 403 ');

      // 2) Missing Cookie -> 401
      const noCookie = await rawUpgradeHttpStatus(gateway.port, sessionSlug, {
        Origin: BASE_URL,
        'Sec-WebSocket-Protocol': CONVERSATION_WS_SUBPROTOCOL,
      });
      expect(noCookie).toContain(' 401 ');

      // 3) Wrong Student Owner -> 404
      const wrongOwner = await rawUpgradeHttpStatus(gateway.port, sessionSlug, {
        Origin: BASE_URL,
        Cookie: student2Cookie,
        'Sec-WebSocket-Protocol': CONVERSATION_WS_SUBPROTOCOL,
      });
      expect(wrongOwner).toContain(' 404 ');

      // 4) Missing subprotocol -> 400
      const noProto = await rawUpgradeHttpStatus(gateway.port, sessionSlug, {
        Origin: BASE_URL,
        Cookie: student1Cookie,
      });
      expect(noProto).toContain(' 400 ');

      // 5) Binary bytes before hello -> 1002 and zero Live provider connections
      const wsBinaryEarly = new TestWsClient(
        openWs(gateway.port, sessionSlug, { cookie: student1Cookie }),
      );
      await wsBinaryEarly.waitOpen();
      wsBinaryEarly.socket.send(
        encodeBinaryAudioFrame({
          audioSequence: 1n,
          playbackGeneration: 0n,
          captureOffsetMs: 0n,
          payload: new Uint8Array([1, 2, 3]),
        }),
        { binary: true },
      );
      expect(await wsBinaryEarly.waitClose()).toBe(1002);
      expect(liveAdapter.connections).toHaveLength(0);

      // 6) Hello timeout -> 1008
      const wsTimeout = new TestWsClient(
        openWs(gateway.port, sessionSlug, { cookie: student1Cookie }),
      );
      await wsTimeout.waitOpen();
      expect(await wsTimeout.waitClose()).toBe(1008);

      // 7) Unsupported audio format -> 1003 without consuming ticket? Wait: format checked before consume!
      const wsBadFmt = new TestWsClient(
        openWs(gateway.port, sessionSlug, { cookie: student1Cookie }),
      );
      await wsBadFmt.waitOpen();
      wsBadFmt.sendHello(ticket.ticket, {
        supportedInputFormats: [
          {
            codec: 'opus',
            sampleRateHz: 48000,
            channels: 1,
            frameDurationMs: 20,
          },
        ],
      });
      expect(await wsBadFmt.waitClose()).toBe(1003);

      // 8) Valid hello consumes ticket once; second connection with SAME ticket -> 1008
      const wsGood = new TestWsClient(
        openWs(gateway.port, sessionSlug, { cookie: student1Cookie }),
      );
      await wsGood.waitOpen();
      wsGood.sendHello(ticket.ticket);
      const ready = await wsGood.waitForEvent((e) => e.type === 'ready');
      expect(ready.type).toBe('ready');

      const wsReplay = new TestWsClient(
        openWs(gateway.port, sessionSlug, { cookie: student1Cookie }),
      );
      await wsReplay.waitOpen();
      wsReplay.sendHello(ticket.ticket);
      expect(await wsReplay.waitClose()).toBe(1008);

      // 9) Single authoritative connectionEpoch: fresh ticket supersedes wsGood
      const ticket2 = await issueFreshTicket(student1Cookie, sessionSlug);
      const wsSuperseding = new TestWsClient(
        openWs(gateway.port, sessionSlug, { cookie: student1Cookie }),
      );
      await wsSuperseding.waitOpen();
      wsSuperseding.sendHello(ticket2.ticket);
      const ready2 = await wsSuperseding.waitForEvent(
        (e) => e.type === 'ready',
      );
      expect(ready2.type).toBe('ready');
      expect(await wsGood.waitClose()).toBe(1008);

      wsSuperseding.socket.close();
      await wsSuperseding.waitClose();
      await Bun.sleep(50);
    } finally {
      await gateway.close();
    }
  });
});

describe('CON-02 voice streaming, barge-in, sequencing, objectives, timers, and recovery', () => {
  test('runs AI initiator greeting, barge-in flush, duplicate frame suppression, objective progress, and manual finish', async () => {
    const fixture = await createPublishedConversationFixture(sql, {
      synthetic: true,
      initiator: 'ai',
      objectiveRules: [
        { objectiveKey: 'greet', rule: 'Greet guest', required: true },
        {
          objectiveKey: 'confirm',
          rule: 'Confirm order',
          required: true,
        },
      ],
    });
    const evidenceStore = new MemoryEvidenceStore();
    const liveAdapter = new MockLiveAdapter({
      chunksPerResponse: 6,
      chunkBytes: 640,
      chunkDelayMs: 25,
      framesPerStudentTurn: 2,
      meetObjectiveOnTurn: { turn: 1, objectiveKey: 'greet' },
    });
    const dispatched: string[] = [];

    const gateway = await gatewayMod.createConversationGateway({
      db: authDb.getAuthDb(),
      ticketStore: ticketService.getTicketStore(),
      evidenceStore,
      liveAdapter,
      enableTranscriptDelta: false,
      onAssessmentDispatch: async (sessionId) => {
        dispatched.push(sessionId);
      },
    });

    try {
      const { sessionSlug, ticket } = await createSessionAndTicket(
        student1Cookie,
        fixture.unitSlug,
        fixture.scenarioSlug,
      );
      const client = new TestWsClient(
        openWs(gateway.port, sessionSlug, { cookie: student1Cookie }),
      );
      await client.waitOpen();
      client.sendHello(ticket.ticket);

      const ready = await client.waitForEvent((e) => e.type === 'ready');
      if (ready.type !== 'ready') throw new Error('Expected ready');
      expect(ready.payload.resumed).toBe(false);

      // Initiator 'ai' triggers greeting automatically -> playback_start + output binary frames
      const pbStart = await client.waitForEvent(
        (e) => e.type === 'playback_start',
      );
      expect(pbStart.type).toBe('playback_start');
      await client.waitForBinaryCount(1);
      const firstAudio = client.binaryFrames[0];
      expect(firstAudio.playbackGeneration).toBe(1n);

      // Stale interrupt generation (999) is ignored safely
      client.socket.send(
        JSON.stringify({
          type: 'interrupt',
          sequence: '2',
          payload: { playbackGeneration: '999' },
        }),
      );

      // Valid barge-in interrupt targeting generation 1 emits playback_stop(interrupt)
      client.socket.send(
        JSON.stringify({
          type: 'interrupt',
          sequence: '3',
          payload: { playbackGeneration: '1' },
        }),
      );
      const pbStop = await client.waitForEvent(
        (e) => e.type === 'playback_stop',
      );
      expect(pbStop.type).toBe('playback_stop');
      if (pbStop.type === 'playback_stop') {
        expect(pbStop.payload.reason).toBe('interrupt');
      }
      const framesAfterInterrupt = client.binaryFrames.length;
      expect(framesAfterInterrupt).toBeLessThan(6);

      // Send playback_ack telemetry
      client.socket.send(
        JSON.stringify({
          type: 'playback_ack',
          sequence: '4',
          payload: {
            playbackGeneration: '1',
            lastPlayedAudioSequence: firstAudio.audioSequence.toString(),
          },
        }),
      );

      // Stream 2 Student PCM frames -> audio_ack + objective_progress + turn 2 reply
      const pcmChunk = new Uint8Array(320).fill(0x2a);
      client.socket.send(
        encodeBinaryAudioFrame({
          audioSequence: 1n,
          playbackGeneration: 0n,
          captureOffsetMs: 100n,
          payload: pcmChunk,
        }),
        { binary: true },
      );
      // Duplicate sequence 1 must NOT duplicate stored bytes
      client.socket.send(
        encodeBinaryAudioFrame({
          audioSequence: 1n,
          playbackGeneration: 0n,
          captureOffsetMs: 100n,
          payload: pcmChunk,
        }),
        { binary: true },
      );
      client.socket.send(
        encodeBinaryAudioFrame({
          audioSequence: 2n,
          playbackGeneration: 0n,
          captureOffsetMs: 200n,
          payload: pcmChunk,
        }),
        { binary: true },
      );

      await client.waitForEvent(
        (e) =>
          e.type === 'audio_ack' && e.payload.lastAcceptedAudioSequence === '2',
      );
      const objEvt = await client.waitForEvent(
        (e) => e.type === 'objective_progress',
      );
      if (objEvt.type === 'objective_progress') {
        expect(objEvt.payload.objectives).toContainEqual({
          key: 'greet',
          status: 'met',
        });
      }

      // Transcript delta must stay disabled by default (O-04 / O-07)
      expect(client.events.some((e) => e.type === 'transcript_delta')).toBe(
        false,
      );

      // Finish session via WS control frame using latest stateRevision ('1')
      client.socket.send(
        JSON.stringify({
          type: 'finish',
          sequence: '5',
          payload: { expectedStateRevision: '1' },
        }),
      );
      const terminal = await client.waitForEvent((e) => e.type === 'terminal');
      if (terminal.type === 'terminal') {
        expect(terminal.payload.status.interactionStatus).toBe('finished');
        expect(terminal.payload.status.endReason).toBe('manual_finish');
        expect(terminal.payload.status.assessmentStatus).toBe('pending');
      }
      expect(await client.waitClose()).toBe(1000);

      // Verify Student-only audio recorded exactly 2 chunks (duplicate seq 1 ignored) & Guest speech excluded
      const [sessionRow] = await sql`
        SELECT id FROM app.practice_sessions WHERE slug = ${sessionSlug}
      `;
      expect(dispatched).toEqual([sessionRow.id]);

      const stored = await evidenceStore.loadSessionEvidence(sessionRow.id);
      expect(stored).not.toBeNull();
      const totalStudentBytes = stored!.segments.reduce(
        (sum, s) => sum + s.byteSize,
        0,
      );
      expect(totalStudentBytes).toBe(640);
      expect(stored!.timeline.some((t) => t.speaker === 'student')).toBe(true);
      expect(stored!.timeline.some((t) => t.interrupted === true)).toBe(true);

      const [convRow] = await sql`
        SELECT student_turn_count, interruption_count, objective_outcomes
          FROM app.conversation_sessions
         WHERE session_id = ${sessionRow.id}
      `;
      expect(convRow.student_turn_count).toBe(1);
      expect(convRow.interruption_count).toBeGreaterThanOrEqual(1);
      expect(convRow.objective_outcomes).toEqual({
        objectives: [
          { key: 'greet', status: 'met' },
          { key: 'confirm', status: 'pending' },
        ],
        events: [],
      });
    } finally {
      await gateway.close();
    }
  });

  test('auto-completes objectives_met only after final playback is acknowledged and reconciles handoff once', async () => {
    const fixture = await createPublishedConversationFixture(sql, {
      synthetic: true,
      initiator: 'student',
    });
    const evidenceStore = new MemoryEvidenceStore();
    const liveAdapter = new MockLiveAdapter({
      chunksPerResponse: 3,
      chunkBytes: 320,
      chunkDelayMs: 5,
      framesPerStudentTurn: 2,
      meetObjectiveOnTurn: { turn: 1, objectiveKey: 'greet' },
    });
    const dispatched: string[] = [];
    const gateway = await gatewayMod.createConversationGateway({
      db: authDb.getAuthDb(),
      ticketStore: ticketService.getTicketStore(),
      evidenceStore,
      liveAdapter,
      objectiveCompletionDeadlineMs: 1000,
      playbackCompletionTimeoutMs: 100,
      onAssessmentDispatch: async (sessionId) => {
        dispatched.push(sessionId);
      },
    });
    try {
      const { sessionSlug, ticket } = await createSessionAndTicket(
        student1Cookie,
        fixture.unitSlug,
        fixture.scenarioSlug,
      );
      const client = new TestWsClient(
        openWs(gateway.port, sessionSlug, { cookie: student1Cookie }),
      );
      await client.waitOpen();
      client.sendHello(ticket.ticket);
      await client.waitForEvent((e) => e.type === 'ready');
      sendStudentAudio(client, 1n);
      sendStudentAudio(client, 2n);
      const progress = await client.waitForEvent(
        (e) => e.type === 'objective_progress',
      );
      if (progress.type === 'objective_progress') {
        expect(progress.payload.objectives).toEqual([
          { key: 'greet', status: 'met' },
        ]);
      }
      expect(JSON.stringify(progress)).not.toContain('Greet guest');
      expect(JSON.stringify(progress)).not.toContain('tableAvailable');
      await client.waitForBinaryCount(3);
      const lastFrame = client.binaryFrames.at(-1)!;
      expect(lastFrame.playbackGeneration).toBe(1n);

      // Final audio is still playing; no terminal event may arrive before ack.
      await Bun.sleep(30);
      expect(client.events.some((e) => e.type === 'terminal')).toBe(false);
      client.socket.send(
        JSON.stringify({
          type: 'playback_ack',
          sequence: '2',
          payload: {
            playbackGeneration: '1',
            lastPlayedAudioSequence: lastFrame.audioSequence.toString(),
          },
        }),
      );
      const terminal = await client.waitForEvent((e) => e.type === 'terminal');
      if (terminal.type === 'terminal') {
        expect(terminal.payload.status.interactionStatus).toBe('finished');
        expect(terminal.payload.status.endReason).toBe('objectives_met');
        expect(terminal.payload.status.assessmentStatus).toBe('pending');
      }
      expect(await client.waitClose()).toBe(1000);
      expect(client.events.filter((e) => e.type === 'terminal')).toHaveLength(
        1,
      );
      const [sessionRow] = await sql`
        SELECT id, interaction_status, end_reason
          FROM app.practice_sessions
         WHERE slug = ${sessionSlug}
      `;
      expect(sessionRow.interaction_status).toBe('finished');
      expect(sessionRow.end_reason).toBe('objectives_met');
      const [convRow] = await sql`
        SELECT objective_outcomes, objective_schema_version
          FROM app.conversation_sessions
         WHERE session_id = ${sessionRow.id}
      `;
      expect(convRow.objective_outcomes).toEqual({
        objectives: [{ key: 'greet', status: 'met' }],
        events: [],
      });
      expect(convRow.objective_schema_version).toBe(3);
      const [assessmentRow] = await sql`
        SELECT status, feedback_status
          FROM app.assessment_results
         WHERE session_id = ${sessionRow.id}
      `;
      expect(assessmentRow.status).toBe('pending');
      expect(assessmentRow.feedback_status).toBe('pending');
      expect(dispatched).toEqual([sessionRow.id]);
      expect(
        await evidenceStore.loadSessionEvidence(sessionRow.id),
      ).not.toBeNull();
    } finally {
      await gateway.close();
    }
  });

  test('waits for longer final audio to drain before automatic closure', async () => {
    const fixture = await createPublishedConversationFixture(sql, {
      synthetic: true,
      initiator: 'student',
    });
    const liveAdapter = new MockLiveAdapter({
      chunksPerResponse: 2,
      chunkBytes: 4800,
      chunkDelayMs: 1,
      framesPerStudentTurn: 2,
      meetObjectiveOnTurn: { turn: 1, objectiveKey: 'greet' },
    });
    const gateway = await gatewayMod.createConversationGateway({
      db: authDb.getAuthDb(),
      ticketStore: ticketService.getTicketStore(),
      evidenceStore: new MemoryEvidenceStore(),
      liveAdapter,
      objectiveCompletionDeadlineMs: 1000,
      playbackCompletionTimeoutMs: 40,
    });
    try {
      const { sessionSlug, ticket } = await createSessionAndTicket(
        student1Cookie,
        fixture.unitSlug,
        fixture.scenarioSlug,
      );
      const client = new TestWsClient(
        openWs(gateway.port, sessionSlug, { cookie: student1Cookie }),
      );
      await client.waitOpen();
      client.sendHello(ticket.ticket);
      await client.waitForEvent((e) => e.type === 'ready');
      sendStudentAudio(client, 1n);
      sendStudentAudio(client, 2n);
      await client.waitForEvent((e) => e.type === 'objective_progress');
      await client.waitForBinaryCount(2);
      const lastFrame = client.binaryFrames.at(-1)!;
      // Two 4800-byte 24kHz PCM16 chunks are ~200ms of audio; the 40ms base
      // timeout alone would truncate it, so the wait must include duration.
      await Bun.sleep(100);
      expect(client.events.some((e) => e.type === 'terminal')).toBe(false);
      client.socket.send(
        JSON.stringify({
          type: 'playback_ack',
          sequence: '2',
          payload: {
            playbackGeneration: lastFrame.playbackGeneration.toString(),
            lastPlayedAudioSequence: lastFrame.audioSequence.toString(),
          },
        }),
      );
      const terminal = await client.waitForEvent(
        (e) => e.type === 'terminal',
        3000,
      );
      if (terminal.type === 'terminal') {
        expect(terminal.payload.status.endReason).toBe('objectives_met');
      }
      expect(await client.waitClose()).toBe(1000);
    } finally {
      await gateway.close();
    }
  });

  test('completes objectives_met after bounded playback timeout when client ack is missing', async () => {
    const fixture = await createPublishedConversationFixture(sql, {
      synthetic: true,
      initiator: 'student',
    });
    const liveAdapter = new MockLiveAdapter({
      chunksPerResponse: 2,
      chunkBytes: 320,
      chunkDelayMs: 2,
      framesPerStudentTurn: 2,
      meetObjectiveOnTurn: { turn: 1, objectiveKey: 'greet' },
    });
    const gateway = await gatewayMod.createConversationGateway({
      db: authDb.getAuthDb(),
      ticketStore: ticketService.getTicketStore(),
      evidenceStore: new MemoryEvidenceStore(),
      liveAdapter,
      objectiveCompletionDeadlineMs: 1000,
      playbackCompletionTimeoutMs: 40,
    });
    try {
      const { sessionSlug, ticket } = await createSessionAndTicket(
        student1Cookie,
        fixture.unitSlug,
        fixture.scenarioSlug,
      );
      const client = new TestWsClient(
        openWs(gateway.port, sessionSlug, { cookie: student1Cookie }),
      );
      await client.waitOpen();
      client.sendHello(ticket.ticket);
      await client.waitForEvent((e) => e.type === 'ready');
      sendStudentAudio(client, 1n);
      sendStudentAudio(client, 2n);
      await client.waitForBinaryCount(2);
      const terminal = await client.waitForEvent(
        (e) => e.type === 'terminal',
        3000,
      );
      if (terminal.type === 'terminal') {
        expect(terminal.payload.status.endReason).toBe('objectives_met');
        expect(terminal.payload.status.interactionStatus).toBe('finished');
      }
      expect(await client.waitClose()).toBe(1000);
    } finally {
      await gateway.close();
    }
  });

  test('manual finish during pending objective playback closes once with manual_finish', async () => {
    const fixture = await createPublishedConversationFixture(sql, {
      synthetic: true,
      initiator: 'student',
    });
    const liveAdapter = new MockLiveAdapter({
      chunksPerResponse: 3,
      chunkBytes: 320,
      chunkDelayMs: 5,
      framesPerStudentTurn: 2,
      meetObjectiveOnTurn: { turn: 1, objectiveKey: 'greet' },
    });
    const dispatched: string[] = [];
    const gateway = await gatewayMod.createConversationGateway({
      db: authDb.getAuthDb(),
      ticketStore: ticketService.getTicketStore(),
      evidenceStore: new MemoryEvidenceStore(),
      liveAdapter,
      objectiveCompletionDeadlineMs: 1000,
      playbackCompletionTimeoutMs: 1000,
      onAssessmentDispatch: async (sessionId) => {
        dispatched.push(sessionId);
      },
    });
    try {
      const { sessionSlug, ticket } = await createSessionAndTicket(
        student1Cookie,
        fixture.unitSlug,
        fixture.scenarioSlug,
      );
      const client = new TestWsClient(
        openWs(gateway.port, sessionSlug, { cookie: student1Cookie }),
      );
      await client.waitOpen();
      client.sendHello(ticket.ticket);
      await client.waitForEvent((e) => e.type === 'ready');
      sendStudentAudio(client, 1n);
      sendStudentAudio(client, 2n);
      await client.waitForEvent((e) => e.type === 'objective_progress');
      await client.waitForBinaryCount(3);
      sendFinish(client, '1', '2');
      const terminal = await client.waitForEvent((e) => e.type === 'terminal');
      if (terminal.type === 'terminal') {
        expect(terminal.payload.status.endReason).toBe('manual_finish');
        expect(terminal.payload.status.interactionStatus).toBe('finished');
      }
      expect(await client.waitClose()).toBe(1000);
      expect(client.events.filter((e) => e.type === 'terminal')).toHaveLength(
        1,
      );
      expect(dispatched).toHaveLength(1);
    } finally {
      await gateway.close();
    }
  });

  test('rejects self-attested same-message evidence and requires closing before automatic completion', async () => {
    const fixture = await createPublishedConversationFixture(sql, {
      synthetic: true,
      initiator: 'student',
      simulationFacts: {
        orderItem: { description: 'Main item', value: 'Chicken' },
      },
      simulationEvents: [
        {
          key: 'order_confirmed',
          trigger: 'Waiter confirms the order',
          outcomes: [
            {
              key: 'confirmed',
              description: 'Order confirmed',
              factKeys: ['orderItem'],
            },
          ],
        },
      ],
      objectiveRules: [
        {
          objectiveKey: 'verify_order',
          rule: 'Verify order',
          required: true,
          verifiedFactKeys: ['orderItem'],
        },
        {
          objectiveKey: 'close_call',
          rule: 'Close professionally',
          required: true,
          closing: true,
        },
      ],
    });
    const liveAdapter = new ManualLiveAdapter();
    const dispatched: string[] = [];
    const gateway = await gatewayMod.createConversationGateway({
      db: authDb.getAuthDb(),
      ticketStore: ticketService.getTicketStore(),
      evidenceStore: new MemoryEvidenceStore(),
      liveAdapter,
      objectiveCompletionDeadlineMs: 1000,
      playbackCompletionTimeoutMs: 100,
      onAssessmentDispatch: async (sessionId) => {
        dispatched.push(sessionId);
      },
    });
    try {
      const { sessionSlug, ticket } = await createSessionAndTicket(
        student1Cookie,
        fixture.unitSlug,
        fixture.scenarioSlug,
      );
      const client = new TestWsClient(
        openWs(gateway.port, sessionSlug, { cookie: student1Cookie }),
      );
      await client.waitOpen();
      client.sendHello(ticket.ticket);
      await client.waitForEvent((e) => e.type === 'ready');
      const [sessionRow] = await sql`
        SELECT id FROM app.practice_sessions WHERE slug = ${sessionSlug}
      `;
      const callbacks = liveAdapter.callbackSets[0]!;
      const evidence = [
        { eventKey: 'order_confirmed', outcomeKey: 'confirmed' },
      ];

      // No learner interaction: simulation operation rejected; objective
      // reporting without recorded evidence rejected.
      await Promise.all([
        callbacks.onObjectiveSignal(
          { objectiveKey: 'verify_order', status: 'met', evidence },
          { providerMessageId: 1 },
        ),
        callbacks.onSimulationEvent?.(
          { eventKey: 'order_confirmed', outcomeKey: 'confirmed' },
          { providerMessageId: 1 },
        ),
      ]);
      const [beforeAudio] = await sql`
        SELECT objective_outcomes FROM app.conversation_sessions
         WHERE session_id = ${sessionRow.id}
      `;
      expect(beforeAudio.objective_outcomes).toBeNull();

      sendStudentAudio(client, 1n);
      await client.waitForEvent(
        (e) =>
          e.type === 'audio_ack' && e.payload.lastAcceptedAudioSequence === '1',
      );
      // Same provider message: objective cannot cite the event submitted with
      // it. The event is processed after the objective and recorded as an
      // application operation.
      await Promise.all([
        callbacks.onObjectiveSignal(
          { objectiveKey: 'verify_order', status: 'met', evidence },
          { providerMessageId: 2 },
        ),
        callbacks.onSimulationEvent?.(
          { eventKey: 'order_confirmed', outcomeKey: 'confirmed' },
          { providerMessageId: 2 },
        ),
      ]);
      const [afterMessage] = await sql`
        SELECT objective_outcomes FROM app.conversation_sessions
         WHERE session_id = ${sessionRow.id}
      `;
      expect(afterMessage.objective_outcomes).toEqual({
        objectives: [
          { key: 'verify_order', status: 'pending' },
          { key: 'close_call', status: 'pending' },
        ],
        events: [{ eventKey: 'order_confirmed', outcomeKey: 'confirmed' }],
      });

      // Earlier-message evidence can satisfy the verified objective, but
      // completion stays blocked while the required closing objective is
      // pending.
      await Promise.all([
        callbacks.onObjectiveSignal(
          { objectiveKey: 'verify_order', status: 'met', evidence },
          { providerMessageId: 3 },
        ),
        callbacks.onObjectiveSignal(
          { objectiveKey: 'close_call', status: 'met' },
          { providerMessageId: 3 },
        ),
      ]);
      await Bun.sleep(40);
      expect(client.events.some((e) => e.type === 'terminal')).toBe(false);

      callbacks.onTurnStart();
      callbacks.onTurnComplete();
      const terminal = await client.waitForEvent((e) => e.type === 'terminal');
      if (terminal.type === 'terminal') {
        expect(terminal.payload.status.endReason).toBe('objectives_met');
        expect(terminal.payload.status.interactionStatus).toBe('finished');
      }
      expect(await client.waitClose()).toBe(1000);
      expect(dispatched).toHaveLength(1);
    } finally {
      await gateway.close();
    }
  });
  test('digital silence alone cannot establish learner interaction evidence for a simulation operation', async () => {
    const fixture = await createPublishedConversationFixture(sql, {
      synthetic: true,
      initiator: 'student',
      simulationFacts: {
        orderItem: { description: 'Main item', value: 'Chicken' },
      },
      simulationEvents: [
        {
          key: 'order_confirmed',
          trigger: 'Waiter confirms the order',
          outcomes: [
            {
              key: 'confirmed',
              description: 'Order confirmed',
              factKeys: ['orderItem'],
            },
          ],
        },
      ],
      objectiveRules: [
        {
          objectiveKey: 'verify_order',
          rule: 'Verify order',
          required: true,
          verifiedFactKeys: ['orderItem'],
        },
      ],
    });
    const liveAdapter = new ManualLiveAdapter();
    const gateway = await gatewayMod.createConversationGateway({
      db: authDb.getAuthDb(),
      ticketStore: ticketService.getTicketStore(),
      evidenceStore: new MemoryEvidenceStore(),
      liveAdapter,
    });
    try {
      const { sessionSlug, ticket } = await createSessionAndTicket(
        student1Cookie,
        fixture.unitSlug,
        fixture.scenarioSlug,
      );
      const client = new TestWsClient(
        openWs(gateway.port, sessionSlug, { cookie: student1Cookie }),
      );
      await client.waitOpen();
      client.sendHello(ticket.ticket);
      await client.waitForEvent((e) => e.type === 'ready');
      const [sessionRow] = await sql`
        SELECT id FROM app.practice_sessions WHERE slug = ${sessionSlug}
      `;
      const callbacks = liveAdapter.callbackSets[0]!;
      // Multiple exact-zero frames are accepted as transport audio but never
      // count as learner interaction evidence.
      for (const sequence of [1n, 2n, 3n]) {
        sendStudentAudioPayload(client, sequence, new Uint8Array(320));
        await client.waitForEvent(
          (e) =>
            e.type === 'audio_ack' &&
            e.payload.lastAcceptedAudioSequence === sequence.toString(),
        );
      }
      callbacks.onSimulationEvent?.(
        { eventKey: 'order_confirmed', outcomeKey: 'confirmed' },
        { providerMessageId: 1 },
      );
      await Bun.sleep(40);
      const [afterSilence] = await sql`
        SELECT objective_outcomes FROM app.conversation_sessions
         WHERE session_id = ${sessionRow.id}
      `;
      expect(afterSilence.objective_outcomes).toBeNull();

      // A single non-silent frame authorizes the same operation, and earlier
      // provider-message evidence can then satisfy the objective.
      sendStudentAudio(client, 4n);
      await client.waitForEvent(
        (e) =>
          e.type === 'audio_ack' && e.payload.lastAcceptedAudioSequence === '4',
      );
      callbacks.onSimulationEvent?.(
        { eventKey: 'order_confirmed', outcomeKey: 'confirmed' },
        { providerMessageId: 2 },
      );
      await Bun.sleep(40);
      const [afterAudible] = await sql`
        SELECT objective_outcomes FROM app.conversation_sessions
         WHERE session_id = ${sessionRow.id}
      `;
      expect(afterAudible.objective_outcomes).toEqual({
        objectives: [{ key: 'verify_order', status: 'pending' }],
        events: [{ eventKey: 'order_confirmed', outcomeKey: 'confirmed' }],
      });
      callbacks.onObjectiveSignal(
        {
          objectiveKey: 'verify_order',
          status: 'met',
          evidence: [{ eventKey: 'order_confirmed', outcomeKey: 'confirmed' }],
        },
        { providerMessageId: 3 },
      );
      await Bun.sleep(40);
      const [afterProgress] = await sql`
        SELECT objective_outcomes FROM app.conversation_sessions
         WHERE session_id = ${sessionRow.id}
      `;
      expect(afterProgress.objective_outcomes).toEqual({
        objectives: [{ key: 'verify_order', status: 'met' }],
        events: [{ eventKey: 'order_confirmed', outcomeKey: 'confirmed' }],
      });
    } finally {
      await gateway.close();
    }
  });
  test('order invalidation during pending automatic closure cancels finish and reconfirmation restores it', async () => {
    const fixture = await createPublishedConversationFixture(sql, {
      synthetic: true,
      initiator: 'student',
      simulationFacts: {
        orderItem: { description: 'Main item', value: 'Chicken' },
      },
      simulationEvents: [
        {
          key: 'order_confirmed',
          trigger: 'Waiter confirms the order',
          outcomes: [
            {
              key: 'confirmed',
              description: 'Order confirmed',
              factKeys: ['orderItem'],
            },
          ],
        },
        {
          key: 'order_changed',
          trigger: 'Guest changes the order',
          outcomes: [
            {
              key: 'changed',
              description: 'Order changed',
              factKeys: ['orderItem'],
              invalidatesFactKeys: ['orderItem'],
            },
          ],
        },
        {
          key: 'order_reconfirmed',
          trigger: 'Waiter reconfirms the changed order',
          requiresEventKeys: ['order_changed'],
          outcomes: [
            {
              key: 'reconfirmed',
              description: 'Order reconfirmed',
              factKeys: ['orderItem'],
            },
          ],
        },
      ],
      objectiveRules: [
        {
          objectiveKey: 'verify_order',
          rule: 'Verify order',
          required: true,
          verifiedFactKeys: ['orderItem'],
        },
        {
          objectiveKey: 'close_call',
          rule: 'Close professionally',
          required: true,
          closing: true,
        },
      ],
    });
    const liveAdapter = new ManualLiveAdapter();
    const dispatched: string[] = [];
    const gateway = await gatewayMod.createConversationGateway({
      db: authDb.getAuthDb(),
      ticketStore: ticketService.getTicketStore(),
      evidenceStore: new MemoryEvidenceStore(),
      liveAdapter,
      objectiveCompletionDeadlineMs: 1000,
      playbackCompletionTimeoutMs: 100,
      onAssessmentDispatch: async (sessionId) => {
        dispatched.push(sessionId);
      },
    });
    try {
      const { sessionSlug, ticket } = await createSessionAndTicket(
        student1Cookie,
        fixture.unitSlug,
        fixture.scenarioSlug,
      );
      const client = new TestWsClient(
        openWs(gateway.port, sessionSlug, { cookie: student1Cookie }),
      );
      await client.waitOpen();
      client.sendHello(ticket.ticket);
      await client.waitForEvent((e) => e.type === 'ready');
      const callbacks = liveAdapter.callbackSets[0]!;
      const confirmed = [
        { eventKey: 'order_confirmed', outcomeKey: 'confirmed' },
      ];

      sendStudentAudio(client, 1n);
      await client.waitForEvent(
        (e) =>
          e.type === 'audio_ack' && e.payload.lastAcceptedAudioSequence === '1',
      );
      await callbacks.onSimulationEvent?.(
        { eventKey: 'order_confirmed', outcomeKey: 'confirmed' },
        { providerMessageId: 1 },
      );
      await Promise.all([
        callbacks.onObjectiveSignal(
          { objectiveKey: 'verify_order', status: 'met', evidence: confirmed },
          { providerMessageId: 2 },
        ),
        callbacks.onObjectiveSignal(
          { objectiveKey: 'close_call', status: 'met' },
          { providerMessageId: 2 },
        ),
      ]);

      // Material change before the closing turn cancels pending completion.
      sendStudentAudio(client, 2n);
      await client.waitForEvent(
        (e) =>
          e.type === 'audio_ack' && e.payload.lastAcceptedAudioSequence === '2',
      );
      await callbacks.onSimulationEvent?.(
        { eventKey: 'order_changed', outcomeKey: 'changed' },
        { providerMessageId: 3 },
      );
      callbacks.onTurnStart();
      callbacks.onTurnComplete();
      await Bun.sleep(60);
      expect(client.events.some((e) => e.type === 'terminal')).toBe(false);

      sendStudentAudio(client, 3n);
      await client.waitForEvent(
        (e) =>
          e.type === 'audio_ack' && e.payload.lastAcceptedAudioSequence === '3',
      );
      await callbacks.onSimulationEvent?.(
        { eventKey: 'order_reconfirmed', outcomeKey: 'reconfirmed' },
        { providerMessageId: 4 },
      );
      await callbacks.onObjectiveSignal(
        {
          objectiveKey: 'verify_order',
          status: 'met',
          evidence: [
            { eventKey: 'order_reconfirmed', outcomeKey: 'reconfirmed' },
          ],
        },
        { providerMessageId: 5 },
      );
      callbacks.onTurnStart();
      callbacks.onTurnComplete();
      const terminal = await client.waitForEvent((e) => e.type === 'terminal');
      if (terminal.type === 'terminal') {
        expect(terminal.payload.status.endReason).toBe('objectives_met');
      }
      expect(await client.waitClose()).toBe(1000);
      expect(dispatched).toHaveLength(1);
    } finally {
      await gateway.close();
    }
  });

  test('production Gemini adapter fake transport rejects same-message self-attestation and completes through runtime and PostgreSQL', async () => {
    const fixture = await createPublishedConversationFixture(sql, {
      synthetic: true,
      initiator: 'student',
      simulationFacts: {
        orderItem: { description: 'Main item', value: 'Chicken' },
      },
      simulationEvents: [
        {
          key: 'order_confirmed',
          trigger: 'Waiter confirms the order',
          outcomes: [
            {
              key: 'confirmed',
              description: 'Order confirmed',
              factKeys: ['orderItem'],
            },
          ],
        },
      ],
      objectiveRules: [
        {
          objectiveKey: 'verify_order',
          rule: 'Verify order',
          required: true,
          verifiedFactKeys: ['orderItem'],
        },
        {
          objectiveKey: 'close_call',
          rule: 'Close professionally',
          required: true,
          closing: true,
        },
      ],
    });
    const fakeSocket = new FakeGeminiSocket();
    const adapter = new GeminiLiveAdapter(
      { apiKey: 'secret-live-key', model: 'gemini-live-model' },
      {
        createSocket: () => {
          queueMicrotask(() => {
            fakeSocket.simulateOpen();
            fakeSocket.simulateMessage({ setupComplete: {} });
          });
          return fakeSocket;
        },
      },
    );
    const dispatched: string[] = [];
    const gateway = await gatewayMod.createConversationGateway({
      db: authDb.getAuthDb(),
      ticketStore: ticketService.getTicketStore(),
      evidenceStore: new MemoryEvidenceStore(),
      liveAdapter: adapter,
      objectiveCompletionDeadlineMs: 1000,
      playbackCompletionTimeoutMs: 100,
      onAssessmentDispatch: async (sessionId) => {
        dispatched.push(sessionId);
      },
    });
    try {
      const { sessionSlug, ticket } = await createSessionAndTicket(
        student1Cookie,
        fixture.unitSlug,
        fixture.scenarioSlug,
      );
      const client = new TestWsClient(
        openWs(gateway.port, sessionSlug, { cookie: student1Cookie }),
      );
      await client.waitOpen();
      client.sendHello(ticket.ticket);
      await client.waitForEvent((e) => e.type === 'ready');
      const [sessionRow] = await sql`
        SELECT id FROM app.practice_sessions WHERE slug = ${sessionSlug}
      `;
      sendStudentAudio(client, 1n);
      await client.waitForEvent(
        (e) =>
          e.type === 'audio_ack' && e.payload.lastAcceptedAudioSequence === '1',
      );

      fakeSocket.simulateMessage({
        toolCall: {
          functionCalls: [
            {
              id: 'call-1',
              name: 'report_objective_status',
              args: {
                objectiveKey: 'verify_order',
                status: 'met',
                evidence: [
                  { eventKey: 'order_confirmed', outcomeKey: 'confirmed' },
                ],
              },
            },
            {
              id: 'call-2',
              name: 'record_simulation_event',
              args: { eventKey: 'order_confirmed', outcomeKey: 'confirmed' },
            },
          ],
        },
      });
      for (let i = 0; i < 40; i += 1) {
        const [row] = await sql`
          SELECT objective_outcomes FROM app.conversation_sessions
           WHERE session_id = ${sessionRow.id}
        `;
        if (row.objective_outcomes) break;
        await Bun.sleep(10);
      }
      const [afterSameMessage] = await sql`
        SELECT objective_outcomes FROM app.conversation_sessions
         WHERE session_id = ${sessionRow.id}
      `;
      expect(afterSameMessage.objective_outcomes).toEqual({
        objectives: [
          { key: 'verify_order', status: 'pending' },
          { key: 'close_call', status: 'pending' },
        ],
        events: [{ eventKey: 'order_confirmed', outcomeKey: 'confirmed' }],
      });
      const toolResponse = fakeSocket.sentMessages
        .map((message) => JSON.parse(message) as Record<string, unknown>)
        .find((message) => 'toolResponse' in message);
      expect(toolResponse).toBeDefined();

      fakeSocket.simulateMessage({
        toolCall: {
          functionCalls: [
            {
              id: 'call-3',
              name: 'report_objective_status',
              args: {
                objectiveKey: 'verify_order',
                status: 'met',
                evidence: [
                  { eventKey: 'order_confirmed', outcomeKey: 'confirmed' },
                ],
              },
            },
            {
              id: 'call-4',
              name: 'report_objective_status',
              args: { objectiveKey: 'close_call', status: 'met' },
            },
          ],
        },
      });
      for (let i = 0; i < 40; i += 1) {
        const [row] = await sql`
          SELECT objective_outcomes FROM app.conversation_sessions
           WHERE session_id = ${sessionRow.id}
        `;
        if (
          Array.isArray(
            (row.objective_outcomes as { objectives?: unknown[] } | null)
              ?.objectives,
          ) &&
          (
            row.objective_outcomes as {
              objectives: Array<{ key: string; status: string }>;
            }
          ).objectives.every((item) => item.status === 'met')
        ) {
          break;
        }
        await Bun.sleep(10);
      }
      const audio = Buffer.alloc(320, 1).toString('base64');
      fakeSocket.simulateMessage({
        serverContent: {
          modelTurn: {
            parts: [
              {
                inlineData: {
                  mimeType: 'audio/pcm;rate=24000',
                  data: audio,
                },
              },
            ],
          },
          turnComplete: true,
        },
      });
      await client.waitForBinaryCount(1);
      const lastFrame = client.binaryFrames.at(-1)!;
      client.socket.send(
        JSON.stringify({
          type: 'playback_ack',
          sequence: '2',
          payload: {
            playbackGeneration: lastFrame.playbackGeneration.toString(),
            lastPlayedAudioSequence: lastFrame.audioSequence.toString(),
          },
        }),
      );
      const terminal = await client.waitForEvent((e) => e.type === 'terminal');
      if (terminal.type === 'terminal') {
        expect(terminal.payload.status.endReason).toBe('objectives_met');
      }
      expect(await client.waitClose()).toBe(1000);
      expect(dispatched).toHaveLength(1);
      const [finalConv] = await sql`
        SELECT objective_schema_version FROM app.conversation_sessions
         WHERE session_id = ${sessionRow.id}
      `;
      expect(finalConv.objective_schema_version).toBe(3);
    } finally {
      await gateway.close();
    }
  });

  test('guest interruption cancels pending automatic closure and leaves manual finish available', async () => {
    const fixture = await createPublishedConversationFixture(sql, {
      synthetic: true,
      initiator: 'student',
      objectiveRules: [
        { objectiveKey: 'greet', rule: 'Greet guest', required: true },
        {
          objectiveKey: 'close_call',
          rule: 'Close professionally',
          required: true,
          closing: true,
        },
      ],
    });
    const liveAdapter = new ManualLiveAdapter();
    const dispatched: string[] = [];
    const gateway = await gatewayMod.createConversationGateway({
      db: authDb.getAuthDb(),
      ticketStore: ticketService.getTicketStore(),
      evidenceStore: new MemoryEvidenceStore(),
      liveAdapter,
      objectiveCompletionDeadlineMs: 1000,
      playbackCompletionTimeoutMs: 1000,
      onAssessmentDispatch: async (sessionId) => {
        dispatched.push(sessionId);
      },
    });
    try {
      const { sessionSlug, ticket } = await createSessionAndTicket(
        student1Cookie,
        fixture.unitSlug,
        fixture.scenarioSlug,
      );
      const client = new TestWsClient(
        openWs(gateway.port, sessionSlug, { cookie: student1Cookie }),
      );
      await client.waitOpen();
      client.sendHello(ticket.ticket);
      const ready = await client.waitForEvent((e) => e.type === 'ready');
      if (ready.type !== 'ready') throw new Error('Expected ready');
      const callbacks = liveAdapter.callbackSets[0]!;
      await Promise.all([
        callbacks.onObjectiveSignal(
          { objectiveKey: 'greet', status: 'met' },
          { providerMessageId: 1 },
        ),
        callbacks.onObjectiveSignal(
          { objectiveKey: 'close_call', status: 'met' },
          { providerMessageId: 1 },
        ),
      ]);
      callbacks.onTurnStart();
      callbacks.onAudioChunk(new Uint8Array(320));
      callbacks.onTurnComplete();
      // Interrupt before playback acknowledgment; automatic closure must cancel.
      callbacks.onInterrupted();
      await Bun.sleep(80);
      expect(client.events.some((e) => e.type === 'terminal')).toBe(false);

      sendFinish(client, ready.payload.stateRevision, '2');
      const terminal = await client.waitForEvent((e) => e.type === 'terminal');
      if (terminal.type === 'terminal') {
        expect(terminal.payload.status.endReason).toBe('manual_finish');
      }
      expect(await client.waitClose()).toBe(1000);
      expect(dispatched).toHaveLength(1);
    } finally {
      await gateway.close();
    }
  });

  test('reconnect during final playback restores durable completion and finishes once after acknowledgment', async () => {
    const fixture = await createPublishedConversationFixture(sql, {
      synthetic: true,
      initiator: 'student',
      objectiveRules: [
        { objectiveKey: 'greet', rule: 'Greet guest', required: true },
        {
          objectiveKey: 'close_call',
          rule: 'Close professionally',
          required: true,
          closing: true,
        },
      ],
    });
    const liveAdapter = new ManualLiveAdapter();
    const dispatched: string[] = [];
    const gateway = await gatewayMod.createConversationGateway({
      db: authDb.getAuthDb(),
      ticketStore: ticketService.getTicketStore(),
      evidenceStore: new MemoryEvidenceStore(),
      liveAdapter,
      objectiveCompletionDeadlineMs: 1000,
      playbackCompletionTimeoutMs: 1000,
      onAssessmentDispatch: async (sessionId) => {
        dispatched.push(sessionId);
      },
    });
    try {
      const { sessionSlug, ticket } = await createSessionAndTicket(
        student1Cookie,
        fixture.unitSlug,
        fixture.scenarioSlug,
      );
      const client1 = new TestWsClient(
        openWs(gateway.port, sessionSlug, { cookie: student1Cookie }),
      );
      await client1.waitOpen();
      client1.sendHello(ticket.ticket);
      await client1.waitForEvent((e) => e.type === 'ready');
      const callbacks1 = liveAdapter.callbackSets[0]!;
      await Promise.all([
        callbacks1.onObjectiveSignal(
          { objectiveKey: 'greet', status: 'met' },
          { providerMessageId: 1 },
        ),
        callbacks1.onObjectiveSignal(
          { objectiveKey: 'close_call', status: 'met' },
          { providerMessageId: 1 },
        ),
      ]);
      callbacks1.onTurnStart();
      callbacks1.onAudioChunk(new Uint8Array(320));
      callbacks1.onTurnComplete();
      await client1.waitForBinaryCount(1);
      client1.socket.close();
      await client1.waitClose();
      const [sessionRow] = await sql`
        SELECT id FROM app.practice_sessions WHERE slug = ${sessionSlug}
      `;
      let interrupted = '';
      for (let i = 0; i < 40; i += 1) {
        const [row] = await sql`
          SELECT interaction_status FROM app.practice_sessions
           WHERE id = ${sessionRow.id}
        `;
        interrupted = row.interaction_status;
        if (interrupted === 'interrupted') break;
        await Bun.sleep(20);
      }
      expect(interrupted).toBe('interrupted');

      const resumeTicket = await issueFreshTicket(student1Cookie, sessionSlug);
      const client2 = new TestWsClient(
        openWs(gateway.port, sessionSlug, { cookie: student1Cookie }),
      );
      await client2.waitOpen();
      client2.sendHello(resumeTicket.ticket);
      const ready = await client2.waitForEvent((e) => e.type === 'ready');
      if (ready.type === 'ready') expect(ready.payload.resumed).toBe(true);
      const callbacks2 = liveAdapter.callbackSets[1]!;
      callbacks2.onTurnStart();
      callbacks2.onAudioChunk(new Uint8Array(320));
      callbacks2.onTurnComplete();
      await client2.waitForBinaryCount(1);
      const lastFrame = client2.binaryFrames.at(-1)!;
      client2.socket.send(
        JSON.stringify({
          type: 'playback_ack',
          sequence: '2',
          payload: {
            playbackGeneration: lastFrame.playbackGeneration.toString(),
            lastPlayedAudioSequence: lastFrame.audioSequence.toString(),
          },
        }),
      );
      const terminal = await client2.waitForEvent((e) => e.type === 'terminal');
      if (terminal.type === 'terminal') {
        expect(terminal.payload.status.endReason).toBe('objectives_met');
      }
      expect(await client2.waitClose()).toBe(1000);
      expect(dispatched).toHaveLength(1);
    } finally {
      await gateway.close();
    }
  });

  test('persists dependency invalidation before progress and preserves incomplete manual finish state', async () => {
    const fixture = await createPublishedConversationFixture(sql, {
      synthetic: true,
      initiator: 'student',
      simulationFacts: {
        orderItem: { description: 'Main item', value: 'Chicken' },
        orderSide: { description: 'Side item', value: 'Rice' },
      },
      simulationEvents: [
        {
          key: 'order_confirmed',
          trigger: 'Waiter confirms the order',
          outcomes: [
            {
              key: 'confirmed',
              description: 'Order confirmed',
              factKeys: ['orderItem', 'orderSide'],
            },
          ],
        },
        {
          key: 'order_changed',
          trigger: 'Guest changes an item',
          outcomes: [
            {
              key: 'changed',
              description: 'Main item changed',
              factKeys: ['orderItem'],
              invalidatesFactKeys: ['orderItem'],
            },
          ],
        },
      ],
      objectiveRules: [
        {
          objectiveKey: 'verify_order',
          rule: 'Verify order',
          required: true,
          verifiedFactKeys: ['orderItem', 'orderSide'],
        },
        { objectiveKey: 'greet', rule: 'Greet guest', required: true },
      ],
    });
    const liveAdapter = new MockLiveAdapter({
      chunksPerResponse: 1,
      chunkBytes: 160,
      chunkDelayMs: 1,
      framesPerStudentTurn: 2,
      simulationEventsOnTurn: [
        { turn: 1, eventKey: 'order_confirmed', outcomeKey: 'confirmed' },
        { turn: 3, eventKey: 'order_changed', outcomeKey: 'changed' },
      ],
      objectiveSignalsOnTurn: [
        {
          turn: 2,
          objectiveKey: 'verify_order',
          status: 'met',
          evidence: [{ eventKey: 'order_confirmed', outcomeKey: 'confirmed' }],
        },
        {
          turn: 4,
          objectiveKey: 'greet',
          status: 'met',
        },
      ],
    });
    const gateway = await gatewayMod.createConversationGateway({
      db: authDb.getAuthDb(),
      ticketStore: ticketService.getTicketStore(),
      evidenceStore: new MemoryEvidenceStore(),
      liveAdapter,
      objectiveCompletionDeadlineMs: 1000,
      playbackCompletionTimeoutMs: 1000,
    });
    try {
      const { sessionSlug, ticket } = await createSessionAndTicket(
        student1Cookie,
        fixture.unitSlug,
        fixture.scenarioSlug,
      );
      const client = new TestWsClient(
        openWs(gateway.port, sessionSlug, { cookie: student1Cookie }),
      );
      await client.waitOpen();
      client.sendHello(ticket.ticket);
      await client.waitForEvent((e) => e.type === 'ready');
      const [sessionRow] = await sql`
        SELECT id FROM app.practice_sessions WHERE slug = ${sessionSlug}
      `;
      sendStudentAudio(client, 1n);
      sendStudentAudio(client, 2n);
      await Bun.sleep(40);
      expect(client.events.some((e) => e.type === 'objective_progress')).toBe(
        false,
      );
      const [afterEvent] = await sql`
        SELECT objective_outcomes
          FROM app.conversation_sessions
         WHERE session_id = ${sessionRow.id}
      `;
      expect(afterEvent.objective_outcomes).toEqual({
        objectives: [
          { key: 'verify_order', status: 'pending' },
          { key: 'greet', status: 'pending' },
        ],
        events: [{ eventKey: 'order_confirmed', outcomeKey: 'confirmed' }],
      });

      sendStudentAudio(client, 3n);
      sendStudentAudio(client, 4n);
      const firstProgress = await client.waitForEvent(
        (e) => e.type === 'objective_progress',
      );
      if (firstProgress.type === 'objective_progress') {
        expect(firstProgress.payload.objectives).toEqual([
          { key: 'verify_order', status: 'met' },
          { key: 'greet', status: 'pending' },
        ]);
      }
      const [afterFirst] = await sql`
        SELECT objective_outcomes
          FROM app.conversation_sessions
         WHERE session_id = ${sessionRow.id}
      `;
      expect(afterFirst.objective_outcomes).toEqual({
        objectives: [
          { key: 'verify_order', status: 'met' },
          { key: 'greet', status: 'pending' },
        ],
        events: [{ eventKey: 'order_confirmed', outcomeKey: 'confirmed' }],
      });

      sendStudentAudio(client, 5n);
      sendStudentAudio(client, 6n);
      const invalidation = await client.waitForEvent(
        (e) =>
          e.type === 'objective_progress' &&
          e.payload.objectives.some(
            (item) => item.key === 'verify_order' && item.status === 'pending',
          ),
      );
      if (invalidation.type === 'objective_progress') {
        expect(invalidation.payload.objectives).toEqual([
          { key: 'verify_order', status: 'pending' },
          { key: 'greet', status: 'pending' },
        ]);
      }
      const [afterChange] = await sql`
        SELECT objective_outcomes
          FROM app.conversation_sessions
         WHERE session_id = ${sessionRow.id}
      `;
      expect(afterChange.objective_outcomes.events).toEqual([
        { eventKey: 'order_confirmed', outcomeKey: 'confirmed' },
        { eventKey: 'order_changed', outcomeKey: 'changed' },
      ]);

      sendStudentAudio(client, 7n);
      sendStudentAudio(client, 8n);
      const secondProgress = await client.waitForEvent(
        (e) =>
          e.type === 'objective_progress' &&
          e.payload.objectives.some(
            (item) => item.key === 'greet' && item.status === 'met',
          ),
      );
      if (secondProgress.type === 'objective_progress') {
        expect(secondProgress.payload.objectives).toEqual([
          { key: 'verify_order', status: 'pending' },
          { key: 'greet', status: 'met' },
        ]);
      }
      const [afterSecond] = await sql`
        SELECT objective_outcomes
          FROM app.conversation_sessions
         WHERE session_id = ${sessionRow.id}
      `;
      expect(afterSecond.objective_outcomes).toEqual({
        objectives: [
          { key: 'verify_order', status: 'pending' },
          { key: 'greet', status: 'met' },
        ],
        events: [
          { eventKey: 'order_confirmed', outcomeKey: 'confirmed' },
          { eventKey: 'order_changed', outcomeKey: 'changed' },
        ],
      });
      await Bun.sleep(40);
      expect(client.events.some((e) => e.type === 'terminal')).toBe(false);

      sendFinish(client, '1', '2');
      const terminal = await client.waitForEvent((e) => e.type === 'terminal');
      if (terminal.type === 'terminal') {
        expect(terminal.payload.status.endReason).toBe('manual_finish');
      }
      expect(await client.waitClose()).toBe(1000);
      const [finalSession] = await sql`
        SELECT interaction_status, end_reason
          FROM app.practice_sessions
         WHERE id = ${sessionRow.id}
      `;
      expect(finalSession.interaction_status).toBe('finished');
      expect(finalSession.end_reason).toBe('manual_finish');
      const [finalConv] = await sql`
        SELECT objective_outcomes
          FROM app.conversation_sessions
         WHERE session_id = ${sessionRow.id}
      `;
      expect(finalConv.objective_outcomes).toEqual({
        objectives: [
          { key: 'verify_order', status: 'pending' },
          { key: 'greet', status: 'met' },
        ],
        events: [
          { eventKey: 'order_confirmed', outcomeKey: 'confirmed' },
          { eventKey: 'order_changed', outcomeKey: 'changed' },
        ],
      });
    } finally {
      await gateway.close();
    }
  });

  test('reconnect restores durable objective progress and duplicate signals do not rewrite it', async () => {
    const fixture = await createPublishedConversationFixture(sql, {
      synthetic: true,
      initiator: 'student',
      objectiveRules: [
        { objectiveKey: 'greet', rule: 'Greet guest', required: true },
        { objectiveKey: 'confirm', rule: 'Confirm order', required: true },
      ],
    });
    const liveAdapter = new MockLiveAdapter({
      chunksPerResponse: 1,
      chunkBytes: 160,
      chunkDelayMs: 1,
      framesPerStudentTurn: 2,
      meetObjectiveOnTurn: { turn: 1, objectiveKey: 'greet' },
    });
    const gateway = await gatewayMod.createConversationGateway({
      db: authDb.getAuthDb(),
      ticketStore: ticketService.getTicketStore(),
      evidenceStore: new MemoryEvidenceStore(),
      liveAdapter,
      objectiveCompletionDeadlineMs: 1000,
      playbackCompletionTimeoutMs: 100,
    });
    try {
      const { sessionSlug, ticket } = await createSessionAndTicket(
        student1Cookie,
        fixture.unitSlug,
        fixture.scenarioSlug,
      );
      const client1 = new TestWsClient(
        openWs(gateway.port, sessionSlug, { cookie: student1Cookie }),
      );
      await client1.waitOpen();
      client1.sendHello(ticket.ticket);
      await client1.waitForEvent((e) => e.type === 'ready');
      sendStudentAudio(client1, 1n);
      sendStudentAudio(client1, 2n);
      await client1.waitForEvent((e) => e.type === 'objective_progress');
      const [sessionRow] = await sql`
        SELECT id FROM app.practice_sessions WHERE slug = ${sessionSlug}
      `;
      const [beforeReconnect] = await sql`
        SELECT objective_outcomes
          FROM app.conversation_sessions
         WHERE session_id = ${sessionRow.id}
      `;
      expect(beforeReconnect.objective_outcomes).toEqual({
        objectives: [
          { key: 'greet', status: 'met' },
          { key: 'confirm', status: 'pending' },
        ],
        events: [],
      });
      client1.socket.close();
      await client1.waitClose();
      let interrupted = '';
      for (let i = 0; i < 40; i += 1) {
        const [row] = await sql`
          SELECT interaction_status
            FROM app.practice_sessions
           WHERE id = ${sessionRow.id}
        `;
        interrupted = row.interaction_status;
        if (interrupted === 'interrupted') break;
        await Bun.sleep(20);
      }
      expect(interrupted).toBe('interrupted');

      const resumeTicket = await issueFreshTicket(student1Cookie, sessionSlug);
      const client2 = new TestWsClient(
        openWs(gateway.port, sessionSlug, { cookie: student1Cookie }),
      );
      await client2.waitOpen();
      client2.sendHello(resumeTicket.ticket);
      const resumed = await client2.waitForEvent((e) => e.type === 'ready');
      if (resumed.type === 'ready') {
        expect(resumed.payload.resumed).toBe(true);
      }
      const detailRes = await sessionDetailRoute.GET(
        new Request(`${BASE_URL}/api/v1/sessions/${sessionSlug}`, {
          headers: { cookie: student1Cookie },
        }),
        { params: Promise.resolve({ sessionSlug }) },
      );
      expect(detailRes.status).toBe(200);
      const detail = conversationSessionSchema.parse(await detailRes.json());
      expect(detail.progress.objectiveProgress).toEqual([
        { key: 'greet', status: 'met' },
        { key: 'confirm', status: 'pending' },
      ]);
      sendStudentAudio(client2, 1n);
      sendStudentAudio(client2, 2n);
      await Bun.sleep(80);
      expect(client2.events.some((e) => e.type === 'objective_progress')).toBe(
        false,
      );
      const [afterReplay] = await sql`
        SELECT objective_outcomes
          FROM app.conversation_sessions
         WHERE session_id = ${sessionRow.id}
      `;
      expect(afterReplay.objective_outcomes).toEqual(
        beforeReconnect.objective_outcomes,
      );
      client2.socket.close();
      await client2.waitClose();
    } finally {
      await gateway.close();
    }
  });

  test('v2 objective snapshot remains readable but weak events cannot satisfy verified completion after reconnect', async () => {
    const fixture = await createPublishedConversationFixture(sql, {
      synthetic: true,
      initiator: 'student',
      simulationFacts: {
        orderItem: { description: 'Main item', value: 'Chicken' },
      },
      simulationEvents: [
        {
          key: 'order_confirmed',
          trigger: 'Waiter confirms the order',
          outcomes: [
            {
              key: 'confirmed',
              description: 'Order confirmed',
              factKeys: ['orderItem'],
            },
          ],
        },
      ],
      objectiveRules: [
        {
          objectiveKey: 'verify_order',
          rule: 'Verify order',
          required: true,
          verifiedFactKeys: ['orderItem'],
        },
      ],
    });
    const liveAdapter = new ManualLiveAdapter();
    const dispatched: string[] = [];
    const gateway = await gatewayMod.createConversationGateway({
      db: authDb.getAuthDb(),
      ticketStore: ticketService.getTicketStore(),
      evidenceStore: new MemoryEvidenceStore(),
      liveAdapter,
      objectiveCompletionDeadlineMs: 1000,
      playbackCompletionTimeoutMs: 100,
      onAssessmentDispatch: async (sessionId) => {
        dispatched.push(sessionId);
      },
    });
    try {
      const { sessionSlug, ticket } = await createSessionAndTicket(
        student1Cookie,
        fixture.unitSlug,
        fixture.scenarioSlug,
      );
      const [sessionRow] = await sql`
        SELECT id FROM app.practice_sessions WHERE slug = ${sessionSlug}
      `;
      const v2State = {
        objectives: [{ key: 'verify_order', status: 'met' }],
        events: [{ eventKey: 'order_confirmed', outcomeKey: 'confirmed' }],
      };
      await sql`
        UPDATE app.conversation_sessions
           SET objective_outcomes = ${v2State}::jsonb,
               objective_schema_version = 2
         WHERE session_id = ${sessionRow.id}
      `;
      const client = new TestWsClient(
        openWs(gateway.port, sessionSlug, { cookie: student1Cookie }),
      );
      await client.waitOpen();
      client.sendHello(ticket.ticket);
      await client.waitForEvent((e) => e.type === 'ready');
      const callbacks = liveAdapter.callbackSets[0]!;
      const evidence = [
        { eventKey: 'order_confirmed', outcomeKey: 'confirmed' },
      ];
      await callbacks.onObjectiveSignal(
        { objectiveKey: 'verify_order', status: 'met', evidence },
        { providerMessageId: 1 },
      );
      await Bun.sleep(60);
      expect(client.events.some((e) => e.type === 'terminal')).toBe(false);
      expect(dispatched).toHaveLength(0);
      const [afterLegacy] = await sql`
        SELECT objective_outcomes, objective_schema_version
          FROM app.conversation_sessions
         WHERE session_id = ${sessionRow.id}
      `;
      expect(afterLegacy.objective_schema_version).toBe(2);
      expect(afterLegacy.objective_outcomes).toEqual(v2State);

      // Fresh v3 application evidence can satisfy the objective.
      sendStudentAudio(client, 1n);
      await client.waitForEvent(
        (e) =>
          e.type === 'audio_ack' && e.payload.lastAcceptedAudioSequence === '1',
      );
      await callbacks.onSimulationEvent?.(
        { eventKey: 'order_confirmed', outcomeKey: 'confirmed' },
        { providerMessageId: 2 },
      );
      await callbacks.onObjectiveSignal(
        { objectiveKey: 'verify_order', status: 'met', evidence },
        { providerMessageId: 3 },
      );
      const [afterV3] = await sql`
        SELECT objective_schema_version
          FROM app.conversation_sessions
         WHERE session_id = ${sessionRow.id}
      `;
      expect(afterV3.objective_schema_version).toBe(3);
      client.socket.close();
      await client.waitClose();
    } finally {
      await gateway.close();
    }
  });

  test('obsolete connections and closed runtimes cannot mutate objective state', async () => {
    const fixture = await createPublishedConversationFixture(sql, {
      synthetic: true,
      initiator: 'student',
      objectiveRules: [
        { objectiveKey: 'greet', rule: 'Greet guest', required: true },
        { objectiveKey: 'confirm', rule: 'Confirm order', required: true },
      ],
    });
    const liveAdapter = new ManualLiveAdapter();
    const gateway = await gatewayMod.createConversationGateway({
      db: authDb.getAuthDb(),
      ticketStore: ticketService.getTicketStore(),
      evidenceStore: new MemoryEvidenceStore(),
      liveAdapter,
    });
    try {
      const { sessionSlug, ticket } = await createSessionAndTicket(
        student1Cookie,
        fixture.unitSlug,
        fixture.scenarioSlug,
      );
      const client1 = new TestWsClient(
        openWs(gateway.port, sessionSlug, { cookie: student1Cookie }),
      );
      await client1.waitOpen();
      client1.sendHello(ticket.ticket);
      await client1.waitForEvent((e) => e.type === 'ready');
      const ticket2 = await issueFreshTicket(student1Cookie, sessionSlug);
      const client2 = new TestWsClient(
        openWs(gateway.port, sessionSlug, { cookie: student1Cookie }),
      );
      await client2.waitOpen();
      client2.sendHello(ticket2.ticket);
      await client2.waitForEvent((e) => e.type === 'ready');
      expect(await client1.waitClose()).toBe(1008);
      expect(liveAdapter.callbackSets).toHaveLength(2);
      const [sessionRow] = await sql`
        SELECT id FROM app.practice_sessions WHERE slug = ${sessionSlug}
      `;

      await liveAdapter.callbackSets[0]!.onObjectiveSignal({
        objectiveKey: 'greet',
        status: 'met',
      });
      const [afterStale] = await sql`
        SELECT objective_outcomes
          FROM app.conversation_sessions
         WHERE session_id = ${sessionRow.id}
      `;
      expect(afterStale.objective_outcomes).toBeNull();

      await liveAdapter.callbackSets[1]!.onObjectiveSignal({
        objectiveKey: 'greet',
        status: 'met',
      });
      await client2.waitForEvent((e) => e.type === 'objective_progress');
      const [afterCurrent] = await sql`
        SELECT objective_outcomes
          FROM app.conversation_sessions
         WHERE session_id = ${sessionRow.id}
      `;
      expect(afterCurrent.objective_outcomes).toEqual({
        objectives: [
          { key: 'greet', status: 'met' },
          { key: 'confirm', status: 'pending' },
        ],
        events: [],
      });

      client2.socket.close();
      await client2.waitClose();
      let closedStatus = '';
      for (let i = 0; i < 40; i += 1) {
        const [row] = await sql`
          SELECT interaction_status
            FROM app.practice_sessions
           WHERE id = ${sessionRow.id}
        `;
        closedStatus = row.interaction_status;
        if (closedStatus === 'interrupted') break;
        await Bun.sleep(20);
      }
      expect(closedStatus).toBe('interrupted');
      await liveAdapter.callbackSets[1]!.onObjectiveSignal({
        objectiveKey: 'confirm',
        status: 'met',
      });
      const [afterClosed] = await sql`
        SELECT objective_outcomes
          FROM app.conversation_sessions
         WHERE session_id = ${sessionRow.id}
      `;
      expect(afterClosed.objective_outcomes).toEqual(
        afterCurrent.objective_outcomes,
      );
      expect(closedStatus).toBe('interrupted');
    } finally {
      await gateway.close();
    }
  });

  test('database write failure does not poison in-memory objective state and a retry succeeds', async () => {
    const fixture = await createPublishedConversationFixture(sql, {
      synthetic: true,
      initiator: 'student',
      objectiveRules: [
        { objectiveKey: 'greet', rule: 'Greet guest', required: true },
        { objectiveKey: 'confirm', rule: 'Confirm order', required: true },
      ],
    });
    const liveAdapter = new ManualLiveAdapter();
    const gateway = await gatewayMod.createConversationGateway({
      db: authDb.getAuthDb(),
      ticketStore: ticketService.getTicketStore(),
      evidenceStore: new MemoryEvidenceStore(),
      liveAdapter,
    });
    try {
      const { sessionSlug, ticket } = await createSessionAndTicket(
        student1Cookie,
        fixture.unitSlug,
        fixture.scenarioSlug,
      );
      const client = new TestWsClient(
        openWs(gateway.port, sessionSlug, { cookie: student1Cookie }),
      );
      await client.waitOpen();
      client.sendHello(ticket.ticket);
      await client.waitForEvent((e) => e.type === 'ready');
      const [sessionRow] = await sql`
        SELECT id FROM app.practice_sessions WHERE slug = ${sessionSlug}
      `;
      await sql`
        CREATE OR REPLACE FUNCTION app.p01_fail_objective_write()
        RETURNS trigger AS $$
        BEGIN
          RAISE EXCEPTION 'simulated objective write failure';
        END;
        $$ LANGUAGE plpgsql
      `;
      await sql`
        CREATE TRIGGER p01_fail_objective_write
        BEFORE UPDATE OF objective_outcomes ON app.conversation_sessions
        FOR EACH ROW EXECUTE FUNCTION app.p01_fail_objective_write()
      `;
      const callback = liveAdapter.callbackSets[0]!;
      await callback.onObjectiveSignal({
        objectiveKey: 'greet',
        status: 'met',
      });
      const [afterFailure] = await sql`
        SELECT objective_outcomes
          FROM app.conversation_sessions
         WHERE session_id = ${sessionRow.id}
      `;
      expect(afterFailure.objective_outcomes).toBeNull();
      expect(client.events.some((e) => e.type === 'objective_progress')).toBe(
        false,
      );
      await sql`DROP TRIGGER p01_fail_objective_write ON app.conversation_sessions`;
      await sql`DROP FUNCTION app.p01_fail_objective_write()`;
      await callback.onObjectiveSignal({
        objectiveKey: 'greet',
        status: 'met',
      });
      const progress = await client.waitForEvent(
        (e) => e.type === 'objective_progress',
      );
      if (progress.type === 'objective_progress') {
        expect(progress.payload.objectives[0]).toEqual({
          key: 'greet',
          status: 'met',
        });
      }
      const [afterRetry] = await sql`
        SELECT objective_outcomes
          FROM app.conversation_sessions
         WHERE session_id = ${sessionRow.id}
      `;
      expect(afterRetry.objective_outcomes).toEqual({
        objectives: [
          { key: 'greet', status: 'met' },
          { key: 'confirm', status: 'pending' },
        ],
        events: [],
      });
      client.socket.close();
      await client.waitClose();
    } finally {
      await sql`DROP TRIGGER IF EXISTS p01_fail_objective_write ON app.conversation_sessions`;
      await sql`DROP FUNCTION IF EXISTS app.p01_fail_objective_write()`;
      await gateway.close();
    }
  });

  test('compare-and-set persistence rejects stale objective overwrites without losing newer state', async () => {
    const fixture = await createPublishedConversationFixture(sql, {
      synthetic: true,
      initiator: 'student',
      objectiveRules: [
        { objectiveKey: 'greet', rule: 'Greet guest', required: true },
        { objectiveKey: 'confirm', rule: 'Confirm order', required: true },
      ],
    });
    const liveAdapter = new ManualLiveAdapter();
    const gateway = await gatewayMod.createConversationGateway({
      db: authDb.getAuthDb(),
      ticketStore: ticketService.getTicketStore(),
      evidenceStore: new MemoryEvidenceStore(),
      liveAdapter,
    });
    try {
      const { sessionSlug, ticket } = await createSessionAndTicket(
        student1Cookie,
        fixture.unitSlug,
        fixture.scenarioSlug,
      );
      const client = new TestWsClient(
        openWs(gateway.port, sessionSlug, { cookie: student1Cookie }),
      );
      await client.waitOpen();
      client.sendHello(ticket.ticket);
      await client.waitForEvent((e) => e.type === 'ready');
      const [sessionRow] = await sql`
        SELECT id FROM app.practice_sessions WHERE slug = ${sessionSlug}
      `;
      const db = authDb.getAuthDb();
      const first = {
        objectives: [
          { key: 'greet', status: 'met' },
          { key: 'confirm', status: 'pending' },
        ],
        events: [],
      };
      const newer = {
        objectives: [
          { key: 'greet', status: 'met' },
          { key: 'confirm', status: 'unknown' },
        ],
        events: [],
      };
      expect(
        await persistConversationObjectiveState(db, {
          sessionId: sessionRow.id,
          expected: null,
          next: first,
        }),
      ).toBe('updated');
      // A stale writer expecting the old state cannot overwrite newer state.
      expect(
        await persistConversationObjectiveState(db, {
          sessionId: sessionRow.id,
          expected: null,
          next: {
            objectives: [
              { key: 'greet', status: 'pending' },
              { key: 'confirm', status: 'pending' },
            ],
            events: [],
          },
        }),
      ).toBe('conflict');
      const [afterStaleWrite] = await sql`
        SELECT objective_outcomes
          FROM app.conversation_sessions
         WHERE session_id = ${sessionRow.id}
      `;
      expect(afterStaleWrite.objective_outcomes).toEqual(first);
      expect(
        await persistConversationObjectiveState(db, {
          sessionId: sessionRow.id,
          expected: first,
          next: newer,
        }),
      ).toBe('updated');
      const [afterNewer] = await sql`
        SELECT objective_outcomes
          FROM app.conversation_sessions
         WHERE session_id = ${sessionRow.id}
      `;
      expect(afterNewer.objective_outcomes).toEqual(newer);
      client.socket.close();
      await client.waitClose();
    } finally {
      await gateway.close();
    }
  });

  test('reloads durable objective state on CAS conflict and retries the queued signal', async () => {
    const fixture = await createPublishedConversationFixture(sql, {
      synthetic: true,
      initiator: 'student',
      objectiveRules: [
        { objectiveKey: 'greet', rule: 'Greet guest', required: true },
        { objectiveKey: 'confirm', rule: 'Confirm order', required: true },
      ],
    });
    const liveAdapter = new ManualLiveAdapter();
    const gateway = await gatewayMod.createConversationGateway({
      db: authDb.getAuthDb(),
      ticketStore: ticketService.getTicketStore(),
      evidenceStore: new MemoryEvidenceStore(),
      liveAdapter,
      objectiveCompletionDeadlineMs: 5000,
    });
    try {
      const { sessionSlug, ticket } = await createSessionAndTicket(
        student1Cookie,
        fixture.unitSlug,
        fixture.scenarioSlug,
      );
      const client = new TestWsClient(
        openWs(gateway.port, sessionSlug, { cookie: student1Cookie }),
      );
      await client.waitOpen();
      client.sendHello(ticket.ticket);
      await client.waitForEvent((e) => e.type === 'ready');
      const [sessionRow] = await sql`
        SELECT id FROM app.practice_sessions WHERE slug = ${sessionSlug}
      `;
      const externalState = {
        objectives: [
          { key: 'greet', status: 'met' },
          { key: 'confirm', status: 'pending' },
        ],
        events: [],
      };
      await sql`
        UPDATE app.conversation_sessions
           SET objective_outcomes = ${externalState}::jsonb,
               objective_schema_version = 3
         WHERE session_id = ${sessionRow.id}
      `;
      await liveAdapter.callbackSets[0]!.onObjectiveSignal({
        objectiveKey: 'confirm',
        status: 'met',
      });
      const progress = await client.waitForEvent(
        (e) =>
          e.type === 'objective_progress' &&
          e.payload.objectives.some(
            (item) => item.key === 'confirm' && item.status === 'met',
          ),
      );
      if (progress.type === 'objective_progress') {
        expect(progress.payload.objectives).toEqual([
          { key: 'greet', status: 'met' },
          { key: 'confirm', status: 'met' },
        ]);
      }
      const [afterConflict] = await sql`
        SELECT objective_outcomes
          FROM app.conversation_sessions
         WHERE session_id = ${sessionRow.id}
      `;
      expect(afterConflict.objective_outcomes).toEqual({
        objectives: [
          { key: 'greet', status: 'met' },
          { key: 'confirm', status: 'met' },
        ],
        events: [],
      });
      client.socket.close();
      await client.waitClose();
    } finally {
      await gateway.close();
    }
  });

  test('enforces oversized frame close (1009), out-of-order close (1002), inactivity timer, reconnect recovery, and mid-session revocation', async () => {
    const inactivityFixture = await createPublishedConversationFixture(sql, {
      synthetic: true,
      initiator: 'student',
      inactivityLimitMs: 120,
    });
    const fixture = await createPublishedConversationFixture(sql, {
      synthetic: true,
      initiator: 'student',
    });

    const evidenceStore = new MemoryEvidenceStore();
    const liveAdapter = new MockLiveAdapter({ framesPerStudentTurn: 1 });
    const gateway = await gatewayMod.createConversationGateway({
      db: authDb.getAuthDb(),
      ticketStore: ticketService.getTicketStore(),
      evidenceStore,
      liveAdapter,
      maxFrameBytes: 512,
      authRecheckIntervalMs: 80,
    });

    try {
      // 1) Inactivity timer closes session cleanly with endReason = 'inactivity'
      const sInact = await createSessionAndTicket(
        student1Cookie,
        inactivityFixture.unitSlug,
        inactivityFixture.scenarioSlug,
      );
      const cInact = new TestWsClient(
        openWs(gateway.port, sInact.sessionSlug, { cookie: student1Cookie }),
      );
      await cInact.waitOpen();
      cInact.sendHello(sInact.ticket.ticket);
      const termInact = await cInact.waitForEvent((e) => e.type === 'terminal');
      if (termInact.type === 'terminal') {
        expect(termInact.payload.status.endReason).toBe('inactivity');
      }
      expect(await cInact.waitClose()).toBe(1000);

      // 2) Oversized binary frame -> 1009
      const sBig = await createSessionAndTicket(
        student1Cookie,
        fixture.unitSlug,
        fixture.scenarioSlug,
      );
      const cBig = new TestWsClient(
        openWs(gateway.port, sBig.sessionSlug, { cookie: student1Cookie }),
      );
      await cBig.waitOpen();
      cBig.sendHello(sBig.ticket.ticket);
      await cBig.waitForEvent((e) => e.type === 'ready');
      cBig.socket.send(new Uint8Array(600), { binary: true });
      expect(await cBig.waitClose()).toBe(1009);
      await Bun.sleep(50);

      // 3) Out-of-order audioSequence (skipping 1 -> sending 2) -> 1002
      const sOrder = await createSessionAndTicket(
        student1Cookie,
        fixture.unitSlug,
        fixture.scenarioSlug,
      );
      const cOrder = new TestWsClient(
        openWs(gateway.port, sOrder.sessionSlug, { cookie: student1Cookie }),
      );
      await cOrder.waitOpen();
      cOrder.sendHello(sOrder.ticket.ticket);
      await cOrder.waitForEvent((e) => e.type === 'ready');
      cOrder.socket.send(
        encodeBinaryAudioFrame({
          audioSequence: 2n,
          playbackGeneration: 0n,
          captureOffsetMs: 0n,
          payload: new Uint8Array([1, 2, 3]),
        }),
        { binary: true },
      );
      expect(await cOrder.waitClose()).toBe(1002);
      await Bun.sleep(50);

      // 4) Recoverable disconnect -> interrupted -> reconnect with fresh ticket (resumed: true)
      const sRec = await createSessionAndTicket(
        student1Cookie,
        fixture.unitSlug,
        fixture.scenarioSlug,
      );
      const cRec1 = new TestWsClient(
        openWs(gateway.port, sRec.sessionSlug, { cookie: student1Cookie }),
      );
      await cRec1.waitOpen();
      cRec1.sendHello(sRec.ticket.ticket);
      await cRec1.waitForEvent((e) => e.type === 'ready');
      cRec1.socket.send(
        encodeBinaryAudioFrame({
          audioSequence: 1n,
          playbackGeneration: 0n,
          captureOffsetMs: 50n,
          payload: new Uint8Array(100).fill(7),
        }),
        { binary: true },
      );
      await cRec1.waitForEvent((e) => e.type === 'audio_ack');
      cRec1.socket.close();
      await cRec1.waitClose();

      let interruptedStatus = '';
      for (let attempt = 0; attempt < 40; attempt += 1) {
        const [row] = await sql`
          SELECT interaction_status FROM app.practice_sessions WHERE slug = ${sRec.sessionSlug}
        `;
        interruptedStatus = row.interaction_status;
        if (interruptedStatus === 'interrupted') break;
        await Bun.sleep(40);
      }
      expect(interruptedStatus).toBe('interrupted');

      const resumeTicket = await issueFreshTicket(
        student1Cookie,
        sRec.sessionSlug,
      );
      const cRec2 = new TestWsClient(
        openWs(gateway.port, sRec.sessionSlug, { cookie: student1Cookie }),
      );
      await cRec2.waitOpen();
      cRec2.sendHello(resumeTicket.ticket);
      const readyResumed = await cRec2.waitForEvent((e) => e.type === 'ready');
      if (readyResumed.type === 'ready') {
        expect(readyResumed.payload.resumed).toBe(true);
      }

      // 5) Mid-session account deactivation closes socket with 1008
      await sql`
        UPDATE app.user_profiles SET status = 'inactive' WHERE id = ${student1ProfileId}
      `;
      expect(await cRec2.waitClose()).toBe(1008);
      await sql`
        UPDATE app.user_profiles SET status = 'active' WHERE id = ${student1ProfileId}
      `;

      expect(BINARY_HEADER_BYTES).toBe(25);
    } finally {
      await gateway.close();
    }
  });

  test('retryable provider failure closes with 1011 and leaves the session resumable', async () => {
    const fixture = await createPublishedConversationFixture(sql, {
      synthetic: true,
      initiator: 'student',
    });
    const gateway = await gatewayMod.createConversationGateway({
      db: authDb.getAuthDb(),
      ticketStore: ticketService.getTicketStore(),
      evidenceStore: new MemoryEvidenceStore(),
      liveAdapter: new MockLiveAdapter({
        framesPerStudentTurn: 1,
        errorOnTurn: { turn: 1, retryable: true },
      }),
    });

    try {
      const session = await createSessionAndTicket(
        student1Cookie,
        fixture.unitSlug,
        fixture.scenarioSlug,
      );
      const client = new TestWsClient(
        openWs(gateway.port, session.sessionSlug, { cookie: student1Cookie }),
      );
      await client.waitOpen();
      client.sendHello(session.ticket.ticket);
      await client.waitForEvent((e) => e.type === 'ready');
      client.socket.send(
        encodeBinaryAudioFrame({
          audioSequence: 1n,
          playbackGeneration: 0n,
          captureOffsetMs: 0n,
          payload: new Uint8Array(100).fill(7),
        }),
        { binary: true },
      );
      expect(await client.waitClose()).toBe(1011);

      let status = '';
      for (let attempt = 0; attempt < 40; attempt += 1) {
        const [row] = await sql`
          SELECT interaction_status FROM app.practice_sessions WHERE slug = ${session.sessionSlug}
        `;
        status = row.interaction_status;
        if (status === 'interrupted') break;
        await Bun.sleep(40);
      }
      expect(status).toBe('interrupted');
    } finally {
      await gateway.close();
    }
  });

  test('supports WS cancel with evidence purge, connectionEpoch takeover supersede, and maxDurationMs hard limit', async () => {
    const durationFixture = await createPublishedConversationFixture(sql, {
      synthetic: true,
      initiator: 'student',
      maxDurationMs: 140,
    });
    const fixture = await createPublishedConversationFixture(sql, {
      synthetic: true,
      initiator: 'student',
    });

    const evidenceStore = new MemoryEvidenceStore();
    const liveAdapter = new MockLiveAdapter({ framesPerStudentTurn: 2 });
    const gateway = await gatewayMod.createConversationGateway({
      db: authDb.getAuthDb(),
      ticketStore: ticketService.getTicketStore(),
      evidenceStore,
      liveAdapter,
    });

    try {
      // 1) WS cancel: stale revision error without disconnect, then valid cancel -> terminal + purge
      const sCancel = await createSessionAndTicket(
        student1Cookie,
        fixture.unitSlug,
        fixture.scenarioSlug,
      );
      const cCancel = new TestWsClient(
        openWs(gateway.port, sCancel.sessionSlug, { cookie: student1Cookie }),
      );
      await cCancel.waitOpen();
      cCancel.sendHello(sCancel.ticket.ticket);
      await cCancel.waitForEvent((e) => e.type === 'ready');

      cCancel.socket.send(
        encodeBinaryAudioFrame({
          audioSequence: 1n,
          playbackGeneration: 0n,
          captureOffsetMs: 0n,
          payload: new Uint8Array(160).fill(5),
        }),
        { binary: true },
      );
      await cCancel.waitForEvent((e) => e.type === 'audio_ack');

      cCancel.socket.send(
        JSON.stringify({
          type: 'cancel',
          sequence: '2',
          payload: { expectedStateRevision: '999' },
        }),
      );
      const staleErr = await cCancel.waitForEvent((e) => e.type === 'error');
      if (staleErr.type === 'error') {
        expect(staleErr.payload.code).toBe('STALE_VERSION');
      }

      cCancel.socket.send(
        JSON.stringify({
          type: 'cancel',
          sequence: '3',
          payload: { expectedStateRevision: '1' },
        }),
      );
      const cancelTerminal = await cCancel.waitForEvent(
        (e) => e.type === 'terminal',
      );
      if (cancelTerminal.type === 'terminal') {
        expect(cancelTerminal.payload.status.interactionStatus).toBe(
          'cancelled',
        );
        expect(cancelTerminal.payload.status.endReason).toBe('cancelled');
      }
      expect(await cCancel.waitClose()).toBe(1000);

      const [cancelSessionRow] = await sql`
        SELECT id FROM app.practice_sessions WHERE slug = ${sCancel.sessionSlug}
      `;
      expect(
        await evidenceStore.loadSessionEvidence(cancelSessionRow.id),
      ).toBeNull();
      const cancelRefs = await sql`
        SELECT id FROM app.temporary_evidence_refs WHERE session_id = ${cancelSessionRow.id}
      `;
      expect(cancelRefs).toHaveLength(0);

      // 2) connectionEpoch takeover supersedes active connection with 1008
      const sEpoch = await createSessionAndTicket(
        student1Cookie,
        fixture.unitSlug,
        fixture.scenarioSlug,
      );
      const cOld = new TestWsClient(
        openWs(gateway.port, sEpoch.sessionSlug, { cookie: student1Cookie }),
      );
      await cOld.waitOpen();
      cOld.sendHello(sEpoch.ticket.ticket);
      const rOld = await cOld.waitForEvent((e) => e.type === 'ready');
      const oldEpoch =
        rOld.type === 'ready' ? BigInt(rOld.payload.connectionEpoch) : 0n;

      const freshTicket = await issueFreshTicket(
        student1Cookie,
        sEpoch.sessionSlug,
      );
      const cNew = new TestWsClient(
        openWs(gateway.port, sEpoch.sessionSlug, { cookie: student1Cookie }),
      );
      await cNew.waitOpen();
      cNew.sendHello(freshTicket.ticket);
      const rNew = await cNew.waitForEvent((e) => e.type === 'ready');
      if (rNew.type === 'ready') {
        expect(rNew.payload.resumed).toBe(true);
        expect(BigInt(rNew.payload.connectionEpoch)).toBeGreaterThan(oldEpoch);
      }

      const supersededErr = await cOld.waitForEvent((e) => e.type === 'error');
      if (supersededErr.type === 'error') {
        expect(supersededErr.payload.code).toBe('INVALID_TRANSITION');
      }
      expect(await cOld.waitClose()).toBe(1008);

      cNew.socket.send(
        JSON.stringify({ type: 'ping', sequence: '2', payload: {} }),
      );
      await cNew.waitForEvent((e) => e.type === 'pong');
      cNew.socket.close();
      await cNew.waitClose();

      // 3) maxDurationMs hard limit finishes cleanly with endReason = 'duration_limit'
      const sDur = await createSessionAndTicket(
        student1Cookie,
        durationFixture.unitSlug,
        durationFixture.scenarioSlug,
      );
      const cDur = new TestWsClient(
        openWs(gateway.port, sDur.sessionSlug, { cookie: student1Cookie }),
      );
      await cDur.waitOpen();
      cDur.sendHello(sDur.ticket.ticket);
      await cDur.waitForEvent((e) => e.type === 'ready');
      cDur.socket.send(
        encodeBinaryAudioFrame({
          audioSequence: 1n,
          playbackGeneration: 0n,
          captureOffsetMs: 0n,
          payload: new Uint8Array(120).fill(9),
        }),
        { binary: true },
      );

      const durTerminal = await cDur.waitForEvent(
        (e) => e.type === 'terminal',
        3000,
      );
      if (durTerminal.type === 'terminal') {
        expect(durTerminal.payload.status.interactionStatus).toBe('finished');
        expect(durTerminal.payload.status.endReason).toBe('duration_limit');
      }
      expect(await cDur.waitClose()).toBe(1000);
    } finally {
      await gateway.close();
    }
  });

  test('refreshes evidence expiry while a session stays active', async () => {
    const fixture = await createPublishedConversationFixture(sql, {
      synthetic: true,
      initiator: 'student',
    });
    const gateway = await gatewayMod.createConversationGateway({
      db: authDb.getAuthDb(),
      ticketStore: ticketService.getTicketStore(),
      evidenceStore: new MemoryEvidenceStore(),
      liveAdapter: new ManualLiveAdapter(),
      authRecheckIntervalMs: 50,
    });
    try {
      const { sessionSlug, ticket } = await createSessionAndTicket(
        student1Cookie,
        fixture.unitSlug,
        fixture.scenarioSlug,
      );
      const client = new TestWsClient(
        openWs(gateway.port, sessionSlug, { cookie: student1Cookie }),
      );
      await client.waitOpen();
      client.sendHello(ticket.ticket);
      await client.waitForEvent((e) => e.type === 'ready');
      sendStudentAudio(client, 1n);
      await client.waitForEvent((e) => e.type === 'audio_ack');
      await Bun.sleep(300);
      // Age every ref to just before expiry, as after a long resumed session.
      await sql`
        UPDATE app.temporary_evidence_refs r
           SET expires_at = now() + interval '1 minute'
          FROM app.practice_sessions s
         WHERE s.id = r.session_id AND s.slug = ${sessionSlug}
      `;
      await Bun.sleep(300);
      const refs = await sql`
        SELECT r.expires_at > now() + interval '10 minutes' AS fresh
          FROM app.temporary_evidence_refs r
          JOIN app.practice_sessions s ON s.id = r.session_id
         WHERE s.slug = ${sessionSlug}
      `;
      expect(refs.length).toBeGreaterThan(0);
      expect(refs.every((ref: { fresh: boolean }) => ref.fresh)).toBe(true);
      client.socket.close();
      await client.waitClose();
    } finally {
      await gateway.close();
    }
  });

  test('closes a provider session that connects after the browser left', async () => {
    const fixture = await createPublishedConversationFixture(sql, {
      synthetic: true,
      initiator: 'student',
    });
    const connecting = Promise.withResolvers<void>();
    const release = Promise.withResolvers<void>();
    let closedCount = 0;
    const liveAdapter: LiveAdapter = {
      async connect() {
        connecting.resolve();
        await release.promise;
        return {
          sendAudio: async () => {},
          triggerAiGreeting: async () => {},
          cancelCurrentResponse: async () => {},
          close: async () => {
            closedCount += 1;
          },
        };
      },
    };
    const gateway = await gatewayMod.createConversationGateway({
      db: authDb.getAuthDb(),
      ticketStore: ticketService.getTicketStore(),
      evidenceStore: new MemoryEvidenceStore(),
      liveAdapter,
    });
    try {
      const { sessionSlug, ticket } = await createSessionAndTicket(
        student1Cookie,
        fixture.unitSlug,
        fixture.scenarioSlug,
      );
      const client = new TestWsClient(
        openWs(gateway.port, sessionSlug, { cookie: student1Cookie }),
      );
      await client.waitOpen();
      client.sendHello(ticket.ticket);
      await connecting.promise;
      client.socket.close();
      await client.waitClose();
      await Bun.sleep(200);
      release.resolve();
      await Bun.sleep(200);
      expect(closedCount).toBe(1);
      const [row] = await sql`
        SELECT interaction_status FROM app.practice_sessions
         WHERE slug = ${sessionSlug}
      `;
      expect(row.interaction_status).toBe('interrupted');
    } finally {
      await gateway.close();
    }
  });
});
