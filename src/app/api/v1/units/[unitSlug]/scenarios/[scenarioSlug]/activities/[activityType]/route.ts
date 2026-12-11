import {
  deleteActivityConfig,
  getActivityConfig,
  putActivityConfig,
} from '@/features/learning-content/activity-config-service';
import {
  domainFailureResponse,
  jsonResponse,
  noContentResponse,
  parseActivityTypeParam,
  parseSlugParam,
  readJsonObjectBody,
  requireLecturerIdentity,
  verifyTrustedOrigin,
} from '@/features/learning-content/http';
import { getAuthDb } from '@/infrastructure/auth/database';

export const dynamic = 'force-dynamic';

/** Read managed activity configuration (`getActivityConfig`). */
export async function GET(
  request: Request,
  context: {
    params: Promise<{
      unitSlug: string;
      scenarioSlug: string;
      activityType: string;
    }>;
  },
): Promise<Response> {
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

  const outcome = await getActivityConfig(
    getAuthDb(),
    unitParsed.slug,
    scenarioParsed.slug,
    typeParsed.activityType,
  );
  if (!outcome.ok) return domainFailureResponse(request, outcome.failure);

  return jsonResponse(request, 200, outcome.config, { etag: outcome.etag });
}

/** Create or update activity draft configuration (`putActivityConfig`). */
export async function PUT(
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

  const outcome = await putActivityConfig(
    getAuthDb(),
    unitParsed.slug,
    scenarioParsed.slug,
    typeParsed.activityType,
    request.headers.get('if-none-match'),
    request.headers.get('if-match'),
    bodyResult.body,
  );
  if (!outcome.ok) return domainFailureResponse(request, outcome.failure);

  return jsonResponse(request, 200, outcome.config, { etag: outcome.etag });
}

/** Delete never-published unused activity configuration (`deleteActivityConfig`). */
export async function DELETE(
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

  const outcome = await deleteActivityConfig(
    getAuthDb(),
    unitParsed.slug,
    scenarioParsed.slug,
    typeParsed.activityType,
    request.headers.get('if-match'),
  );
  if (!outcome.ok) return domainFailureResponse(request, outcome.failure);

  return noContentResponse(request);
}
