import {
  domainFailureResponse,
  jsonResponse,
  parseSessionSlugParam,
  requireStudentIdentity,
  verifyTrustedOrigin,
} from '@/features/conversation/http';
import { cancelOwnSession } from '@/features/conversation/session-lifecycle';
import { getTicketStore } from '@/features/conversation/ticket-service';
import { getAuthDb } from '@/infrastructure/auth/database';

export const dynamic = 'force-dynamic';

/** Cancel own nonterminal interaction (`cancelSession`). */
export async function POST(
  request: Request,
  context: { params: Promise<{ sessionSlug: string }> },
): Promise<Response> {
  const originCheck = verifyTrustedOrigin(request);
  if (!originCheck.ok) return originCheck.response;

  const authResult = await requireStudentIdentity(request);
  if (!authResult.ok) return authResult.response;

  const { sessionSlug } = await context.params;
  const slugCheck = parseSessionSlugParam(sessionSlug);
  if (!slugCheck.ok) return slugCheck.response(request);

  const outcome = await cancelOwnSession(getAuthDb(), {
    studentId: authResult.identity.profileId,
    sessionSlug: slugCheck.sessionSlug,
    ifMatchHeader: request.headers.get('if-match'),
    ticketStore: getTicketStore(),
  });

  if (!outcome.ok) {
    return domainFailureResponse(request, outcome.failure);
  }

  return jsonResponse(request, 200, outcome.status, { etag: outcome.etag });
}
