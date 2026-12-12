import {
  domainFailureResponse,
  jsonResponse,
  noContentResponse,
  parseSlugParam,
  readJsonObjectBody,
  requireLecturerIdentity,
  verifyTrustedOrigin,
} from '@/features/learning-content/http';
import {
  deleteScenario,
  editScenarioDraft,
  getManagedScenario,
} from '@/features/learning-content/scenario-service';
import { getAuthDb } from '@/infrastructure/auth/database';

export const dynamic = 'force-dynamic';

/** Read managed scenario draft and published pointers (`getManagedScenario`). */
export async function GET(
  request: Request,
  context: { params: Promise<{ unitSlug: string; scenarioSlug: string }> },
): Promise<Response> {
  const authResult = await requireLecturerIdentity(request);
  if (!authResult.ok) return authResult.response;

  const { unitSlug, scenarioSlug } = await context.params;
  const unitParsed = parseSlugParam(unitSlug, 'unitSlug');
  if (!unitParsed.ok) return domainFailureResponse(request, unitParsed.failure);
  const scenarioParsed = parseSlugParam(scenarioSlug, 'scenarioSlug');
  if (!scenarioParsed.ok) {
    return domainFailureResponse(request, scenarioParsed.failure);
  }

  const outcome = await getManagedScenario(
    getAuthDb(),
    unitParsed.slug,
    scenarioParsed.slug,
  );
  if (!outcome.ok) return domainFailureResponse(request, outcome.failure);

  return jsonResponse(request, 200, outcome.scenario, { etag: outcome.etag });
}

/** Edit current scenario draft or fork from sealed (`editScenarioDraft`). */
export async function PATCH(
  request: Request,
  context: { params: Promise<{ unitSlug: string; scenarioSlug: string }> },
): Promise<Response> {
  const originCheck = verifyTrustedOrigin(request);
  if (!originCheck.ok) return originCheck.response;

  const authResult = await requireLecturerIdentity(request);
  if (!authResult.ok) return authResult.response;

  const { unitSlug, scenarioSlug } = await context.params;
  const unitParsed = parseSlugParam(unitSlug, 'unitSlug');
  if (!unitParsed.ok) return domainFailureResponse(request, unitParsed.failure);
  const scenarioParsed = parseSlugParam(scenarioSlug, 'scenarioSlug');
  if (!scenarioParsed.ok) {
    return domainFailureResponse(request, scenarioParsed.failure);
  }

  const bodyResult = await readJsonObjectBody(request);
  if (!bodyResult.ok) return bodyResult.response;

  const outcome = await editScenarioDraft(
    getAuthDb(),
    unitParsed.slug,
    scenarioParsed.slug,
    request.headers.get('if-match'),
    bodyResult.body,
  );
  if (!outcome.ok) return domainFailureResponse(request, outcome.failure);

  return jsonResponse(request, 200, outcome.scenario, { etag: outcome.etag });
}

/** Delete never-published unused scenario (`deleteScenario`). */
export async function DELETE(
  request: Request,
  context: { params: Promise<{ unitSlug: string; scenarioSlug: string }> },
): Promise<Response> {
  const originCheck = verifyTrustedOrigin(request);
  if (!originCheck.ok) return originCheck.response;

  const authResult = await requireLecturerIdentity(request);
  if (!authResult.ok) return authResult.response;

  const { unitSlug, scenarioSlug } = await context.params;
  const unitParsed = parseSlugParam(unitSlug, 'unitSlug');
  if (!unitParsed.ok) return domainFailureResponse(request, unitParsed.failure);
  const scenarioParsed = parseSlugParam(scenarioSlug, 'scenarioSlug');
  if (!scenarioParsed.ok) {
    return domainFailureResponse(request, scenarioParsed.failure);
  }

  const outcome = await deleteScenario(
    getAuthDb(),
    unitParsed.slug,
    scenarioParsed.slug,
    request.headers.get('if-match'),
  );
  if (!outcome.ok) return domainFailureResponse(request, outcome.failure);

  return noContentResponse(request);
}
