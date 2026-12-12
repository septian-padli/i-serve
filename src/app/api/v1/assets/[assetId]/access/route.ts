import { accessAsset } from '@/features/learning-content/asset-service';
import {
  domainFailureResponse,
  jsonResponse,
  parseUuidParam,
  requireActiveIdentity,
} from '@/features/learning-content/http';
import { getAuthDb } from '@/infrastructure/auth/database';

export const dynamic = 'force-dynamic';

/** Issue authorized asset access descriptor (`accessAsset`). */
export async function GET(
  request: Request,
  context: { params: Promise<{ assetId: string }> },
): Promise<Response> {
  const authResult = await requireActiveIdentity(request);
  if (!authResult.ok) return authResult.response;

  const { assetId } = await context.params;
  const idParsed = parseUuidParam(assetId, 'assetId');
  if (!idParsed.ok) return domainFailureResponse(request, idParsed.failure);

  const outcome = await accessAsset(
    getAuthDb(),
    idParsed.id,
    authResult.identity.profile.role,
  );
  if (!outcome.ok) return domainFailureResponse(request, outcome.failure);

  return jsonResponse(request, 200, outcome.access);
}
