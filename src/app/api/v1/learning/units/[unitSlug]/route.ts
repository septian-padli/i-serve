import {
  domainFailureResponse,
  jsonResponse,
  parseSlugParam,
  requireStudentIdentity,
} from '@/features/learning-content/http';
import { getPublishedUnit } from '@/features/learning-content/student-catalog';
import { getAuthDb } from '@/infrastructure/auth/database';

export const dynamic = 'force-dynamic';

/** Read published unit and available scenarios (`getLearningUnit`). */
export async function GET(
  request: Request,
  context: { params: Promise<{ unitSlug: string }> },
): Promise<Response> {
  const authResult = await requireStudentIdentity(request);
  if (!authResult.ok) return authResult.response;

  const { unitSlug } = await context.params;
  const slugParsed = parseSlugParam(unitSlug, 'unitSlug');
  if (!slugParsed.ok) {
    return domainFailureResponse(request, slugParsed.failure);
  }

  const outcome = await getPublishedUnit(getAuthDb(), slugParsed.slug);
  if (!outcome.ok) {
    return domainFailureResponse(request, outcome.failure);
  }

  return jsonResponse(request, 200, outcome.unit);
}
