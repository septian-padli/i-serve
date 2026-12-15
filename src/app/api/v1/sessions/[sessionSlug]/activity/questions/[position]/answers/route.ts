import { submitActivityAnswer } from '@/features/activity/activity-lifecycle';
import {
  domainFailureResponse,
  jsonResponse,
  parseSessionSlugParam,
  requireStudentIdentity,
  verifyTrustedOrigin,
} from '@/features/conversation/http';
import { getAuthDb } from '@/infrastructure/auth/database';
import { getSharedEvidenceStore } from '@/infrastructure/evidence/local-file-evidence-store';

export const dynamic = 'force-dynamic';

function parsePositionParam(raw: string): number | null {
  if (!/^[1-5]$/.test(raw)) return null;
  return Number(raw);
}

/** Submit temporary spoken response for an Catch the Point slot (`submitAnswer`). */
export async function POST(
  request: Request,
  context: { params: Promise<{ sessionSlug: string; position: string }> },
): Promise<Response> {
  const originCheck = verifyTrustedOrigin(request);
  if (!originCheck.ok) return originCheck.response;

  const authResult = await requireStudentIdentity(request);
  if (!authResult.ok) return authResult.response;

  const { sessionSlug, position: rawPos } = await context.params;
  const slugCheck = parseSessionSlugParam(sessionSlug);
  if (!slugCheck.ok) return slugCheck.response(request);

  const position = parsePositionParam(rawPos);
  if (position === null) {
    return domainFailureResponse(request, {
      status: 400,
      code: 'VALIDATION_FAILED',
      detail: 'Question position must be an integer between 1 and 5',
    });
  }

  const contentType = request.headers.get('content-type') ?? '';
  if (!contentType.toLowerCase().includes('multipart/form-data')) {
    return domainFailureResponse(request, {
      status: 415,
      code: 'MEDIA_NOT_SUPPORTED',
      detail: 'Expected multipart/form-data upload with audio field',
    });
  }

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return domainFailureResponse(request, {
      status: 400,
      code: 'VALIDATION_FAILED',
      detail: 'Malformed multipart form payload',
    });
  }

  const audioEntry = formData.get('audio');
  const audioFile = audioEntry instanceof File ? audioEntry : null;

  const outcome = await submitActivityAnswer(getAuthDb(), {
    studentId: authResult.identity.profileId,
    sessionSlug: slugCheck.sessionSlug,
    position,
    ifMatchHeader: request.headers.get('if-match'),
    idempotencyKey: request.headers.get('idempotency-key'),
    audioFile,
    evidenceStore: getSharedEvidenceStore(),
  });

  if (!outcome.ok) {
    return domainFailureResponse(request, outcome.failure);
  }

  return jsonResponse(request, 201, outcome.submission, {
    etag: outcome.etag,
  });
}
