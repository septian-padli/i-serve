import { finishActivitySession } from '@/features/activity/activity-lifecycle';
import { finishVocabSession } from '@/features/vocab-focus/vocab-lifecycle';
import {
  domainFailureResponse,
  jsonResponse,
  parseSessionSlugParam,
  readJsonObjectBody,
  requireStudentIdentity,
  verifyTrustedOrigin,
} from '@/features/conversation/http';
import { finishOwnSession } from '@/features/conversation/session-lifecycle';
import { getTicketStore } from '@/features/conversation/ticket-service';
import { getAuthDb } from '@/infrastructure/auth/database';
import { and, eq, practiceSessions } from '@/infrastructure/database/client';
import {
  getOptionalActivityAssessmentDispatcher,
  getOptionalAssessmentDispatcher,
  getOptionalVocabAssessmentDispatcher,
} from '@/infrastructure/queue/boss';

export const dynamic = 'force-dynamic';

/** Finish valid interaction and dispatch post-session assessment (`finishSession`). */
export async function POST(
  request: Request,
  context: { params: Promise<{ sessionSlug: string }> },
): Promise<Response> {
  const originCheck = verifyTrustedOrigin(request);
  if (!originCheck.ok) return originCheck.response;

  const authResult = await requireStudentIdentity(request);
  if (!authResult.ok) return authResult.response;

  const { sessionSlug } = await context.params;
  const slugCheck = parseSessionSlugParam(sessionSlug);
  if (!slugCheck.ok) return slugCheck.response(request);

  const bodyResult = await readJsonObjectBody(request);
  if (!bodyResult.ok) return bodyResult.response;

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
      ? await finishActivitySession(db, {
          studentId: authResult.identity.profileId,
          sessionSlug: slugCheck.sessionSlug,
          ifMatchHeader: request.headers.get('if-match'),
          onFinished: getOptionalActivityAssessmentDispatcher(),
        })
      : header.activityType === 'vocab_focus'
        ? await finishVocabSession(db, {
            studentId: authResult.identity.profileId,
            sessionSlug: slugCheck.sessionSlug,
            ifMatchHeader: request.headers.get('if-match'),
            onFinished: getOptionalVocabAssessmentDispatcher(),
          })
        : await finishOwnSession(db, {
            studentId: authResult.identity.profileId,
            sessionSlug: slugCheck.sessionSlug,
            ifMatchHeader: request.headers.get('if-match'),
            rawBody: bodyResult.body,
            onFinished: getOptionalAssessmentDispatcher(),
            ticketStore: getTicketStore(),
          });

  if (!outcome.ok) {
    return domainFailureResponse(request, outcome.failure);
  }

  const headers: Record<string, string> = { etag: outcome.etag };
  if (outcome.status.pollAfterMs !== null) {
    headers['retry-after'] = String(
      Math.max(1, Math.ceil(outcome.status.pollAfterMs / 1000)),
    );
  }

  return jsonResponse(request, 202, outcome.status, headers);
}
