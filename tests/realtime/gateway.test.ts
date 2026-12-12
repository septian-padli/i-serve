import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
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
type TicketRoute =
  typeof import('../../src/app/api/v1/sessions/[sessionSlug]/conversation/ticket/route');
type TicketService =
  typeof import('../../src/features/conversation/ticket-service');
type GatewayModule = typeof import('../../src/realtime/server');

let sql: SQL;
let auth: AuthModule;
let authDb: AuthDbModule;
let sessionsRoute: SessionsRoute;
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
      expect(convRow.objective_outcomes).toEqual({ greet: 'met' });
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
});
