import {
  domainFailureResponse,
  jsonResponse,
  parseActivityTypeParam,
  requireStudentIdentity,
} from '@/features/learning-content/http';
import { getStudentActivityStatisticsView } from '@/features/statistics/statistics-service';
import { getAuthDb } from '@/infrastructure/auth/database';

export const dynamic = 'force-dynamic';

/** Read own persisted student activity statistics (`getMyActivityStatistics`). */
export async function GET(
  request: Request,
  context: { params: Promise<{ activityType: string }> },
): Promise<Response> {
  const authResult = await requireStudentIdentity(request);
  if (!authResult.ok) return authResult.response;

  const { activityType } = await context.params;
  const parsed = parseActivityTypeParam(activityType);
  if (!parsed.ok) return domainFailureResponse(request, parsed.failure);

  const outcome = await getStudentActivityStatisticsView(
    getAuthDb(),
    authResult.identity.profileId,
    parsed.activityType,
  );
  if (!outcome.ok) {
    return domainFailureResponse(request, outcome.failure);
  }

  return jsonResponse(request, 200, outcome.view);
}
