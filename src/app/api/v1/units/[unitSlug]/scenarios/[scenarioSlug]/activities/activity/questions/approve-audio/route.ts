import {
  domainFailureResponse,
  jsonResponse,
  parseSlugParam,
  readJsonObjectBody,
  requireLecturerIdentity,
  verifyTrustedOrigin,
} from '@/features/learning-content/http';
import {
  approveQuestionBankAudio,
  getQuestionAudioSummary,
} from '@/features/learning-content/question-bank-service';
import { getAuthDb } from '@/infrastructure/auth/database';

export const dynamic = 'force-dynamic';

/** Approve ready, unreviewed question audio in the active bank (`approveQuestionBankAudio`). */
export async function POST(
  request: Request,
  context: { params: Promise<{ unitSlug: string; scenarioSlug: string }> },
): Promise<Response> {
  const originCheck = verifyTrustedOrigin(request);
  if (!originCheck.ok) return originCheck.response;
  const authResult = await requireLecturerIdentity(request);
  if (!authResult.ok) return authResult.response;
  const { unitSlug, scenarioSlug } = await context.params;
  const unitParsed = parseSlugParam(unitSlug, 'unitSlug');
  if (!unitParsed.ok) return domainFailureResponse(request, unitParsed.failure);
  const scenarioParsed = parseSlugParam(scenarioSlug, 'scenarioSlug');
  if (!scenarioParsed.ok) {
    return domainFailureResponse(request, scenarioParsed.failure);
  }
  const bodyResult = await readJsonObjectBody(request);
  if (!bodyResult.ok) return bodyResult.response;
  const outcome = await approveQuestionBankAudio(getAuthDb(), {
    unitSlug: unitParsed.slug,
    scenarioSlug: scenarioParsed.slug,
    lecturerProfileId: authResult.identity.profileId,
    ifMatchHeader: request.headers.get('if-match'),
    rawBody: bodyResult.body,
  });
  if (!outcome.ok) return domainFailureResponse(request, outcome.failure);
  const summaryRes = await getQuestionAudioSummary(
    getAuthDb(),
    unitParsed.slug,
    scenarioParsed.slug,
  );
  if (!summaryRes.ok) {
    return domainFailureResponse(request, summaryRes.failure);
  }
  return jsonResponse(
    request,
    200,
    { results: outcome.results, summary: summaryRes.summary },
    { etag: outcome.configEtag },
  );
}
