import {
  clearContinuationCookie,
  readContinuationSecret,
} from '@/features/invitations/continuation';
import { resolveInvitationContext } from '@/features/invitations/invitation-service';
import {
  domainFailureResponse,
  jsonResponse,
  noContentResponse,
} from '@/features/learning-content/http';
import { getAuthDb } from '@/infrastructure/auth/database';
import { problemResponse } from '@/infrastructure/auth/problem';
import { allowRequest } from '@/infrastructure/auth/request-limit';

export const dynamic = 'force-dynamic';

const CONTEXT_LIMIT = { max: 60, windowMs: 60_000 };

/** Resolve the non-consuming invitation context from the continuation cookie. */
export async function GET(request: Request): Promise<Response> {
  if (!allowRequest(request, 'invitation-context', CONTEXT_LIMIT)) {
    return problemResponse(
      request,
      429,
      'RATE_LIMITED',
      'Too many invitation lookups; retry shortly',
    );
  }
  const outcome = await resolveInvitationContext(
    getAuthDb(),
    readContinuationSecret(request),
  );
  if (!outcome.ok) {
    return domainFailureResponse(request, outcome.failure);
  }

  return jsonResponse(request, 200, outcome.data);
}

/** Clear the continuation cookie without touching the invitation. */
export async function DELETE(request: Request): Promise<Response> {
  return noContentResponse(request, {
    'set-cookie': clearContinuationCookie(),
  });
}
