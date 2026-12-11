import {
  domainFailureResponse,
  jsonResponse,
  noContentResponse,
  parseSlugParam,
  parseUuidParam,
  readJsonObjectBody,
  requireLecturerIdentity,
  verifyTrustedOrigin,
} from '@/features/learning-content/http';
import {
  deleteQuestion,
  updateQuestion,
} from '@/features/learning-content/question-bank-service';
import { getAuthDb } from '@/infrastructure/auth/database';

export const dynamic = 'force-dynamic';

/** Update a question in the activity draft (`updateQuestion`). */
export async function PUT(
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

  const outcome = await updateQuestion(
    getAuthDb(),
    unitParsed.slug,
    scenarioParsed.slug,
    keyParsed.id,
    request.headers.get('if-match'),
    bodyResult.body,
  );
  if (!outcome.ok) return domainFailureResponse(request, outcome.failure);

  return jsonResponse(request, 200, outcome.question, { etag: outcome.etag });
}

/** Delete a question from the activity draft (`deleteQuestion`). */
export async function DELETE(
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

  const { unitSlug, scenarioSlug, questionKey } = await context.params;
  const unitParsed = parseSlugParam(unitSlug, 'unitSlug');
  if (!unitParsed.ok) return domainFailureResponse(request, unitParsed.failure);
  const scenarioParsed = parseSlugParam(scenarioSlug, 'scenarioSlug');
  if (!scenarioParsed.ok) {
    return domainFailureResponse(request, scenarioParsed.failure);
  }
  const keyParsed = parseUuidParam(questionKey, 'questionKey');
  if (!keyParsed.ok) return domainFailureResponse(request, keyParsed.failure);

  const outcome = await deleteQuestion(
    getAuthDb(),
    unitParsed.slug,
    scenarioParsed.slug,
    keyParsed.id,
    request.headers.get('if-match'),
  );
  if (!outcome.ok) return domainFailureResponse(request, outcome.failure);

  return noContentResponse(request, { etag: outcome.etag });
}
