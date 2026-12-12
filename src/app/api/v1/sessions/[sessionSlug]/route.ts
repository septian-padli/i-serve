import { loadActivitySessionDetail } from '@/features/activity/activity-lifecycle';
import { loadVocabSessionDetail } from '@/features/vocab-focus/vocab-lifecycle';
import {
  domainFailureResponse,
  jsonResponse,
  parseSessionSlugParam,
  requireStudentIdentity,
} from '@/features/conversation/http';
import { loadConversationSessionDetail } from '@/features/conversation/session-read';
import { getAuthDb } from '@/infrastructure/auth/database';
import { and, eq, practiceSessions } from '@/infrastructure/database/client';

export const dynamic = 'force-dynamic';

/** Read own pinned session and progress (`getOwnSession`). */
export async function GET(
  request: Request,
  context: { params: Promise<{ sessionSlug: string }> },
): Promise<Response> {
  const authResult = await requireStudentIdentity(request);
  if (!authResult.ok) return authResult.response;

  const { sessionSlug } = await context.params;
  const slugCheck = parseSessionSlugParam(sessionSlug);
  if (!slugCheck.ok) return slugCheck.response(request);

  const db = getAuthDb();
  const [header] = await db
    .select({ activityType: practiceSessions.activityType })
    .from(practiceSessions)
    .where(
      and(
        eq(practiceSessions.slug, slugCheck.sessionSlug),
        eq(practiceSessions.studentId, authResult.identity.profileId),
      ),
    )
    .limit(1);

  if (!header) {
    return domainFailureResponse(request, {
      status: 404,
      code: 'RESOURCE_NOT_FOUND',
      detail: 'Practice session was not found',
    });
  }

  const outcome =
    header.activityType === 'activity'
      ? await loadActivitySessionDetail(db, {
          studentId: authResult.identity.profileId,
          sessionSlug: slugCheck.sessionSlug,
        })
      : header.activityType === 'vocab_focus'
        ? await loadVocabSessionDetail(db, {
            studentId: authResult.identity.profileId,
            sessionSlug: slugCheck.sessionSlug,
          })
        : await loadConversationSessionDetail(db, {
            studentId: authResult.identity.profileId,
            sessionSlug: slugCheck.sessionSlug,
          });

  if (!outcome.ok) {
    return domainFailureResponse(request, outcome.failure);
  }

  return jsonResponse(request, 200, outcome.session, { etag: outcome.etag });
}
