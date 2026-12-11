import { getUserBySlug } from '@/features/identity/user-management-service';
import {
  domainFailureResponse,
  jsonResponse,
  requireLecturerIdentity,
} from '@/features/learning-content/http';
import { getAuthDb } from '@/infrastructure/auth/database';

export const dynamic = 'force-dynamic';

/** Read account detail (`getUser`). */
export async function GET(
  request: Request,
  context: { params: Promise<{ userSlug: string }> },
): Promise<Response> {
  const authResult = await requireLecturerIdentity(request);
  if (!authResult.ok) return authResult.response;

  const { userSlug } = await context.params;
  const outcome = await getUserBySlug(getAuthDb(), userSlug);
  if (!outcome.ok) {
    return domainFailureResponse(request, outcome.failure);
  }

  return jsonResponse(request, 200, outcome.data.profile, {
    etag: outcome.data.etag,
  });
}
