import { storeMockAssetUploadBytes } from '@/features/learning-content/asset-service';
import {
  domainFailureResponse,
  noContentResponse,
  parseUuidParam,
  requireLecturerIdentity,
  verifyTrustedOrigin,
} from '@/features/learning-content/http';
import { getAuthDb } from '@/infrastructure/auth/database';

export const dynamic = 'force-dynamic';

/** Local mock PUT upload sink until Cloudflare R2 (`O-11`) is wired. */
export async function PUT(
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

  const bytes = new Uint8Array(await request.arrayBuffer());
  const outcome = await storeMockAssetUploadBytes(
    getAuthDb(),
    idParsed.id,
    request.headers.get('content-type') ?? 'application/octet-stream',
    bytes,
  );
  if (!outcome.ok) return domainFailureResponse(request, outcome.failure);

  return noContentResponse(request);
}
