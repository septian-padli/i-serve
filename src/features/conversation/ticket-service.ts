import { createHash, randomBytes } from 'node:crypto';
import {
  and,
  eq,
  gt,
  isNull,
  lte,
  practiceSessions,
  realtimeConnectionTickets,
  temporaryEvidenceRefs,
  type DatabaseClient,
} from '../../infrastructure/database/client';
import {
  connectionTicketSchema,
  type ConnectionTicket,
} from '../../contracts/dto';
import { getAuthDb } from '../../infrastructure/auth/database';
import { isResumeWindowClosed } from '../../infrastructure/evidence/evidence-refs';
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

/**
 * PostgreSQL-backed single-use WebSocket connection ticket store (ADR-039).
 * Enables atomic cross-process ticket issuance (`app`) and consumption (`realtime`).
 */
export class PostgresTicketStore implements TicketStore {
  constructor(private readonly db: AppDb) {}

  async issue(
    record: Omit<IssuedTicketRecord, 'consumedAt' | 'revokedAt'>,
  ): Promise<void> {
    const now = new Date();
    await this.db
      .delete(realtimeConnectionTickets)
      .where(lte(realtimeConnectionTickets.expiresAt, now));

    await this.db.insert(realtimeConnectionTickets).values({
      tokenHash: record.tokenHash,
      sessionId: record.sessionId,
      sessionSlug: record.sessionSlug,
      studentId: record.studentId,
      authSessionId: record.authSessionId,
      origin: record.origin,
      expiresAt: record.expiresAt,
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

    const [consumed] = await this.db
      .update(realtimeConnectionTickets)
      .set({ consumedAt: now })
      .where(
        and(
          eq(realtimeConnectionTickets.tokenHash, tokenHash),
          eq(realtimeConnectionTickets.sessionSlug, input.sessionSlug),
          eq(realtimeConnectionTickets.authSessionId, input.authSessionId),
          eq(realtimeConnectionTickets.origin, input.origin),
          isNull(realtimeConnectionTickets.consumedAt),
          isNull(realtimeConnectionTickets.revokedAt),
          gt(realtimeConnectionTickets.expiresAt, now),
        ),
      )
      .returning({
        tokenHash: realtimeConnectionTickets.tokenHash,
        sessionId: realtimeConnectionTickets.sessionId,
        sessionSlug: realtimeConnectionTickets.sessionSlug,
        studentId: realtimeConnectionTickets.studentId,
        authSessionId: realtimeConnectionTickets.authSessionId,
        origin: realtimeConnectionTickets.origin,
        expiresAt: realtimeConnectionTickets.expiresAt,
        consumedAt: realtimeConnectionTickets.consumedAt,
        revokedAt: realtimeConnectionTickets.revokedAt,
      });

    return consumed ?? null;
  }

  async revokeBySession(sessionId: string): Promise<void> {
    const now = new Date();
    await this.db
      .update(realtimeConnectionTickets)
      .set({ revokedAt: now })
      .where(
        and(
          eq(realtimeConnectionTickets.sessionId, sessionId),
          isNull(realtimeConnectionTickets.revokedAt),
        ),
      );
  }

  async revokeByStudent(studentId: string): Promise<void> {
    const now = new Date();
    await this.db
      .update(realtimeConnectionTickets)
      .set({ revokedAt: now })
      .where(
        and(
          eq(realtimeConnectionTickets.studentId, studentId),
          isNull(realtimeConnectionTickets.revokedAt),
        ),
      );
  }
}

export function getTicketStore(db?: AppDb): TicketStore {
  return new PostgresTicketStore(db ?? getAuthDb());
}

export type IssueTicketResult =
  | { ok: true; ticket: ConnectionTicket }
  | { ok: false; failure: DomainFailure };

function buildWebsocketUrl(requestUrl: string, sessionSlug: string): string {
  const overrideBase = process.env.REALTIME_PUBLIC_URL?.trim();
  const baseUrl =
    overrideBase && overrideBase.length > 0 ? overrideBase : requestUrl;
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
      lastActivityAt: practiceSessions.lastActivityAt,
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

    if (isResumeWindowClosed(session.lastActivityAt, evidenceRows)) {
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
