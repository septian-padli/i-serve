import { bannerWriteSchema } from '@/contracts/dto';
import {
  createBanner,
  listBannersForLecturer,
  listBannersForStudent,
} from '@/features/banners/banner-service';
import {
  domainFailureResponse,
  jsonResponse,
  readJsonObjectBody,
  requireActiveIdentity,
  requireLecturerIdentity,
  verifyTrustedOrigin,
  zodIssues,
} from '@/features/learning-content/http';
import { getAuthDb } from '@/infrastructure/auth/database';

export const dynamic = 'force-dynamic';

/** List active banners for Students or every banner for Lecturers. */
export async function GET(request: Request): Promise<Response> {
  const authResult = await requireActiveIdentity(request);
  if (!authResult.ok) return authResult.response;

  const db = getAuthDb();
  const outcome =
    authResult.identity.profile.role === 'lecturer'
      ? await listBannersForLecturer(db)
      : await listBannersForStudent(db);
  if (!outcome.ok) return domainFailureResponse(request, outcome.failure);

  return jsonResponse(request, 200, { items: outcome.items });
}

/** Create an inactive banner at the end of the ordering (`createBanner`). */
export async function POST(request: Request): Promise<Response> {
  const originCheck = verifyTrustedOrigin(request);
  if (!originCheck.ok) return originCheck.response;

  const authResult = await requireLecturerIdentity(request);
  if (!authResult.ok) return authResult.response;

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

  const outcome = await createBanner(
    getAuthDb(),
    authResult.identity.profileId,
    parsed.data,
  );
  if (!outcome.ok) return domainFailureResponse(request, outcome.failure);

  return jsonResponse(request, 201, outcome.banner, {
    etag: outcome.etag,
    location: `/api/v1/banners/${outcome.banner.id}`,
  });
}
