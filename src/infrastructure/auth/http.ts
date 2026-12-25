import { and, eq, sql } from 'drizzle-orm';
import { getSessionCookie } from 'better-auth/cookies';
import { accounts, users, verifications } from '../database/schema';
import { profileSchema } from '../../contracts/dto/profile';
import { getServerEnvironment } from '../config/env';
import {
  beginLoginAttempt,
  clearLoginFailures,
  consumeAuthCooldown,
} from './cooldown';
import { getAuthDb } from './database';
import { getCurrentIdentity } from './guard';
import { getAuth } from './index';
import { problemResponse, requestIdFrom } from './problem';
import { resolveEmailCapability } from '../email/index';

const ALLOWED_GET: Record<string, true> = {
  '/ok': true,
  '/get-session': true,
  '/verify-email': true,
  // Provider redirect target. State, PKCE and the callback integrity checks are
  // library-owned; this is the only OAuth path exposed.
  '/callback/google': true,
  // Native OAuth error landing. Intercepted below and forwarded to the
  // localized sign-in notice; the library page is never rendered.
  '/error': true,
};
const SIGN_UP_PATH = '/sign-up/email';
const SIGN_IN_PATH = '/sign-in/email';
const SEND_VERIFICATION_PATH = '/send-verification-email';
const ALLOWED_POST: Record<string, true> = {
  '/sign-up/email': true,
  '/sign-in/email': true,
  '/sign-out': true,
  '/change-password': true,
  '/request-password-reset': true,
  '/reset-password': true,
  '/send-verification-email': true,
};
const MAX_AUTH_BODY_BYTES = 64 * 1024;

async function discardBodies(
  reader: ReadableStreamDefaultReader<Uint8Array> | null,
  request: Request,
): Promise<void> {
  // Cancel both tee branches; awaiting one branch alone can stall until the
  // other branch is cancelled. Cancellation stops the source so unread bytes
  // and the clone's tee buffer are released.
  await Promise.allSettled([reader?.cancel(), request.body?.cancel()]);
}

function tooLarge(request: Request): Response {
  return problemResponse(
    request,
    413,
    'PAYLOAD_TOO_LARGE',
    'Request body exceeds the 64 KiB transport limit',
  );
}

function unreadable(request: Request): Response {
  return problemResponse(
    request,
    400,
    'VALIDATION_FAILED',
    'Request body could not be read',
  );
}

/**
 * Transport-level cap for allowed auth POST paths.
 *
 * Content-Length is advisory only: a truthful small value, a misleading small
 * value and an absent value all pass through the same bounded clone read, so
 * only the bytes actually received can admit a request. Bytes are counted and
 * never accumulated; on overflow or read failure both tee branches are
 * cancelled, which stops the source and releases the clone buffer.
 */
