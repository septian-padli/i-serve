import {
  domainFailureResponse,
  jsonResponse,
  parseSlugParam,
  requireStudentIdentity,
} from '@/features/learning-content/http';
import { getPublishedScenario } from '@/features/learning-content/student-catalog';
import { getAuthDb } from '@/infrastructure/auth/database';

export const dynamic = 'force-dynamic';

/** Read safe published scenario projection (`getLearningScenario`). */
export async function GET(
  request: Request,
  context: { params: Promise<{ unitSlug: string; scenarioSlug: string }> },
): Promise<Response> {
  const authResult = await requireStudentIdentity(request);
  if (!authResult.ok) return authResult.response;

  const { unitSlug, scenarioSlug } = await context.params;
  const unitParsed = parseSlugParam(unitSlug, 'unitSlug');
  if (!unitParsed.ok) {
    return domainFailureResponse(request, unitParsed.failure);
  }
  const scenarioParsed = parseSlugParam(scenarioSlug, 'scenarioSlug');
  if (!scenarioParsed.ok) {
    return domainFailureResponse(request, scenarioParsed.failure);
  }

  const outcome = await getPublishedScenario(
    getAuthDb(),
    unitParsed.slug,
    scenarioParsed.slug,
  );
  if (!outcome.ok) {
    return domainFailureResponse(request, outcome.failure);
  }

  return jsonResponse(request, 200, outcome.scenario);
}
