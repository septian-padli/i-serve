import { invitationCreateSchema } from '@/contracts/dto';
import {
  createInvitation,
  listInvitations,
} from '@/features/invitations/invitation-service';
import {
  domainFailureResponse,
  jsonResponse,
  readJsonObjectBody,
  requireLecturerIdentity,
  verifyTrustedOrigin,
  zodIssues,
} from '@/features/learning-content/http';
import { getAuthDb } from '@/infrastructure/auth/database';

export const dynamic = 'force-dynamic';

/** List Lecturer invitations (`listInvitations`). */
export async function GET(request: Request): Promise<Response> {
  const authResult = await requireLecturerIdentity(request);
  if (!authResult.ok) return authResult.response;

  const outcome = await listInvitations(
    getAuthDb(),
    new URL(request.url).searchParams,
  );
  if (!outcome.ok) {
    return domainFailureResponse(request, outcome.failure);
  }

  return jsonResponse(request, 200, outcome.data);
}

/** Issue a Lecturer invitation (`createInvitation`). */
export async function POST(request: Request): Promise<Response> {
  const originCheck = verifyTrustedOrigin(request);
  if (!originCheck.ok) return originCheck.response;

  const authResult = await requireLecturerIdentity(request);
  if (!authResult.ok) return authResult.response;

  const bodyResult = await readJsonObjectBody(request);
  if (!bodyResult.ok) return bodyResult.response;

  const parsed = invitationCreateSchema.safeParse(bodyResult.body);
  if (!parsed.success) {
    return domainFailureResponse(request, {
      status: 422,
      code: 'VALIDATION_FAILED',
      detail: 'Invitation create payload failed validation',
      issues: zodIssues(parsed.error),
    });
  }

  const outcome = await createInvitation(
    getAuthDb(),
    authResult.identity,
    parsed.data,
  );
  if (!outcome.ok) {
    return domainFailureResponse(request, outcome.failure);
  }

  return jsonResponse(request, 201, outcome.data);
}
