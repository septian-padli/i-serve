import { bannerWriteSchema } from '@/contracts/dto';
import { deleteBanner, updateBanner } from '@/features/banners/banner-service';
import {
  domainFailureResponse,
  jsonResponse,
  noContentResponse,
  parseUuidParam,
  readJsonObjectBody,
  requireLecturerIdentity,
  verifyTrustedOrigin,
  zodIssues,
} from '@/features/learning-content/http';
import { getAuthDb } from '@/infrastructure/auth/database';

export const dynamic = 'force-dynamic';

/** Replace banner copy, action and active state (`updateBanner`). */
export async function PUT(
  request: Request,
  context: { params: Promise<{ bannerId: string }> },
): Promise<Response> {
  const originCheck = verifyTrustedOrigin(request);
  if (!originCheck.ok) return originCheck.response;

  const authResult = await requireLecturerIdentity(request);
  if (!authResult.ok) return authResult.response;

  const { bannerId } = await context.params;
  const idParsed = parseUuidParam(bannerId, 'bannerId');
  if (!idParsed.ok) return domainFailureResponse(request, idParsed.failure);

  const bodyResult = await readJsonObjectBody(request);
  if (!bodyResult.ok) return bodyResult.response;

  const parsed = bannerWriteSchema.safeParse(bodyResult.body);
  if (!parsed.success) {
    return domainFailureResponse(request, {
      status: 422,
      code: 'VALIDATION_FAILED',
      detail: 'Banner payload failed validation',
      issues: zodIssues(parsed.error),
    });
  }

  const outcome = await updateBanner(
    getAuthDb(),
    authResult.identity.profileId,
    idParsed.id,
    request.headers.get('if-match'),
    parsed.data,
  );
  if (!outcome.ok) return domainFailureResponse(request, outcome.failure);

  return jsonResponse(request, 200, outcome.banner, { etag: outcome.etag });
}

/** Delete a banner and its image (`deleteBanner`). */
export async function DELETE(
  request: Request,
  context: { params: Promise<{ bannerId: string }> },
): Promise<Response> {
  const originCheck = verifyTrustedOrigin(request);
  if (!originCheck.ok) return originCheck.response;

  const authResult = await requireLecturerIdentity(request);
  if (!authResult.ok) return authResult.response;

  const { bannerId } = await context.params;
  const idParsed = parseUuidParam(bannerId, 'bannerId');
  if (!idParsed.ok) return domainFailureResponse(request, idParsed.failure);

  const outcome = await deleteBanner(
    getAuthDb(),
    authResult.identity.profileId,
    idParsed.id,
    request.headers.get('if-match'),
  );
  if (!outcome.ok) return domainFailureResponse(request, outcome.failure);

  return noContentResponse(request);
}
