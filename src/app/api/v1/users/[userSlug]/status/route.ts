import { accountStatusPatchSchema } from '@/contracts/dto';
import { setStudentAccountStatus } from '@/features/identity/user-management-service';
import { requireIfMatch } from '@/features/learning-content/etag';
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

/** Activate or deactivate Student account (`setUserStatus`). */
export async function PATCH(
  request: Request,
  context: { params: Promise<{ userSlug: string }> },
): Promise<Response> {
  const originCheck = verifyTrustedOrigin(request);
  if (!originCheck.ok) return originCheck.response;

  const authResult = await requireLecturerIdentity(request);
  if (!authResult.ok) return authResult.response;

  const ifMatchHeader = request.headers.get('if-match');
  const precondition = requireIfMatch(ifMatchHeader);
  if (!precondition.ok) {
    return domainFailureResponse(request, precondition.failure);
  }

  const bodyResult = await readJsonObjectBody(request);
  if (!bodyResult.ok) return bodyResult.response;

  const parsed = accountStatusPatchSchema.safeParse(bodyResult.body);
  if (!parsed.success) {
    return domainFailureResponse(request, {
      status: 422,
      code: 'VALIDATION_FAILED',
      detail: 'Account status update payload failed validation',
      issues: zodIssues(parsed.error),
    });
  }

  const { userSlug } = await context.params;
  const outcome = await setStudentAccountStatus(
    getAuthDb(),
    userSlug,
    parsed.data,
    ifMatchHeader,
  );
  if (!outcome.ok) {
    return domainFailureResponse(request, outcome.failure);
  }

  return jsonResponse(request, 200, outcome.data.profile, {
    etag: outcome.data.etag,
  });
}
