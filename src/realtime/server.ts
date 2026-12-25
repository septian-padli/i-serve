import type { AddressInfo } from 'node:net';
import { WebSocketServer, type WebSocket } from 'ws';
import type { TicketStore } from '../features/conversation/ticket-service';
import type { LiveAdapter } from '../infrastructure/ai/live/types';
import type { DatabaseClient } from '../infrastructure/database/client';
import type { TemporaryEvidenceStore } from '../infrastructure/evidence/types';
import { SESSION_EVIDENCE_TTL_MS } from '../infrastructure/evidence/evidence-refs';
import { getLogger } from '../infrastructure/observability/logger';
import { ConversationSessionRuntime } from './session-runtime';
import {
  CONVERSATION_WS_SUBPROTOCOL,
  authorizeConversationUpgrade,
  type VerifiedUpgradeContext,
} from './upgrade-auth';

type AppDb = DatabaseClient['db'];

const DEFAULT_MAX_FRAME_BYTES = 64 * 1024;
const DEFAULT_HELLO_TIMEOUT_MS = 5_000;
const DEFAULT_AUTH_RECHECK_INTERVAL_MS = 30_000;

export interface ConversationGatewayOptions {
  db: AppDb;
  ticketStore: TicketStore;
  evidenceStore: TemporaryEvidenceStore;
  liveAdapter: LiveAdapter;
  host?: string;
  port?: number;
  allowedOrigins?: string[];
  maxFrameBytes?: number;
  helloTimeoutMs?: number;
  authRecheckIntervalMs?: number;
  evidenceTtlMs?: number;
  enableTranscriptDelta?: boolean;
  objectiveCompletionDeadlineMs?: number;
  playbackCompletionTimeoutMs?: number;
  onAssessmentDispatch?: (sessionId: string) => Promise<void>;
}

export interface ConversationGateway {
  port: number;
  close(): Promise<void>;
  activeConnectionCount(): number;
}

export async function createConversationGateway(
  options: ConversationGatewayOptions,
): Promise<ConversationGateway> {
  const logger = getLogger().child({ component: 'realtime-gateway' });
  const maxFrameBytes = options.maxFrameBytes ?? DEFAULT_MAX_FRAME_BYTES;
  const helloTimeoutMs = options.helloTimeoutMs ?? DEFAULT_HELLO_TIMEOUT_MS;
  const authRecheckIntervalMs =
    options.authRecheckIntervalMs ?? DEFAULT_AUTH_RECHECK_INTERVAL_MS;
  const evidenceTtlMs = options.evidenceTtlMs ?? SESSION_EVIDENCE_TTL_MS;
  const enableTranscriptDelta = options.enableTranscriptDelta ?? false;
  const allowedOrigins = new Set(options.allowedOrigins ?? []);

  const upgradeContextMap = new WeakMap<object, VerifiedUpgradeContext>();
  const sockets = new Set<WebSocket>();
  const runtimes = new Set<ConversationSessionRuntime>();
  const activeBySessionId = new Map<string, ConversationSessionRuntime>();
  let nextEpoch = 0n;

  const server = new WebSocketServer({
    host: options.host ?? '127.0.0.1',
    port: options.port ?? 0,
    // Set receiver limit above maxFrameBytes so message handler enforces
    // deterministic 1009 closes across both Bun 1.3.14 and Bun 1.4.5, while
    // socket error listeners handle any larger receiver-rejected payloads.
    maxPayload: maxFrameBytes * 4,
    handleProtocols: (protocols) => {
      if (protocols.has(CONVERSATION_WS_SUBPROTOCOL)) {
        return CONVERSATION_WS_SUBPROTOCOL;
      }
      return false;
    },
    verifyClient: ({ req }, done) => {
      void authorizeConversationUpgrade(options.db, req, { allowedOrigins })
        .then((result) => {
          if (!result.ok) {
            done(false, result.status, result.message);
            return;
          }
          upgradeContextMap.set(req, result.context);
          done(true);
        })
        .catch(() => {
          done(false, 503, 'Authorization check unavailable');
        });
    },
  });

  server.on('connection', (socket, req) => {
    const context = upgradeContextMap.get(req);
    if (!context) {
      socket.close(1008, 'Unauthorized upgrade context');
      return;
    }

    sockets.add(socket);
    socket.on('close', () => sockets.delete(socket));

    nextEpoch += 1n;
    const runtime = new ConversationSessionRuntime(socket, context, {
      db: options.db,
      ticketStore: options.ticketStore,
      evidenceStore: options.evidenceStore,
      liveAdapter: options.liveAdapter,
      connectionEpoch: nextEpoch,
      maxFrameBytes,
      helloTimeoutMs,
      authRecheckIntervalMs,
      evidenceTtlMs,
      enableTranscriptDelta,
      objectiveCompletionDeadlineMs: options.objectiveCompletionDeadlineMs,
      playbackCompletionTimeoutMs: options.playbackCompletionTimeoutMs,
      beforeActivate: async () => {
        const previous = activeBySessionId.get(context.sessionId);
        if (previous) await previous.supersede();
      },
      onAssessmentDispatch: options.onAssessmentDispatch,
      onSessionReady: (sessionId, activeRuntime) => {
        const previous = activeBySessionId.get(sessionId);
        if (previous && previous !== activeRuntime) {
          void previous.supersede();
        }
        activeBySessionId.set(sessionId, activeRuntime);
      },
      onSessionClosed: (sessionId, closedRuntime) => {
        if (activeBySessionId.get(sessionId) === closedRuntime) {
          activeBySessionId.delete(sessionId);
        }
      },
    });

    runtimes.add(runtime);
    runtime.start();
    socket.once('close', () => {
      void runtime.waitForCleanup().finally(() => {
        runtimes.delete(runtime);
      });
    });
  });

  await new Promise<void>((resolve, reject) => {
    server.once('listening', resolve);
    server.once('error', reject);
  });

  const boundPort = (server.address() as AddressInfo).port;
  logger.info({ port: boundPort }, 'Conversation WebSocket gateway listening');

  return {
    port: boundPort,
    activeConnectionCount: () => sockets.size,
    close: async () => {
      const activeRuntimes = [...runtimes];
      for (const socket of sockets) {
        try {
          socket.terminate();
        } catch {
          // Ignore already-closed sockets.
        }
      }
      await Promise.allSettled(
        activeRuntimes.map((runtime) => runtime.shutdown()),
      );
      sockets.clear();
      runtimes.clear();
      activeBySessionId.clear();
      // Bun releases the ws listener synchronously without invoking callbacks.
      server.close();
    },
  };
}
