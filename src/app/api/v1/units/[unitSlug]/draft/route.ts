import {
  domainFailureResponse,
  noContentResponse,
  parseSlugParam,
  requireLecturerIdentity,
  verifyTrustedOrigin,
} from '@/features/learning-content/http';
import { discardUnitDraft } from '@/features/learning-content/unit-service';
import { getAuthDb } from '@/infrastructure/auth/database';

export const dynamic = 'force-dynamic';

/** Discard unsealed unit draft (`discardUnitDraft`). */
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

  const outcome = await discardUnitDraft(
    getAuthDb(),
    slugParsed.slug,
    request.headers.get('if-match'),
  );
  if (!outcome.ok) return domainFailureResponse(request, outcome.failure);

  return noContentResponse(request);
}
