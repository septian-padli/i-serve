import {
  domainFailureResponse,
  jsonResponse,
  parseSlugParam,
  readJsonObjectBody,
  requireLecturerIdentity,
  verifyTrustedOrigin,
} from '@/features/learning-content/http';
import {
  createScenario,
  listManagedScenarios,
} from '@/features/learning-content/scenario-service';
import { getAuthDb } from '@/infrastructure/auth/database';

export const dynamic = 'force-dynamic';

/** List managed scenarios under a unit (`listScenarios`). */
export async function GET(
  request: Request,
  context: { params: Promise<{ unitSlug: string }> },
): Promise<Response> {
  const authResult = await requireLecturerIdentity(request);
  if (!authResult.ok) return authResult.response;

  const { unitSlug } = await context.params;
  const slugParsed = parseSlugParam(unitSlug, 'unitSlug');
  if (!slugParsed.ok) return domainFailureResponse(request, slugParsed.failure);

  const outcome = await listManagedScenarios(
    getAuthDb(),
    slugParsed.slug,
    new URL(request.url).searchParams,
  );
  if (!outcome.ok) return domainFailureResponse(request, outcome.failure);

  return jsonResponse(request, 200, outcome.page);
}

/** Create scenario identity and initial draft (`createScenario`). */
export async function POST(
  request: Request,
  context: { params: Promise<{ unitSlug: string }> },
): Promise<Response> {
  const originCheck = verifyTrustedOrigin(request);
  if (!originCheck.ok) return originCheck.response;

  const authResult = await requireLecturerIdentity(request);
  if (!authResult.ok) return authResult.response;

  const { unitSlug } = await context.params;
  const slugParsed = parseSlugParam(unitSlug, 'unitSlug');
  if (!slugParsed.ok) return domainFailureResponse(request, slugParsed.failure);

  const bodyResult = await readJsonObjectBody(request);
  if (!bodyResult.ok) return bodyResult.response;

  const outcome = await createScenario(
    getAuthDb(),
    slugParsed.slug,
    bodyResult.body,
  );
  if (!outcome.ok) return domainFailureResponse(request, outcome.failure);

  return jsonResponse(request, 201, outcome.scenario, {
    etag: outcome.etag,
    location: `/api/v1/units/${outcome.scenario.unitSlug}/scenarios/${outcome.scenario.slug}`,
  });
}
