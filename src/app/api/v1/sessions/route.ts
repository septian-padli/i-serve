import { createActivitySession } from '@/features/activity/activity-lifecycle';
import { createVocabSession } from '@/features/vocab-focus/vocab-lifecycle';
import {
  domainFailureResponse,
  jsonResponse,
  readJsonObjectBody,
  requireStudentIdentity,
  verifyTrustedOrigin,
} from '@/features/conversation/http';
import { createConversationSession } from '@/features/conversation/session-lifecycle';
import { listOwnHistory } from '@/features/conversation/session-read';
import { getAuthDb } from '@/infrastructure/auth/database';
import { getServerEnvironment } from '@/infrastructure/config/env';

export const dynamic = 'force-dynamic';

/** Start a new independent practice session (`createSession`). */
export async function POST(request: Request): Promise<Response> {
  const originCheck = verifyTrustedOrigin(request);
  if (!originCheck.ok) return originCheck.response;

  const authResult = await requireStudentIdentity(request);
  if (!authResult.ok) return authResult.response;

  const bodyResult = await readJsonObjectBody(request);
  if (!bodyResult.ok) return bodyResult.response;

  const rawBody = bodyResult.body;
  const activityType =
    rawBody &&
    typeof rawBody === 'object' &&
    'activityType' in rawBody &&
    typeof (rawBody as { activityType?: unknown }).activityType === 'string'
      ? (rawBody as { activityType: string }).activityType
      : null;

  const outcome =
    activityType === 'activity'
      ? await createActivitySession(getAuthDb(), {
          studentId: authResult.identity.profileId,
          creationKey: request.headers.get('idempotency-key'),
          rawBody,
        })
      : activityType === 'vocab_focus'
        ? await createVocabSession(getAuthDb(), {
            studentId: authResult.identity.profileId,
            creationKey: request.headers.get('idempotency-key'),
            rawBody,
          })
        : await createConversationSession(getAuthDb(), {
            studentId: authResult.identity.profileId,
            creationKey: request.headers.get('idempotency-key'),
            rawBody,
          });

  if (!outcome.ok) {
    return domainFailureResponse(request, outcome.failure);
  }

  return jsonResponse(request, 201, outcome.session, { etag: outcome.etag });
}

/** List own learning history with signed keyset cursor pagination (`listOwnHistory`). */
export async function GET(request: Request): Promise<Response> {
  const authResult = await requireStudentIdentity(request);
  if (!authResult.ok) return authResult.response;

  const outcome = await listOwnHistory(getAuthDb(), {
    studentId: authResult.identity.profileId,
    searchParams: new URL(request.url).searchParams,
    cursorSecret: getServerEnvironment().BETTER_AUTH_SECRET,
  });

  if (!outcome.ok) {
    return domainFailureResponse(request, outcome.failure);
  }

  return jsonResponse(request, 200, outcome.page);
}
