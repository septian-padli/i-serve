import { authorizeReferenceAudioPlayback } from '@/features/vocab-focus/vocab-lifecycle';
import {
  domainFailureResponse,
  jsonResponse,
  parseSessionSlugParam,
  requireStudentIdentity,
  verifyTrustedOrigin,
} from '@/features/conversation/http';
import { getAuthDb } from '@/infrastructure/auth/database';

export const dynamic = 'force-dynamic';

function parsePositiveInt(raw: string): number | null {
  if (!/^[1-9][0-9]*$/.test(raw)) return null;
  const n = Number(raw);
  return Number.isSafeInteger(n) && n >= 1 ? n : null;
}

/** Authorize scoped playback of reference audio for a Language Boost slot (`playReferenceAudio`). */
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

  const position = parsePositiveInt(rawPos);
  if (position === null) {
    return domainFailureResponse(request, {
      status: 400,
      code: 'VALIDATION_FAILED',
      detail: 'Item position must be a positive integer',
    });
  }

  const outcome = await authorizeReferenceAudioPlayback(getAuthDb(), {
    studentId: authResult.identity.profileId,
    sessionSlug: slugCheck.sessionSlug,
    position,
    ifMatchHeader: request.headers.get('if-match'),
  });

  if (!outcome.ok) {
    return domainFailureResponse(request, outcome.failure);
  }

  return jsonResponse(request, 200, outcome.access, { etag: outcome.etag });
}
