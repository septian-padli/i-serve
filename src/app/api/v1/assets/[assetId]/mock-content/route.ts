import { loadMockAssetContent } from '@/features/learning-content/asset-service';
import {
  domainFailureResponse,
  parseUuidParam,
  requireActiveIdentity,
} from '@/features/learning-content/http';
import { getAuthDb } from '@/infrastructure/auth/database';
import { requestIdFrom } from '@/infrastructure/auth/problem';

export const dynamic = 'force-dynamic';

/** Local mock content stream for previewing images and generated audio. */
export async function GET(
  request: Request,
  context: { params: Promise<{ assetId: string }> },
): Promise<Response> {
  const authResult = await requireActiveIdentity(request);
  if (!authResult.ok) return authResult.response;

  const { assetId } = await context.params;
  const idParsed = parseUuidParam(assetId, 'assetId');
  if (!idParsed.ok) return domainFailureResponse(request, idParsed.failure);

  const outcome = await loadMockAssetContent(
    getAuthDb(),
    idParsed.id,
    authResult.identity.profile.role,
  );
  if (!outcome.ok) return domainFailureResponse(request, outcome.failure);

  return new Response(Buffer.from(outcome.bytes), {
    status: 200,
    headers: {
      'content-type': outcome.contentType,
      'cache-control': 'no-store',
      'x-request-id': requestIdFrom(request),
    },
  });
}
