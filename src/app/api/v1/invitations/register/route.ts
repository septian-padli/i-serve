import {
  invitationRegistrationResultSchema,
  invitationRegistrationSchema,
} from '@/contracts/dto';
import {
  clearContinuationCookie,
  readContinuationSecret,
} from '@/features/invitations/continuation';
import { registerInvitedLecturer } from '@/features/invitations/invitation-service';
import {
  domainFailureResponse,
  jsonResponse,
  readJsonObjectBody,
  verifyTrustedOrigin,
  zodIssues,
} from '@/features/learning-content/http';
import { getAuth } from '@/infrastructure/auth';
import { getAuthDb } from '@/infrastructure/auth/database';
import { problemResponse } from '@/infrastructure/auth/problem';
import { allowRequest } from '@/infrastructure/auth/request-limit';

export const dynamic = 'force-dynamic';

const IDEMPOTENCY_KEY_MIN_LENGTH = 16;
const IDEMPOTENCY_KEY_MAX_LENGTH = 200;
const REGISTER_LIMIT = { max: 10, windowMs: 60_000 };

function appendCookies(response: Response, cookies: string[]): void {
  for (const cookie of cookies) {
    response.headers.append('set-cookie', cookie);
  }
}

/**
 * Direct Lecturer registration for a new invitee (`registerInvitedLecturer`).
 *
 * The account is committed before the session is requested, so a sign-in
 * failure still returns 200 with `sessionEstablished: false`; the Lecturer can
 * sign in normally with the same credentials and the invitation is not reused.
 */
export async function POST(request: Request): Promise<Response> {
  const originCheck = verifyTrustedOrigin(request);
  if (!originCheck.ok) return originCheck.response;
  if (!allowRequest(request, 'invitation-register', REGISTER_LIMIT)) {
    return problemResponse(
      request,
      429,
      'RATE_LIMITED',
      'Too many registration attempts; retry shortly',
    );
  }

  const idempotencyKey = request.headers.get('idempotency-key');
  if (
    idempotencyKey === null ||
    idempotencyKey.length < IDEMPOTENCY_KEY_MIN_LENGTH ||
    idempotencyKey.length > IDEMPOTENCY_KEY_MAX_LENGTH
  ) {
    return domainFailureResponse(request, {
      status: 400,
      code: 'VALIDATION_FAILED',
      detail: 'Idempotency-Key header must be between 16 and 200 characters',
    });
  }

  const bodyResult = await readJsonObjectBody(request);
  if (!bodyResult.ok) return bodyResult.response;

  const parsed = invitationRegistrationSchema.safeParse(bodyResult.body);
  if (!parsed.success) {
    return domainFailureResponse(request, {
      status: 422,
      code: 'VALIDATION_FAILED',
      detail: 'Invitation registration payload failed validation',
      issues: zodIssues(parsed.error),
    });
  }

  const outcome = await registerInvitedLecturer(
    getAuthDb(),
    readContinuationSecret(request),
    parsed.data,
    idempotencyKey,
  );
  if (!outcome.ok) {
    return domainFailureResponse(request, outcome.failure);
  }

  let sessionEstablished = false;
  let sessionCookies: string[] = [];
  try {
    const signIn = await getAuth().api.signInEmail({
      body: {
        email: outcome.data.profile.email,
        password: parsed.data.password,
      },
      asResponse: true,
    });
    sessionEstablished = signIn.ok;
    sessionCookies = signIn.headers.getSetCookie();
  } catch {
    // The account is already committed; a failed session is recoverable by a
    // normal sign-in with the same credentials.
    sessionEstablished = false;
  }

  const body = invitationRegistrationResultSchema.parse({
    profile: outcome.data.profile,
    sessionEstablished,
  });
  const response = jsonResponse(request, 200, body);
  appendCookies(response, sessionCookies);
  appendCookies(response, [clearContinuationCookie()]);
  return response;
}
