import { authorizeAiAccess } from '@/features/access/session-access';
import {
  domainFailureResponse,
  jsonResponse,
  parseSlugParam,
  parseUuidParam,
  readJsonObjectBody,
  requireLecturerIdentity,
  verifyTrustedOrigin,
} from '@/features/learning-content/http';
import { generateQuestionAudio } from '@/features/learning-content/question-bank-service';
import { getAuthDb } from '@/infrastructure/auth/database';
import { getServerEnvironment } from '@/infrastructure/config/env';

export const dynamic = 'force-dynamic';

/** Generate immutable TTS audio asset for a draft question (`generateQuestionAudio`). */
export async function POST(
  request: Request,
  context: {
    params: Promise<{
      unitSlug: string;
      scenarioSlug: string;
      questionKey: string;
    }>;
  },
): Promise<Response> {
  const originCheck = verifyTrustedOrigin(request);
  if (!originCheck.ok) return originCheck.response;

  const authResult = await requireLecturerIdentity(request);
  if (!authResult.ok) return authResult.response;

  const aiAccess = authorizeAiAccess(
    getServerEnvironment(),
    authResult.identity.profile,
  );
  if (!aiAccess.ok) {
    return domainFailureResponse(request, aiAccess.failure);
  }

  const { unitSlug, scenarioSlug, questionKey } = await context.params;
  const unitParsed = parseSlugParam(unitSlug, 'unitSlug');
  if (!unitParsed.ok) return domainFailureResponse(request, unitParsed.failure);
  const scenarioParsed = parseSlugParam(scenarioSlug, 'scenarioSlug');
  if (!scenarioParsed.ok) {
    return domainFailureResponse(request, scenarioParsed.failure);
  }
  const keyParsed = parseUuidParam(questionKey, 'questionKey');
  if (!keyParsed.ok) return domainFailureResponse(request, keyParsed.failure);

  const bodyResult = await readJsonObjectBody(request);
  if (!bodyResult.ok) return bodyResult.response;

  const outcome = await generateQuestionAudio(getAuthDb(), {
    unitSlug: unitParsed.slug,
    scenarioSlug: scenarioParsed.slug,
    questionKey: keyParsed.id,
    lecturerProfileId: authResult.identity.profileId,
    idempotencyKey: request.headers.get('idempotency-key'),
    ifMatchHeader: request.headers.get('if-match'),
    rawBody: bodyResult.body,
  });
  if (!outcome.ok) return domainFailureResponse(request, outcome.failure);

  return jsonResponse(request, 202, outcome.asset, {
    etag: outcome.configEtag,
    'retry-after': '1',
  });
}
