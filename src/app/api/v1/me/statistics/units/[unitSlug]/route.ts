import {
  domainFailureResponse,
  jsonResponse,
  parseSlugParam,
  requireStudentIdentity,
} from '@/features/learning-content/http';
import { getStudentUnitStatisticsView } from '@/features/statistics/statistics-service';
import { getAuthDb } from '@/infrastructure/auth/database';

export const dynamic = 'force-dynamic';

/** Read own persisted student unit statistics (`getMyUnitStatistics`). */
export async function GET(
  request: Request,
  context: { params: Promise<{ unitSlug: string }> },
): Promise<Response> {
  const authResult = await requireStudentIdentity(request);
  if (!authResult.ok) return authResult.response;

  const { unitSlug } = await context.params;
  const slugParsed = parseSlugParam(unitSlug, 'unitSlug');
  if (!slugParsed.ok) return domainFailureResponse(request, slugParsed.failure);

  const outcome = await getStudentUnitStatisticsView(
    getAuthDb(),
    authResult.identity.profileId,
    slugParsed.slug,
  );
  if (!outcome.ok) {
    return domainFailureResponse(request, outcome.failure);
  }

  return jsonResponse(request, 200, outcome.view);
}
