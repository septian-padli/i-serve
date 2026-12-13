import {
  domainFailureResponse,
  jsonResponse,
  requireActiveIdentity,
} from '@/features/learning-content/http';
import { getSignInMethods } from '@/features/sign-in-methods';

export const dynamic = 'force-dynamic';

/** `GET /api/v1/account/sign-in-methods`: current sign-in method projection. */
export async function GET(request: Request): Promise<Response> {
  const authResult = await requireActiveIdentity(request);
  if (!authResult.ok) return authResult.response;
  const outcome = await getSignInMethods(authResult.identity);
  if (!outcome.ok) return domainFailureResponse(request, outcome.failure);
  return jsonResponse(request, 200, outcome.data);
}
