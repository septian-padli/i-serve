import {
  domainFailureResponse,
  jsonResponse,
  requireStudentIdentity,
} from '@/features/learning-content/http';
import { getStudentStatisticsView } from '@/features/statistics/statistics-service';
import { getAuthDb } from '@/infrastructure/auth/database';

export const dynamic = 'force-dynamic';

/** Read own persisted student statistics (`getMyStatistics`). */
export async function GET(request: Request): Promise<Response> {
  const authResult = await requireStudentIdentity(request);
  if (!authResult.ok) return authResult.response;

  const outcome = await getStudentStatisticsView(
    getAuthDb(),
    authResult.identity.profileId,
  );
  if (!outcome.ok) {
    return domainFailureResponse(request, outcome.failure);
  }

  return jsonResponse(request, 200, outcome.view);
}
