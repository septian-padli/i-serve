import {
  deleteAsset,
  getAsset,
} from '@/features/learning-content/asset-service';
import {
  domainFailureResponse,
  jsonResponse,
  parseUuidParam,
  requireLecturerIdentity,
  verifyTrustedOrigin,
} from '@/features/learning-content/http';
import { getAuthDb } from '@/infrastructure/auth/database';

export const dynamic = 'force-dynamic';

/** Inspect asset metadata (`getAsset`). */
export async function GET(
  request: Request,
  context: { params: Promise<{ assetId: string }> },
): Promise<Response> {
  const authResult = await requireLecturerIdentity(request);
  if (!authResult.ok) return authResult.response;

  const { assetId } = await context.params;
  const idParsed = parseUuidParam(assetId, 'assetId');
  if (!idParsed.ok) return domainFailureResponse(request, idParsed.failure);

  const outcome = await getAsset(getAuthDb(), idParsed.id);
  if (!outcome.ok) return domainFailureResponse(request, outcome.failure);

  return jsonResponse(request, 200, outcome.asset, { etag: outcome.etag });
}

/** Delete an unreferenced persistent asset (`deleteAsset`). */
export async function DELETE(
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

  const outcome = await deleteAsset(
    getAuthDb(),
    idParsed.id,
    request.headers.get('if-match'),
  );
  if (!outcome.ok) return domainFailureResponse(request, outcome.failure);

  return jsonResponse(request, 202, outcome.asset, { 'retry-after': '1' });
}
