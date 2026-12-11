import { reviewAsset } from '@/features/learning-content/asset-service';
import {
  domainFailureResponse,
  jsonResponse,
  parseUuidParam,
  requireLecturerIdentity,
  verifyTrustedOrigin,
} from '@/features/learning-content/http';
import { getAuthDb } from '@/infrastructure/auth/database';

export const dynamic = 'force-dynamic';

/** Approve verified generated audio asset (`reviewAsset`). */
export async function POST(
  request: Request,
  context: { params: Promise<{ assetId: string }> },
): Promise<Response> {
  const originCheck = verifyTrustedOrigin(request);
  if (!originCheck.ok) return originCheck.response;

  const authResult = await requireLecturerIdentity(request);
  if (!authResult.ok) return authResult.response;

  const { assetId } = await context.params;
  const idParsed = parseUuidParam(assetId, 'assetId');
  if (!idParsed.ok) return domainFailureResponse(request, idParsed.failure);

  const outcome = await reviewAsset(
    getAuthDb(),
    idParsed.id,
    authResult.identity.profileId,
    request.headers.get('if-match'),
  );
  if (!outcome.ok) return domainFailureResponse(request, outcome.failure);

  return jsonResponse(request, 200, outcome.asset, { etag: outcome.etag });
}
