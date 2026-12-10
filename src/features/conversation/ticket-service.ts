import { createHash, randomBytes } from 'node:crypto';
import { and, eq } from 'drizzle-orm';
import {
  connectionTicketSchema,
  type ConnectionTicket,
} from '../../contracts/dto';
import type { DatabaseClient } from '../../infrastructure/database/client';
import {
  practiceSessions,
  temporaryEvidenceRefs,
} from '../../infrastructure/database/schema';
import type { DomainFailure } from './policy-gate';

type AppDb = DatabaseClient['db'];

const DEFAULT_TICKET_TTL_MS = 60_000;

export interface IssuedTicketRecord {
  tokenHash: string;
  sessionId: string;
  sessionSlug: string;
  studentId: string;
  authSessionId: string;
  origin: string;
  expiresAt: Date;
  consumedAt: Date | null;
  revokedAt: Date | null;
}

/**
 * Port for single-use WebSocket connection tickets.
 *
 * NOTE: `InMemoryTicketStore` is suitable only for single-process development
 * and automated tests. Cross-process deployment between Next.js and the
 * dedicated `ws` gateway requires a team ADR + reviewed database persistence
 * before Phase 4 staging (`realtime/conversation.yaml`).
 */
export interface TicketStore {
  issue(
    record: Omit<IssuedTicketRecord, 'consumedAt' | 'revokedAt'>,
  ): Promise<void>;
  consume(input: {
    token: string;
    sessionSlug: string;
    authSessionId: string;
    origin: string;
    now?: Date;
  }): Promise<IssuedTicketRecord | null>;
  revokeBySession(sessionId: string): Promise<void>;
  revokeByStudent(studentId: string): Promise<void>;
}

export function hashConnectionTicket(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export class InMemoryTicketStore implements TicketStore {
  private readonly records = new Map<string, IssuedTicketRecord>();

  async issue(
    record: Omit<IssuedTicketRecord, 'consumedAt' | 'revokedAt'>,
  ): Promise<void> {
    this.pruneExpired(new Date());
    this.records.set(record.tokenHash, {
      ...record,
      consumedAt: null,
      revokedAt: null,
    });
  }

  async consume(input: {
    token: string;
    sessionSlug: string;
    authSessionId: string;
    origin: string;
    now?: Date;
  }): Promise<IssuedTicketRecord | null> {
    const now = input.now ?? new Date();
    const tokenHash = hashConnectionTicket(input.token);
    const existing = this.records.get(tokenHash);
    if (!existing) return null;
    if (existing.consumedAt !== null || existing.revokedAt !== null) {
      return null;
    }
    if (existing.expiresAt.getTime() <= now.getTime()) {
      this.records.delete(tokenHash);
      return null;
    }
    if (
      existing.sessionSlug !== input.sessionSlug ||
      existing.authSessionId !== input.authSessionId ||
      existing.origin !== input.origin
    ) {
      return null;
    }

    existing.consumedAt = now;
    return { ...existing };
  }

  async revokeBySession(sessionId: string): Promise<void> {
    const now = new Date();
    for (const record of this.records.values()) {
      if (record.sessionId === sessionId && record.revokedAt === null) {
        record.revokedAt = now;
      }
    }
  }

  async revokeByStudent(studentId: string): Promise<void> {
    const now = new Date();
    for (const record of this.records.values()) {
      if (record.studentId === studentId && record.revokedAt === null) {
        record.revokedAt = now;
      }
    }
  }

  private pruneExpired(now: Date): void {
    for (const [hash, record] of this.records.entries()) {
      if (record.expiresAt.getTime() <= now.getTime()) {
        this.records.delete(hash);
      }
    }
  }
}

const globalForTicketStore = globalThis as typeof globalThis & {
  __iserveTicketStore?: TicketStore;
};

export function getTicketStore(): TicketStore {
  globalForTicketStore.__iserveTicketStore ??= new InMemoryTicketStore();
  return globalForTicketStore.__iserveTicketStore;
}

export type IssueTicketResult =
  | { ok: true; ticket: ConnectionTicket }
  | { ok: false; failure: DomainFailure };

function buildWebsocketUrl(baseUrl: string, sessionSlug: string): string {
  const url = new URL(`/ws/v1/conversation/${sessionSlug}`, baseUrl);
  url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
  return url.toString();
}

export async function issueConversationTicket(
  db: AppDb,
  store: TicketStore,
  params: {
    studentId: string;
    authSessionId: string;
    sessionSlug: string;
    origin: string;
    requestUrl: string;
    ttlMs?: number;
  },
): Promise<IssueTicketResult> {
  const [session] = await db
    .select({
      id: practiceSessions.id,
      slug: practiceSessions.slug,
      studentId: practiceSessions.studentId,
      activityType: practiceSessions.activityType,
      interactionStatus: practiceSessions.interactionStatus,
    })
    .from(practiceSessions)
    .where(
      and(
        eq(practiceSessions.slug, params.sessionSlug),
        eq(practiceSessions.studentId, params.studentId),
      ),
    )
    .limit(1);

  if (!session) {
    return {
      ok: false,
      failure: {
        status: 404,
        code: 'RESOURCE_NOT_FOUND',
        detail: 'Practice session was not found',
      },
    };
  }

  if (session.activityType !== 'conversation') {
    return {
      ok: false,
      failure: {
        status: 409,
        code: 'INVALID_TRANSITION',
        detail: 'Connection tickets are valid only for conversation sessions',
      },
    };
  }

  if (
    !['created', 'active', 'interrupted'].includes(session.interactionStatus)
  ) {
    return {
      ok: false,
      failure: {
        status: 409,
        code: 'INVALID_TRANSITION',
        detail: 'Cannot issue a realtime ticket for a terminal session',
      },
    };
  }

  const now = new Date();
  if (session.interactionStatus === 'interrupted') {
    const evidenceRows = await db
      .select({
        state: temporaryEvidenceRefs.state,
        expiresAt: temporaryEvidenceRefs.expiresAt,
      })
      .from(temporaryEvidenceRefs)
      .where(eq(temporaryEvidenceRefs.sessionId, session.id));

    const hasExpiredOrDeleting = evidenceRows.some(
      (row) =>
        row.state === 'deleting' || row.expiresAt.getTime() <= now.getTime(),
    );
    if (hasExpiredOrDeleting) {
      return {
        ok: false,
        failure: {
          status: 409,
          code: 'EVIDENCE_EXPIRED',
          detail: 'Session evidence expired and cannot be resumed',
        },
      };
    }
  }

  const rawTicket = randomBytes(32).toString('base64url');
  const expiresAt = new Date(
    now.getTime() + (params.ttlMs ?? DEFAULT_TICKET_TTL_MS),
  );

  await store.issue({
    tokenHash: hashConnectionTicket(rawTicket),
    sessionId: session.id,
    sessionSlug: session.slug,
    studentId: params.studentId,
    authSessionId: params.authSessionId,
    origin: params.origin,
    expiresAt,
  });

  const ticket = connectionTicketSchema.parse({
    url: buildWebsocketUrl(params.requestUrl, session.slug),
    ticket: rawTicket,
    expiresAt: expiresAt.toISOString(),
    protocolVersion: '1.0',
  });

  return { ok: true, ticket };
}
