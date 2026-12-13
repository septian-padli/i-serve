import { invitationAcceptanceSchema } from '@/contracts/dto';
import {
  clearContinuationCookie,
  readContinuationSecret,
} from '@/features/invitations/continuation';
import { acceptInvitation } from '@/features/invitations/invitation-service';
import {
  domainFailureResponse,
  jsonResponse,
  readJsonObjectBody,
  requireActiveIdentity,
  verifyTrustedOrigin,
  zodIssues,
} from '@/features/learning-content/http';
import { getAuthDb } from '@/infrastructure/auth/database';

export const dynamic = 'force-dynamic';

const IDEMPOTENCY_KEY_MIN_LENGTH = 16;
const IDEMPOTENCY_KEY_MAX_LENGTH = 200;

/** Accept an invitation for the authenticated identity (`acceptInvitation`). */
export async function POST(request: Request): Promise<Response> {
  const originCheck = verifyTrustedOrigin(request);
  if (!originCheck.ok) return originCheck.response;

  const authResult = await requireActiveIdentity(request);
  if (!authResult.ok) return authResult.response;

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

  const parsed = invitationAcceptanceSchema.safeParse(bodyResult.body);
  if (!parsed.success) {
    return domainFailureResponse(request, {
      status: 422,
      code: 'VALIDATION_FAILED',
      detail: 'Invitation acceptance payload failed validation',
      issues: zodIssues(parsed.error),
    });
  }

  const continuationSecret = readContinuationSecret(request);
  const outcome = await acceptInvitation(
    getAuthDb(),
    authResult.identity,
    {
      token: parsed.data.token,
      continuationSecret: continuationSecret ?? undefined,
    },
    idempotencyKey,
  );
  if (!outcome.ok) {
    return domainFailureResponse(request, outcome.failure);
  }

  return jsonResponse(request, 200, outcome.data, {
    'set-cookie': clearContinuationCookie(),
  });
}
