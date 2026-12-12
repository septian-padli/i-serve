import { bannerOrderSchema } from '@/contracts/dto';
import { reorderBanners } from '@/features/banners/banner-service';
import {
  domainFailureResponse,
  jsonResponse,
  readJsonObjectBody,
  requireLecturerIdentity,
  verifyTrustedOrigin,
  zodIssues,
} from '@/features/learning-content/http';
import { getAuthDb } from '@/infrastructure/auth/database';

export const dynamic = 'force-dynamic';

/** Replace the banner display order (`reorderBanners`). */
export async function PUT(request: Request): Promise<Response> {
  const originCheck = verifyTrustedOrigin(request);
  if (!originCheck.ok) return originCheck.response;

  const authResult = await requireLecturerIdentity(request);
  if (!authResult.ok) return authResult.response;

  const bodyResult = await readJsonObjectBody(request);
  if (!bodyResult.ok) return bodyResult.response;

  const parsed = bannerOrderSchema.safeParse(bodyResult.body);
  if (!parsed.success) {
    return domainFailureResponse(request, {
      status: 422,
      code: 'VALIDATION_FAILED',
      detail: 'Banner order payload failed validation',
      issues: zodIssues(parsed.error),
    });
  }

  const outcome = await reorderBanners(
    getAuthDb(),
    authResult.identity.profileId,
    parsed.data.ids,
  );
  if (!outcome.ok) return domainFailureResponse(request, outcome.failure);

  return jsonResponse(request, 200, { items: outcome.items });
}
