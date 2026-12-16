import {
  domainFailureResponse,
  jsonResponse,
  parseSlugParam,
  requireLecturerIdentity,
} from '@/features/learning-content/http';
import { getQuestionAudioSummary } from '@/features/learning-content/question-bank-service';
import { getAuthDb } from '@/infrastructure/auth/database';

export const dynamic = 'force-dynamic';

/** Audio status counts for the active Question Bank (`getQuestionAudioSummary`). */
export async function GET(
  request: Request,
  context: { params: Promise<{ unitSlug: string; scenarioSlug: string }> },
): Promise<Response> {
  const authResult = await requireLecturerIdentity(request);
  if (!authResult.ok) return authResult.response;
  const { unitSlug, scenarioSlug } = await context.params;
  const unitParsed = parseSlugParam(unitSlug, 'unitSlug');
  if (!unitParsed.ok) return domainFailureResponse(request, unitParsed.failure);
  const scenarioParsed = parseSlugParam(scenarioSlug, 'scenarioSlug');
  if (!scenarioParsed.ok) {
    return domainFailureResponse(request, scenarioParsed.failure);
  }
  const outcome = await getQuestionAudioSummary(
    getAuthDb(),
    unitParsed.slug,
    scenarioParsed.slug,
  );
  if (!outcome.ok) return domainFailureResponse(request, outcome.failure);
  return jsonResponse(request, 200, outcome.summary, { etag: outcome.etag });
}
