import {
  domainFailureResponse,
  jsonResponse,
  readJsonObjectBody,
  requireLecturerIdentity,
  verifyTrustedOrigin,
} from '@/features/learning-content/http';
import {
  createUnit,
  listManagedUnits,
} from '@/features/learning-content/unit-service';
import { getAuthDb } from '@/infrastructure/auth/database';

export const dynamic = 'force-dynamic';

/** List managed units (`listUnits`). */
export async function GET(request: Request): Promise<Response> {
  const authResult = await requireLecturerIdentity(request);
  if (!authResult.ok) return authResult.response;

  const outcome = await listManagedUnits(
    getAuthDb(),
    new URL(request.url).searchParams,
  );
  if (!outcome.ok) {
    return domainFailureResponse(request, outcome.failure);
  }

  return jsonResponse(request, 200, outcome.page);
}

/** Create unit identity and initial draft (`createUnit`). */
export async function POST(request: Request): Promise<Response> {
  const originCheck = verifyTrustedOrigin(request);
  if (!originCheck.ok) return originCheck.response;

  const authResult = await requireLecturerIdentity(request);
  if (!authResult.ok) return authResult.response;

  const bodyResult = await readJsonObjectBody(request);
  if (!bodyResult.ok) return bodyResult.response;

  const outcome = await createUnit(getAuthDb(), bodyResult.body);
  if (!outcome.ok) {
    return domainFailureResponse(request, outcome.failure);
  }

  return jsonResponse(request, 201, outcome.unit, {
    etag: outcome.etag,
    location: `/api/v1/units/${outcome.unit.slug}`,
  });
}
