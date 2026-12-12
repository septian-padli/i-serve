import {
  domainFailureResponse,
  jsonResponse,
  parseSlugParam,
  requireLecturerIdentity,
} from '@/features/learning-content/http';
import { getUnitStatisticsView } from '@/features/statistics/statistics-service';
import { getAuthDb } from '@/infrastructure/auth/database';

export const dynamic = 'force-dynamic';

/** Read authorized persisted unit statistics (`getUnitStatistics`). */
export async function GET(
  request: Request,
  context: { params: Promise<{ unitSlug: string }> },
): Promise<Response> {
  const authResult = await requireLecturerIdentity(request);
  if (!authResult.ok) return authResult.response;

  const { unitSlug } = await context.params;
  const slugParsed = parseSlugParam(unitSlug, 'unitSlug');
  if (!slugParsed.ok) return domainFailureResponse(request, slugParsed.failure);

  const outcome = await getUnitStatisticsView(getAuthDb(), slugParsed.slug);
  if (!outcome.ok) return domainFailureResponse(request, outcome.failure);

  return jsonResponse(request, 200, outcome.view);
}
