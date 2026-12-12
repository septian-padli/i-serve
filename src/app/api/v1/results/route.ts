import {
  domainFailureResponse,
  jsonResponse,
  requireLecturerIdentity,
} from '@/features/learning-content/http';
import { listLecturerResults } from '@/features/results/lecturer-results';
import { getAuthDb } from '@/infrastructure/auth/database';

export const dynamic = 'force-dynamic';

/** Filter pilot monitoring results (`listResults`). */
export async function GET(request: Request): Promise<Response> {
  const authResult = await requireLecturerIdentity(request);
  if (!authResult.ok) return authResult.response;

  const outcome = await listLecturerResults(
    getAuthDb(),
    new URL(request.url).searchParams,
  );
  if (!outcome.ok) {
    return domainFailureResponse(request, outcome.failure);
  }

  return jsonResponse(request, 200, outcome.page);
}
