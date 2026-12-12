import { getActivityAnswer } from '@/features/activity/activity-lifecycle';
import {
  domainFailureResponse,
  jsonResponse,
  parseSessionSlugParam,
  requireStudentIdentity,
} from '@/features/conversation/http';
import { getAuthDb } from '@/infrastructure/auth/database';

export const dynamic = 'force-dynamic';

function parsePositionParam(raw: string): number | null {
  if (!/^[1-5]$/.test(raw)) return null;
  return Number(raw);
}

function parseSubmissionNoParam(raw: string): number | null {
  if (!/^[1-9][0-9]*$/.test(raw)) return null;
  const num = Number(raw);
  return Number.isSafeInteger(num) && num >= 1 ? num : null;
}

/** Inspect authoritative answer submission outcome (`getAnswer`). */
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

  const position = parsePositionParam(rawPos);
  if (position === null) {
    return domainFailureResponse(request, {
      status: 400,
      code: 'VALIDATION_FAILED',
      detail: 'Question position must be an integer between 1 and 5',
    });
  }

  const submissionNo = parseSubmissionNoParam(rawSub);
  if (submissionNo === null) {
    return domainFailureResponse(request, {
      status: 400,
      code: 'VALIDATION_FAILED',
      detail: 'submissionNo must be a positive integer',
    });
  }

  const outcome = await getActivityAnswer(getAuthDb(), {
    studentId: authResult.identity.profileId,
    sessionSlug: slugCheck.sessionSlug,
    position,
    submissionNo,
  });

  if (!outcome.ok) {
    return domainFailureResponse(request, outcome.failure);
  }

  return jsonResponse(request, 200, outcome.submission);
}
