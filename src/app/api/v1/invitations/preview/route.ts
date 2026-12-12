import { invitationTokenSchema } from '@/contracts/dto';
import { previewInvitation } from '@/features/invitations/invitation-service';
import {
  domainFailureResponse,
  jsonResponse,
  readJsonObjectBody,
  zodIssues,
} from '@/features/learning-content/http';
import { getAuthDb } from '@/infrastructure/auth/database';

export const dynamic = 'force-dynamic';

/** Public-safe invitation check without consumption (`previewInvitation`). */
export async function POST(request: Request): Promise<Response> {
  const bodyResult = await readJsonObjectBody(request);
  if (!bodyResult.ok) return bodyResult.response;

  const parsed = invitationTokenSchema.safeParse(bodyResult.body);
  if (!parsed.success) {
    return domainFailureResponse(request, {
      status: 422,
      code: 'VALIDATION_FAILED',
      detail: 'Invitation token payload failed validation',
      issues: zodIssues(parsed.error),
    });
  }

  const outcome = await previewInvitation(getAuthDb(), parsed.data.token);
  if (!outcome.ok) {
    return domainFailureResponse(request, outcome.failure);
  }

  return jsonResponse(request, 200, outcome.data);
}
