import { submitActivityAnswer } from '@/features/activity/activity-lifecycle';
import { booleanAnswerSchema } from '@/contracts/dto';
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

/** Submit temporary spoken response for an AI Activity slot (`submitAnswer`). */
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
  const isJson = contentType.toLowerCase().includes('application/json');
  const isMultipart = contentType.toLowerCase().includes('multipart/form-data');
  if (!isJson && !isMultipart) {
    return domainFailureResponse(request, {
      status: 415,
      code: 'MEDIA_NOT_SUPPORTED',
      detail:
        'Expected application/json boolean answer or multipart/form-data audio upload',
    });
  }

  let audioFile: File | null = null;
  let booleanAnswer: boolean | null = null;
  let clientDurationMs: number | null = null;

  if (isJson) {
    let payload: unknown;
    try {
      payload = await request.json();
    } catch {
      return domainFailureResponse(request, {
        status: 400,
        code: 'VALIDATION_FAILED',
        detail: 'Malformed JSON answer payload',
      });
    }
    const parsed = booleanAnswerSchema.safeParse(payload);
    if (!parsed.success) {
      return domainFailureResponse(request, {
        status: 422,
        code: 'VALIDATION_FAILED',
        detail: 'Boolean answer payload must be {"value": true|false}',
      });
    }
    booleanAnswer = parsed.data.value;
  } else {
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
    audioFile = audioEntry instanceof File ? audioEntry : null;
    const durationEntry = formData.get('durationMs');
    if (
      typeof durationEntry === 'string' &&
      /^[0-9]{1,7}$/.test(durationEntry)
    ) {
      clientDurationMs = Number(durationEntry);
    }
  }

  const outcome = await submitActivityAnswer(getAuthDb(), {
    studentId: authResult.identity.profileId,
    sessionSlug: slugCheck.sessionSlug,
    position,
    ifMatchHeader: request.headers.get('if-match'),
    idempotencyKey: request.headers.get('idempotency-key'),
    audioFile,
    booleanAnswer,
    clientDurationMs,
    evidenceStore: getSharedEvidenceStore(),
  });

  if (!outcome.ok) {
    return domainFailureResponse(request, outcome.failure);
  }

  return jsonResponse(request, 201, outcome.submission, {
    etag: outcome.etag,
  });
}
