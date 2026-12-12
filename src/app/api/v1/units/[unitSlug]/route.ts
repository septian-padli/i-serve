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
  deleteUnit,
  editUnitDraft,
  getManagedUnit,
} from '@/features/learning-content/unit-service';
import { getAuthDb } from '@/infrastructure/auth/database';

export const dynamic = 'force-dynamic';

/** Read unit draft and published pointers (`getManagedUnit`). */
export async function GET(
  request: Request,
  context: { params: Promise<{ unitSlug: string }> },
): Promise<Response> {
  const authResult = await requireLecturerIdentity(request);
  if (!authResult.ok) return authResult.response;

  const { unitSlug } = await context.params;
  const slugParsed = parseSlugParam(unitSlug, 'unitSlug');
  if (!slugParsed.ok) return domainFailureResponse(request, slugParsed.failure);

  const outcome = await getManagedUnit(getAuthDb(), slugParsed.slug);
  if (!outcome.ok) return domainFailureResponse(request, outcome.failure);

  return jsonResponse(request, 200, outcome.unit, { etag: outcome.etag });
}

/** Edit current unit draft or fork from sealed (`editUnitDraft`). */
export async function PATCH(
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

  const outcome = await editUnitDraft(
    getAuthDb(),
    slugParsed.slug,
    request.headers.get('if-match'),
    bodyResult.body,
  );
  if (!outcome.ok) return domainFailureResponse(request, outcome.failure);

  return jsonResponse(request, 200, outcome.unit, { etag: outcome.etag });
}

/** Delete never-published unused unit (`deleteUnit`). */
export async function DELETE(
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

  const outcome = await deleteUnit(
    getAuthDb(),
    slugParsed.slug,
    request.headers.get('if-match'),
  );
  if (!outcome.ok) return domainFailureResponse(request, outcome.failure);

  return noContentResponse(request);
}
