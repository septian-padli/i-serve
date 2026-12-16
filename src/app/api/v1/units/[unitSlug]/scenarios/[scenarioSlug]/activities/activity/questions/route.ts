import {
  domainFailureResponse,
  jsonResponse,
  parseSlugParam,
  readJsonObjectBody,
  requireLecturerIdentity,
  verifyTrustedOrigin,
} from '@/features/learning-content/http';
import {
  batchUpdateQuestions,
  createQuestion,
  listQuestions,
} from '@/features/learning-content/question-bank-service';
import { getAuthDb } from '@/infrastructure/auth/database';

export const dynamic = 'force-dynamic';

/** List questions in the active activity configuration (`listQuestions`). */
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

  const outcome = await listQuestions(
    getAuthDb(),
    unitParsed.slug,
    scenarioParsed.slug,
    new URL(request.url).searchParams,
  );
  if (!outcome.ok) return domainFailureResponse(request, outcome.failure);

  return jsonResponse(request, 200, outcome.page, { etag: outcome.etag });
}

/** Save a set of question edits atomically in the activity draft (`batchUpdateQuestions`). */
export async function PUT(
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
  const outcome = await batchUpdateQuestions(
    getAuthDb(),
    unitParsed.slug,
    scenarioParsed.slug,
    request.headers.get('if-match'),
    bodyResult.body,
  );
  if (!outcome.ok) return domainFailureResponse(request, outcome.failure);
  return jsonResponse(
    request,
    200,
    { items: outcome.items },
    {
      etag: outcome.etag,
    },
  );
}
/** Add a question to the activity draft configuration (`createQuestion`). */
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

  const outcome = await createQuestion(
    getAuthDb(),
    unitParsed.slug,
    scenarioParsed.slug,
    request.headers.get('if-match'),
    bodyResult.body,
  );
  if (!outcome.ok) return domainFailureResponse(request, outcome.failure);

  return jsonResponse(request, 201, outcome.question, { etag: outcome.etag });
}
