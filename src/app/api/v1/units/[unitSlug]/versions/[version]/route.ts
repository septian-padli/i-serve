import {
  domainFailureResponse,
  jsonResponse,
  parseSlugParam,
  parseVersionParam,
  requireLecturerIdentity,
} from '@/features/learning-content/http';
import { getUnitVersion } from '@/features/learning-content/unit-service';
import { getAuthDb } from '@/infrastructure/auth/database';

export const dynamic = 'force-dynamic';

/** Inspect exact unit version (`getUnitVersion`). */
export async function GET(
  request: Request,
  context: { params: Promise<{ unitSlug: string; version: string }> },
): Promise<Response> {
  const authResult = await requireLecturerIdentity(request);
  if (!authResult.ok) return authResult.response;

  const { unitSlug, version } = await context.params;
  const slugParsed = parseSlugParam(unitSlug, 'unitSlug');
  if (!slugParsed.ok) return domainFailureResponse(request, slugParsed.failure);
  const versionParsed = parseVersionParam(version);
  if (!versionParsed.ok) {
    return domainFailureResponse(request, versionParsed.failure);
  }

  const outcome = await getUnitVersion(
    getAuthDb(),
    slugParsed.slug,
    versionParsed.version,
  );
  if (!outcome.ok) return domainFailureResponse(request, outcome.failure);

  return jsonResponse(request, 200, outcome.version);
}
