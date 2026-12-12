import {
  domainFailureResponse,
  jsonResponse,
  parseSessionSlugParam,
  requireStudentIdentity,
  verifyTrustedOrigin,
} from '@/features/conversation/http';
import {
  getTicketStore,
  issueConversationTicket,
} from '@/features/conversation/ticket-service';
import { getAuthDb } from '@/infrastructure/auth/database';

export const dynamic = 'force-dynamic';

/** Issue a short-lived single-use realtime connection ticket (`issueConversationTicket`). */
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

  const outcome = await issueConversationTicket(getAuthDb(), getTicketStore(), {
    studentId: authResult.identity.profileId,
    authSessionId: authResult.identity.sessionId,
    sessionSlug: slugCheck.sessionSlug,
    origin: originCheck.origin,
    requestUrl: request.url,
  });

  if (!outcome.ok) {
    return domainFailureResponse(request, outcome.failure);
  }

  return jsonResponse(request, 200, outcome.ticket);
}
