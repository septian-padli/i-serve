import type { IncomingMessage } from 'node:http';
import { and, eq } from 'drizzle-orm';
import { sessionSlugSchema } from '../contracts/dto';
import { requireRole } from '../infrastructure/auth/guard';
import { getServerEnvironment } from '../infrastructure/config/env';
import type { DatabaseClient } from '../infrastructure/database/client';
import { practiceSessions } from '../infrastructure/database/schema';

type AppDb = DatabaseClient['db'];

export const CONVERSATION_WS_SUBPROTOCOL = 'iserve.conversation.v1';

export interface VerifiedUpgradeContext {
  sessionId: string;
  sessionSlug: string;
  studentId: string;
  authSessionId: string;
  origin: string;
  requestHeaders: Headers;
}

export type UpgradeAuthResult =
  | { ok: true; context: VerifiedUpgradeContext }
  | { ok: false; status: number; message: string };

export function incomingMessageToHeaders(req: IncomingMessage): Headers {
  const headers = new Headers();
  for (const [key, value] of Object.entries(req.headers)) {
    if (typeof value === 'string') {
      headers.set(key, value);
    } else if (Array.isArray(value)) {
      for (const item of value) {
        headers.append(key, item);
      }
    }
  }
  return headers;
}

export function extractSessionSlugFromWsUrl(
  rawUrl: string | undefined,
): string | null {
  if (!rawUrl) return null;
  const pathname = rawUrl.split('?', 1)[0];
  const prefix = '/ws/v1/conversation/';
  if (!pathname.startsWith(prefix)) return null;
  const candidate = pathname.slice(prefix.length);
  if (!candidate || candidate.includes('/')) return null;
  const parsed = sessionSlugSchema.safeParse(candidate);
  return parsed.success ? parsed.data : null;
}

function hasRequiredSubprotocol(req: IncomingMessage): boolean {
  const raw = req.headers['sec-websocket-protocol'];
  const headerValue = Array.isArray(raw) ? raw.join(',') : raw;
  if (!headerValue) return false;
  return headerValue
    .split(',')
    .map((item) => item.trim())
    .includes(CONVERSATION_WS_SUBPROTOCOL);
}

export async function authorizeConversationUpgrade(
  db: AppDb,
  req: IncomingMessage,
  options: { allowedOrigins?: ReadonlySet<string> } = {},
): Promise<UpgradeAuthResult> {
  const allowedOrigins = new Set<string>(options.allowedOrigins ?? []);
  try {
    allowedOrigins.add(new URL(getServerEnvironment().BETTER_AUTH_URL).origin);
  } catch {
    // Ignore when env is unavailable; explicit options.allowedOrigins governs.
  }

  const origin = req.headers.origin;
  if (!origin || !allowedOrigins.has(origin)) {
    return { ok: false, status: 403, message: 'Forbidden origin' };
  }

  if (!hasRequiredSubprotocol(req)) {
    return {
      ok: false,
      status: 400,
      message: 'Missing required iserve.conversation.v1 subprotocol',
    };
  }

  const sessionSlug = extractSessionSlugFromWsUrl(req.url);
  if (!sessionSlug) {
    return { ok: false, status: 404, message: 'Invalid conversation route' };
  }

  const requestHeaders = incomingMessageToHeaders(req);
  const identityResult = await requireRole(requestHeaders, ['student']);
  if (!identityResult.ok) {
    return {
      ok: false,
      status: identityResult.failure.status,
      message: identityResult.failure.detail,
    };
  }

  const [session] = await db
    .select({
      id: practiceSessions.id,
      activityType: practiceSessions.activityType,
      interactionStatus: practiceSessions.interactionStatus,
    })
    .from(practiceSessions)
    .where(
      and(
        eq(practiceSessions.slug, sessionSlug),
        eq(practiceSessions.studentId, identityResult.identity.profileId),
      ),
    )
    .limit(1);

  if (!session) {
    return { ok: false, status: 404, message: 'Session not found' };
  }

  if (session.activityType !== 'conversation') {
    return { ok: false, status: 409, message: 'Invalid session activity type' };
  }

  if (
    !['created', 'active', 'interrupted'].includes(session.interactionStatus)
  ) {
    return { ok: false, status: 409, message: 'Session is already terminal' };
  }

  return {
    ok: true,
    context: {
      sessionId: session.id,
      sessionSlug,
      studentId: identityResult.identity.profileId,
      authSessionId: identityResult.identity.sessionId,
      origin,
      requestHeaders,
    },
  };
}
