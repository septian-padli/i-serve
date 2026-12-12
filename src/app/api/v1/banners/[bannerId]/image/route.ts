import {
  removeBannerImage,
  replaceBannerImage,
} from '@/features/banners/banner-service';
import { requireIfMatch } from '@/features/learning-content/etag';
import {
  domainFailureResponse,
  jsonResponse,
  parseUuidParam,
  requireLecturerIdentity,
  verifyTrustedOrigin,
} from '@/features/learning-content/http';
import { getAuthDb } from '@/infrastructure/auth/database';

export const dynamic = 'force-dynamic';

const MAX_IMAGE_BYTES = 8 * 1024 * 1024;

function payloadTooLarge(request: Request): Response {
  return domainFailureResponse(request, {
    status: 413,
    code: 'PAYLOAD_TOO_LARGE',
    detail: 'Image exceeds the 8 MB upload limit',
  });
}

/** Upload and normalize a banner image (`replaceBannerImage`). */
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

  const ifMatchHeader = request.headers.get('if-match');
  const precondition = requireIfMatch(ifMatchHeader);
  if (!precondition.ok) {
    return domainFailureResponse(request, precondition.failure);
  }

  const declaredLength = request.headers.get('content-length');
  if (declaredLength !== null) {
    if (!/^\d+$/.test(declaredLength)) {
      return domainFailureResponse(request, {
        status: 400,
        code: 'VALIDATION_FAILED',
        detail: 'Content-Length must be a non-negative integer',
      });
    }
    if (Number(declaredLength) > MAX_IMAGE_BYTES) {
      return payloadTooLarge(request);
    }
  }

  const bytes = new Uint8Array(await request.arrayBuffer());
  if (bytes.byteLength > MAX_IMAGE_BYTES) return payloadTooLarge(request);

  const outcome = await replaceBannerImage(
    getAuthDb(),
    authResult.identity.profileId,
    idParsed.id,
    ifMatchHeader,
    bytes,
  );
  if (!outcome.ok) return domainFailureResponse(request, outcome.failure);

  return jsonResponse(request, 200, outcome.banner, { etag: outcome.etag });
}

/** Detach and delete the banner image (`removeBannerImage`). */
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

  const outcome = await removeBannerImage(
    getAuthDb(),
    authResult.identity.profileId,
    idParsed.id,
    request.headers.get('if-match'),
  );
  if (!outcome.ok) return domainFailureResponse(request, outcome.failure);

  return jsonResponse(request, 200, outcome.banner, { etag: outcome.etag });
}
