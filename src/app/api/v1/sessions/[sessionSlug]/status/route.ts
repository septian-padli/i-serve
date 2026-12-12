import {
  domainFailureResponse,
  jsonResponse,
  parseSessionSlugParam,
  requireStudentIdentity,
} from '@/features/conversation/http';
import { getOwnSessionStatus } from '@/features/conversation/session-read';
import { getAuthDb } from '@/infrastructure/auth/database';

export const dynamic = 'force-dynamic';

/** Poll interaction, assessment and feedback state (`getSessionStatus`). */
export async function GET(
  request: Request,
  context: { params: Promise<{ sessionSlug: string }> },
): Promise<Response> {
  const authResult = await requireStudentIdentity(request);
  if (!authResult.ok) return authResult.response;

  const { sessionSlug } = await context.params;
  const slugCheck = parseSessionSlugParam(sessionSlug);
  if (!slugCheck.ok) return slugCheck.response(request);

  const outcome = await getOwnSessionStatus(getAuthDb(), {
    studentId: authResult.identity.profileId,
    sessionSlug: slugCheck.sessionSlug,
  });

  if (!outcome.ok) {
    return domainFailureResponse(request, outcome.failure);
  }

  return jsonResponse(request, 200, outcome.status, { etag: outcome.etag });
}
