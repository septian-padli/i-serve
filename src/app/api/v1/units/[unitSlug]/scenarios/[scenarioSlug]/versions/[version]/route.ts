import {
  domainFailureResponse,
  jsonResponse,
  parseSlugParam,
  parseVersionParam,
  requireLecturerIdentity,
} from '@/features/learning-content/http';
import { getScenarioVersion } from '@/features/learning-content/scenario-service';
import { getAuthDb } from '@/infrastructure/auth/database';

export const dynamic = 'force-dynamic';

/** Inspect exact scenario version (`getScenarioVersion`). */
export async function GET(
  request: Request,
  context: {
    params: Promise<{
      unitSlug: string;
      scenarioSlug: string;
      version: string;
    }>;
  },
): Promise<Response> {
  const authResult = await requireLecturerIdentity(request);
  if (!authResult.ok) return authResult.response;

  const { unitSlug, scenarioSlug, version } = await context.params;
  const unitParsed = parseSlugParam(unitSlug, 'unitSlug');
  if (!unitParsed.ok) return domainFailureResponse(request, unitParsed.failure);
  const scenarioParsed = parseSlugParam(scenarioSlug, 'scenarioSlug');
  if (!scenarioParsed.ok) {
    return domainFailureResponse(request, scenarioParsed.failure);
  }
  const versionParsed = parseVersionParam(version);
  if (!versionParsed.ok) {
    return domainFailureResponse(request, versionParsed.failure);
  }

  const outcome = await getScenarioVersion(
    getAuthDb(),
    unitParsed.slug,
    scenarioParsed.slug,
    versionParsed.version,
  );
  if (!outcome.ok) return domainFailureResponse(request, outcome.failure);

  return jsonResponse(request, 200, outcome.version);
}
