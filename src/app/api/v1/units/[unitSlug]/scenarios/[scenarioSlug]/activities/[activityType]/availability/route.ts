import { setActivityAvailability } from '@/features/learning-content/activity-config-service';
import {
  domainFailureResponse,
  jsonResponse,
  parseActivityTypeParam,
  parseSlugParam,
  readJsonObjectBody,
  requireLecturerIdentity,
  verifyTrustedOrigin,
} from '@/features/learning-content/http';
import { getAuthDb } from '@/infrastructure/auth/database';

export const dynamic = 'force-dynamic';

/** Enable or disable a published activity configuration (`setActivityAvailability`). */
export async function PATCH(
  request: Request,
  context: {
    params: Promise<{
      unitSlug: string;
      scenarioSlug: string;
      activityType: string;
    }>;
  },
): Promise<Response> {
  const originCheck = verifyTrustedOrigin(request);
  if (!originCheck.ok) return originCheck.response;

  const authResult = await requireLecturerIdentity(request);
  if (!authResult.ok) return authResult.response;

  const { unitSlug, scenarioSlug, activityType } = await context.params;
  const unitParsed = parseSlugParam(unitSlug, 'unitSlug');
  if (!unitParsed.ok) return domainFailureResponse(request, unitParsed.failure);
  const scenarioParsed = parseSlugParam(scenarioSlug, 'scenarioSlug');
  if (!scenarioParsed.ok) {
    return domainFailureResponse(request, scenarioParsed.failure);
  }
  const typeParsed = parseActivityTypeParam(activityType);
  if (!typeParsed.ok) return domainFailureResponse(request, typeParsed.failure);

  const bodyResult = await readJsonObjectBody(request);
  if (!bodyResult.ok) return bodyResult.response;

  const outcome = await setActivityAvailability(
    getAuthDb(),
    unitParsed.slug,
    scenarioParsed.slug,
    typeParsed.activityType,
    request.headers.get('if-match'),
    bodyResult.body,
  );
  if (!outcome.ok) return domainFailureResponse(request, outcome.failure);

  return jsonResponse(request, 200, outcome.config, { etag: outcome.etag });
}
