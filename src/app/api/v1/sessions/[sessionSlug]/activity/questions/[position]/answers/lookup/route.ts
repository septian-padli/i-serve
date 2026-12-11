import { lookupActivityAnswer } from '@/features/activity/activity-lifecycle';
import {
  domainFailureResponse,
  jsonResponse,
  parseSessionSlugParam,
  requireStudentIdentity,
} from '@/features/conversation/http';
import { getAuthDb } from '@/infrastructure/auth/database';

export const dynamic = 'force-dynamic';

function parsePositionParam(raw: string): number | null {
  if (!/^[1-5]$/.test(raw)) return null;
  return Number(raw);
}

/** Recover answer submission outcome by scoped Idempotency-Key (`lookupAnswer`). */
export async function GET(
  request: Request,
  context: { params: Promise<{ sessionSlug: string; position: string }> },
): Promise<Response> {
  const authResult = await requireStudentIdentity(request);
  if (!authResult.ok) return authResult.response;

  const { sessionSlug, position: rawPos } = await context.params;
  const slugCheck = parseSessionSlugParam(sessionSlug);
  if (!slugCheck.ok) return slugCheck.response(request);

  const position = parsePositionParam(rawPos);
  if (position === null) {
    return domainFailureResponse(request, {
      status: 400,
      code: 'VALIDATION_FAILED',
      detail: 'Question position must be an integer between 1 and 5',
    });
  }

  const outcome = await lookupActivityAnswer(getAuthDb(), {
    studentId: authResult.identity.profileId,
    sessionSlug: slugCheck.sessionSlug,
    position,
    idempotencyKey: request.headers.get('idempotency-key'),
  });

  if (!outcome.ok) {
    return domainFailureResponse(request, outcome.failure);
  }

  return jsonResponse(request, 200, outcome.submission);
}
