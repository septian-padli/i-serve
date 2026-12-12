import {
  domainFailureResponse,
  jsonResponse,
  parseActivityTypeParam,
  requireLecturerIdentity,
} from '@/features/learning-content/http';
import { getActivityStatisticsView } from '@/features/statistics/statistics-service';
import { getAuthDb } from '@/infrastructure/auth/database';

export const dynamic = 'force-dynamic';

/** Read authorized persisted activity statistics (`getActivityStatistics`). */
export async function GET(
  request: Request,
  context: { params: Promise<{ activityType: string }> },
): Promise<Response> {
  const authResult = await requireLecturerIdentity(request);
  if (!authResult.ok) return authResult.response;

  const { activityType } = await context.params;
  const parsed = parseActivityTypeParam(activityType);
  if (!parsed.ok) return domainFailureResponse(request, parsed.failure);

  const outcome = await getActivityStatisticsView(
    getAuthDb(),
    parsed.activityType,
  );
  if (!outcome.ok) return domainFailureResponse(request, outcome.failure);

  return jsonResponse(request, 200, outcome.view);
}
