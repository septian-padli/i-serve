import { revokeInvitation } from '@/features/invitations/invitation-service';
import {
  domainFailureResponse,
  jsonResponse,
  parseUuidParam,
  requireLecturerIdentity,
  verifyTrustedOrigin,
} from '@/features/learning-content/http';
import { getAuthDb } from '@/infrastructure/auth/database';

export const dynamic = 'force-dynamic';

/** Revoke an unused invitation (`revokeInvitation`). */
export async function POST(
  request: Request,
  context: { params: Promise<{ invitationId: string }> },
): Promise<Response> {
  const originCheck = verifyTrustedOrigin(request);
  if (!originCheck.ok) return originCheck.response;

  const authResult = await requireLecturerIdentity(request);
  if (!authResult.ok) return authResult.response;

  const { invitationId } = await context.params;
  const parsed = parseUuidParam(invitationId, 'invitationId');
  if (!parsed.ok) {
    return domainFailureResponse(request, parsed.failure);
  }

  const outcome = await revokeInvitation(
    getAuthDb(),
    authResult.identity,
    parsed.id,
  );
  if (!outcome.ok) {
    return domainFailureResponse(request, outcome.failure);
  }

  return jsonResponse(request, 200, outcome.data);
}
