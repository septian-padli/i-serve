import { getVocabAttempt } from '@/features/vocab-focus/vocab-lifecycle';
import {
  domainFailureResponse,
  jsonResponse,
  parseSessionSlugParam,
  requireStudentIdentity,
} from '@/features/conversation/http';
import { getAuthDb } from '@/infrastructure/auth/database';

export const dynamic = 'force-dynamic';

function parsePositiveInt(raw: string): number | null {
  if (!/^[1-9][0-9]*$/.test(raw)) return null;
  const n = Number(raw);
  return Number.isSafeInteger(n) && n >= 1 ? n : null;
}

/** Inspect authoritative Language Boost attempt outcome (`getVocabAttempt`). */
export async function GET(
  request: Request,
  context: {
    params: Promise<{
      sessionSlug: string;
      position: string;
      submissionNo: string;
    }>;
  },
): Promise<Response> {
  const authResult = await requireStudentIdentity(request);
  if (!authResult.ok) return authResult.response;

  const {
    sessionSlug,
    position: rawPos,
    submissionNo: rawSub,
  } = await context.params;
  const slugCheck = parseSessionSlugParam(sessionSlug);
  if (!slugCheck.ok) return slugCheck.response(request);

  const position = parsePositiveInt(rawPos);
  const submissionNo = parsePositiveInt(rawSub);
  if (position === null || submissionNo === null) {
    return domainFailureResponse(request, {
      status: 400,
      code: 'VALIDATION_FAILED',
      detail: 'Position and submissionNo must be positive integers',
    });
  }

  const outcome = await getVocabAttempt(getAuthDb(), {
    studentId: authResult.identity.profileId,
    sessionSlug: slugCheck.sessionSlug,
    position,
    submissionNo,
  });

  if (!outcome.ok) {
    return domainFailureResponse(request, outcome.failure);
  }

  return jsonResponse(request, 200, outcome.attempt);
}
