import {
  domainFailureResponse,
  noContentResponse,
  parseSlugParam,
  requireLecturerIdentity,
  verifyTrustedOrigin,
} from '@/features/learning-content/http';
import { discardScenarioDraft } from '@/features/learning-content/scenario-service';
import { getAuthDb } from '@/infrastructure/auth/database';

export const dynamic = 'force-dynamic';

/** Discard unsealed scenario draft (`discardScenarioDraft`). */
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

  const outcome = await discardScenarioDraft(
    getAuthDb(),
    unitParsed.slug,
    scenarioParsed.slug,
    request.headers.get('if-match'),
  );
  if (!outcome.ok) return domainFailureResponse(request, outcome.failure);

  return noContentResponse(request);
}