async function enforceAuthBodyLimit(
  request: Request,
): Promise<Response | null> {
  const declared = request.headers.get('content-length');
  if (declared !== null) {
    if (!/^\d+$/.test(declared)) {
      await discardBodies(null, request);
      return problemResponse(
        request,
        400,
        'VALIDATION_FAILED',
        'Content-Length must be a non-negative integer',
      );
    }
    if (Number(declared) > MAX_AUTH_BODY_BYTES) {
      await discardBodies(null, request);
      return tooLarge(request);
    }
  }

  const reader = request.clone().body?.getReader();
  if (!reader) return null;

  let total = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return null;
      total += value.byteLength;
      if (total > MAX_AUTH_BODY_BYTES) {
        await discardBodies(reader, request);
        return tooLarge(request);
      }
    }
  } catch {
    await discardBodies(reader, request);
    return unreadable(request);
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

async function readSignUpBody(
  request: Request,
): Promise<Record<string, unknown> | null> {
  const mediaType = request.headers
    .get('content-type')
    ?.split(';', 1)[0]
    .trim()
    .toLowerCase();

  try {
    if (mediaType === 'application/json') {
      const body = await request.clone().json();
      return isRecord(body) ? body : null;
    }
    if (mediaType === 'application/x-www-form-urlencoded') {
      const body = await request.clone().text();
      return Object.fromEntries(new URLSearchParams(body));
    }
  } catch {
    return null;
  }
  return null;
}

function authValidationError(
  request: Request,
  code: 'INVALID_NAME' | 'INVALID_IMAGE',
  message: string,
): Response {
  return Response.json(
    { message, code },
    {
      status: 400,
      headers: {
        'cache-control': 'no-store',
        'x-request-id': requestIdFrom(request),
      },
    },
  );
}

function genericRecoveryResponse(request: Request): Response {
  return Response.json(
    {
      status: true,
      message:
        'If this email exists in our system, check your email for the reset link',
    },
    {
      status: 200,
      headers: {
        'cache-control': 'no-store',
        'x-request-id': requestIdFrom(request),
      },
    },
  );
}

/**
 * One generic answer for every verification-mail request while delivery is
 * impossible. It is returned before any library call, so no user row is
 * created and no cooldown is consumed, and it never varies by address.
 */
function emailUnavailableResponse(request: Request): Response {
  return problemResponse(
    request,
    503,
    'TECHNICAL_FAILURE',
    'Email delivery is temporarily unavailable.',
  );
}

/**
 * A signed-in resend request owns its address, so it keeps the library's
 * specific errors (`Email is already verified`, `EMAIL_MISMATCH`) instead of
 * the anonymous generic gate. This only looks for the presence of the session
 * cookie; the library still validates it.
 */
function hasAuthSessionCookie(request: Request): boolean {
  return Boolean(
    getSessionCookie(request, {
      cookiePrefix: getServerEnvironment().BETTER_AUTH_COOKIE_PREFIX,
    }),
  );
}

/**
 * Google-only accounts must establish their first password through the
 * authenticated Set Password action, never through public recovery. Recovery
 * issuance is suppressed with the same generic body as a cooldown so the
 * response reveals nothing about the account's sign-in methods. A lookup
 * failure falls through to the library, which still answers generically.
 */
async function emailOwnedByPasswordlessAccount(
  email: string,
): Promise<boolean> {
  try {
    const rows = await getAuthDb()
      .select({ password: accounts.password })
      .from(users)
      .leftJoin(
        accounts,
        and(
          eq(accounts.userId, users.id),
          eq(accounts.providerId, 'credential'),
        ),
      )
      .where(sql`lower(${users.email}) = ${email}`);
    if (rows.length === 0) return false;
    return rows.every((row) => row.password === null);
  } catch {
    return false;
  }
}

/**
 * Consumption-side companion to the issuance gate: a reset token addressed to
 * an account without a credential password cannot create one, even if such a
 * token already exists. The error shape matches an invalid token.
 */
async function resetTokenTargetsPasswordlessAccount(
  token: string,
): Promise<boolean> {
  try {
    const [verification] = await getAuthDb()
      .select({ value: verifications.value })
      .from(verifications)
      .where(eq(verifications.identifier, `reset-password:${token}`))
      .limit(1);
    if (!verification) return false;
    const rows = await getAuthDb()
      .select({ password: accounts.password })
      .from(accounts)
      .where(
        and(
          eq(accounts.userId, verification.value),
          eq(accounts.providerId, 'credential'),
        ),
      )
      .limit(1);
    return rows.length === 0 || rows.every((row) => row.password === null);
  } catch {
    return false;
  }
}

/**
 * The native sign-up schema accepts any string for `name` and `image`, while
 * the canonical Profile requires a non-empty name and a valid URI image.
 * Reject incompatible values before Better Auth creates the user, preserving
 * the native client error shape.
 */
function validateSignUpBody(
  request: Request,
  body: Record<string, unknown>,
): Response | null {
  const name = body.name;
  if (
    typeof name !== 'string' ||
    !profileSchema.shape.name.safeParse(name.trim()).success
  ) {
    return authValidationError(
      request,
      'INVALID_NAME',
      'Name is required and must not be blank',
    );
  }

  if ('image' in body && body.image !== undefined) {
    const image = body.image;
    if (
      typeof image !== 'string' ||
      !profileSchema.shape.image.safeParse(image).success
    ) {
      return authValidationError(
        request,
        'INVALID_IMAGE',
        'Image must be a valid URI',
      );
    }
  }

  return null;
}

/**
 * Limits wrong passwords per email address. Known and unknown addresses are
 * treated alike, so a refusal never reveals whether an account exists. Only a
 * 401 keeps its slot: unverified accounts, invalid input and server failures
 * give it back.
 */
async function handleSignIn(request: Request): Promise<Response> {
  const email = (await readSignUpBody(request))?.email;
  if (typeof email !== 'string') {
    return problemResponse(
      request,
      400,
      'VALIDATION_FAILED',
      'Email and password are required',
    );
  }

  const attempt = beginLoginAttempt(email);
  if (!attempt.allowed) {
    return problemResponse(
      request,
      429,
      'RATE_LIMITED',
      'Too many failed sign-in attempts for this email address',
      { headers: { 'retry-after': String(attempt.retryAfterSeconds) } },
    );
  }

  let wrongPassword = false;
  try {
    const response = await getAuth().handler(request);
    wrongPassword = response.status === 401;
    if (response.ok) clearLoginFailures(email);
    return response;
  } finally {
    if (!wrongPassword) attempt.release();
  }
}

function authPath(request: Request): string {
  const pathname = new URL(request.url).pathname;
  const path = pathname.startsWith('/api/auth')
    ? pathname.slice('/api/auth'.length)
    : pathname;
  return path === '' ? '/' : path.replace(/\/+$/, '');
}

/**
 * The library's default OAuth error landing (unparseable or expired state)
 * carries no trustworthy return URL, so it is mapped to the same localized
 * sign-in notice used by our own error callback. The code is forwarded only
 * when it matches a bounded machine-readable shape.
 */
function oauthErrorRedirect(request: Request): Response {
  const target = new URL('/login', getServerEnvironment().BETTER_AUTH_URL);
  target.searchParams.set('oauth', 'error');
  const code = new URL(request.url).searchParams.get('error') ?? '';
  if (/^[a-z0-9_]{1,64}$/.test(code)) target.searchParams.set('error', code);
  return Response.redirect(target, 302);
}

/**
 * Explicit allowlist for the Better Auth native handler.
 *
 * Registration, sign-in, sign-out, password change, native password recovery
 * and email verification are exposed; identity mutation, linking, deletion,
 * session administration and OAuth routes are not. Unknown paths are rejected
 * before the library dispatcher runs. Allowed paths keep library CSRF/origin
 * checks except the cooldown-suppressed recovery and resend requests, which
 * answer with the native generic body without invoking the dispatcher.
 */
export async function handleAuthRequest(request: Request): Promise<Response> {
  const method = request.method.toUpperCase();
  const path = authPath(request);
  const allowed =
    (method === 'GET' && ALLOWED_GET[path] === true) ||
    (method === 'POST' && ALLOWED_POST[path] === true);

  if (!allowed) {
    return problemResponse(
      request,
      403,
      'PERMISSION_DENIED',
      'Authentication endpoint is not enabled',
    );
  }

  if (method === 'GET' && path === '/error') {
    return oauthErrorRedirect(request);
  }

  if (method === 'POST') {
    const limited = await enforceAuthBodyLimit(request);
    if (limited) return limited;
  }

  // Sign-up cannot deliver its verification mail without complete SMTP values.
  // Answer one generic 503 before the library is invoked, so no user row is
  // created and new and existing addresses look identical. Resend keeps its
  // cooldown-suppression order below.
  if (
    method === 'POST' &&
    path === SIGN_UP_PATH &&
    resolveEmailCapability().state !== 'healthy'
  ) {
    return emailUnavailableResponse(request);
  }

  // Bound repeated reset delivery per normalized address. The response is
  // identical to the native one, so account existence stays unobservable and
  // Better Auth is not invoked for a suppressed request. Only an address the
  // native schema can accept arms the key: padded or malformed values fall
  // through so an invalid request cannot suppress a legitimate one.
  if (method === 'POST' && path === '/request-password-reset') {
    const body = await readSignUpBody(request);
    const email = body?.email;
    if (typeof email === 'string') {
      const trimmed = email.trim();
      const normalized = trimmed.toLowerCase();
      const eligible =
        email === trimmed &&
        normalized.length <= 254 &&
        /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(normalized);
      if (eligible) {
        if (!consumeAuthCooldown(`request-password-reset:${normalized}`)) {
          return genericRecoveryResponse(request);
        }
        if (await emailOwnedByPasswordlessAccount(normalized)) {
          return genericRecoveryResponse(request);
        }
      }
    }
  }

  if (method === 'POST' && path === '/reset-password') {
    const token = (await readSignUpBody(request))?.token;
    if (
      typeof token === 'string' &&
      token.length > 0 &&
      (await resetTokenTargetsPasswordlessAccount(token))
    ) {
      return Response.json(
        { message: 'Invalid token', code: 'INVALID_TOKEN' },
        {
          status: 400,
          headers: {
            'cache-control': 'no-store',
            'x-request-id': requestIdFrom(request),
          },
        },
      );
    }
  }

  if (method === 'POST' && path === SIGN_UP_PATH) {
    const body = await readSignUpBody(request);
    if (body) {
      const invalid = validateSignUpBody(request, body);
      if (invalid) return invalid;
    }
  }

  if (method === 'POST' && path === '/change-password') {
    const identity = await getCurrentIdentity(request.headers);
    if (!identity.ok) {
      return problemResponse(
        request,
        identity.failure.status,
        identity.failure.code,
        identity.failure.detail,
      );
    }
  }

  if (method === 'POST' && path === SEND_VERIFICATION_PATH) {
    const email = (await readSignUpBody(request))?.email;
    if (typeof email === 'string') {
      const normalized = email.trim().toLowerCase();
      if (
        normalized.length > 0 &&
        !consumeAuthCooldown(`send-verification-email:${normalized}`, 60_000)
      ) {
        // A suppressed resend still answers generically so the response never
        // reveals whether the address exists or is already verified.
        return Response.json(
          { status: true },
          {
            status: 200,
            headers: {
              'cache-control': 'no-store',
              'x-request-id': requestIdFrom(request),
            },
          },
        );
      }
    }
    // Anonymous callers get one generic answer while no mail can be sent.
    // Signed-in callers keep the library's specific errors below.
    if (
      !hasAuthSessionCookie(request) &&
      resolveEmailCapability().state !== 'healthy'
    ) {
      return emailUnavailableResponse(request);
    }
  }

  if (method === 'POST' && path === SIGN_IN_PATH) {
    return handleSignIn(request);
  }

  // Sign-up swallows a failed verification send after commit (Better Auth
  // reports 2xx), and resend surfaces a plain 500. Only the resend path can be
  // honest here: normalise its transport failure to the same generic 503. A
  // committed sign-up stays 200 with an unverified account, which remains
  // recoverable through resend once delivery works.
  const response = await getAuth().handler(request);
  if (
    method === 'POST' &&
    path === SEND_VERIFICATION_PATH &&
    response.status >= 500
  ) {
    return emailUnavailableResponse(request);
  }
  return response;
}
