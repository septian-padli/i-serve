import { parseSessionSlugParam } from '@/features/conversation/http';
import {
  domainFailureResponse,
  jsonResponse,
  requireLecturerIdentity,
} from '@/features/learning-content/http';
import { getLecturerResultDetail } from '@/features/results/lecturer-results';
import { getAuthDb } from '@/infrastructure/auth/database';

export const dynamic = 'force-dynamic';

/** Read authorized Student result (`getLecturerResult`). */
export async function GET(
  request: Request,
  context: { params: Promise<{ sessionSlug: string }> },
): Promise<Response> {
  const authResult = await requireLecturerIdentity(request);
  if (!authResult.ok) return authResult.response;

  const { sessionSlug } = await context.params;
  const slugCheck = parseSessionSlugParam(sessionSlug);
  if (!slugCheck.ok) return slugCheck.response(request);

  const outcome = await getLecturerResultDetail(getAuthDb(), {
    sessionSlug: slugCheck.sessionSlug,
  });
  if (!outcome.ok) {
    return domainFailureResponse(request, outcome.failure);
  }

  return jsonResponse(request, 200, outcome.detail);
}
