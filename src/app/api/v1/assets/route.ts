import { listAssets } from '@/features/learning-content/asset-service';
import {
  domainFailureResponse,
  jsonResponse,
  requireLecturerIdentity,
} from '@/features/learning-content/http';
import { getAuthDb } from '@/infrastructure/auth/database';

export const dynamic = 'force-dynamic';

/** List managed learning assets (`listAssets`). */
export async function GET(request: Request): Promise<Response> {
  const authResult = await requireLecturerIdentity(request);
  if (!authResult.ok) return authResult.response;

  const outcome = await listAssets(
    getAuthDb(),
    new URL(request.url).searchParams,
  );
  if (!outcome.ok) return domainFailureResponse(request, outcome.failure);

  return jsonResponse(request, 200, outcome.page);
}
