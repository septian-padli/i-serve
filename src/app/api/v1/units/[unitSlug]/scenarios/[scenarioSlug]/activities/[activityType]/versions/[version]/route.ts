import { getConfigVersion } from '@/features/learning-content/activity-config-service';
import {
  domainFailureResponse,
  jsonResponse,
  parseActivityTypeParam,
  parseSlugParam,
  parseVersionParam,
  requireLecturerIdentity,
} from '@/features/learning-content/http';
import { getAuthDb } from '@/infrastructure/auth/database';

export const dynamic = 'force-dynamic';

/** Inspect exact activity configuration version (`getConfigVersion`). */
export async function GET(
  request: Request,
  context: {
    params: Promise<{
      unitSlug: string;
      scenarioSlug: string;
      activityType: string;
      version: string;
    }>;
  },
): Promise<Response> {
  const authResult = await requireLecturerIdentity(request);
  if (!authResult.ok) return authResult.response;

  const { unitSlug, scenarioSlug, activityType, version } =
    await context.params;
  const unitParsed = parseSlugParam(unitSlug, 'unitSlug');
  if (!unitParsed.ok) return domainFailureResponse(request, unitParsed.failure);
  const scenarioParsed = parseSlugParam(scenarioSlug, 'scenarioSlug');
  if (!scenarioParsed.ok) {
    return domainFailureResponse(request, scenarioParsed.failure);
  }
  const typeParsed = parseActivityTypeParam(activityType);
  if (!typeParsed.ok) return domainFailureResponse(request, typeParsed.failure);
  const versionParsed = parseVersionParam(version);
  if (!versionParsed.ok) {
    return domainFailureResponse(request, versionParsed.failure);
  }

  const outcome = await getConfigVersion(
    getAuthDb(),
    unitParsed.slug,
    scenarioParsed.slug,
    typeParsed.activityType,
    versionParsed.version,
  );
  if (!outcome.ok) return domainFailureResponse(request, outcome.failure);

  return jsonResponse(request, 200, outcome.version);
}
