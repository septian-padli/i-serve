import { and, desc, eq, inArray } from '../../infrastructure/database/client';
import type { DatabaseClient } from '../../infrastructure/database/client';
import {
  conversationSessions,
  practiceSessions,
} from '../../infrastructure/database/schema';

type DbReader = Pick<DatabaseClient['db'], 'select'>;

/**
 * Conversation end reasons that prove the interaction itself completed. A
 * cancelled session, an untouched `created` session, an abandoned attempt or a
 * failed interaction never qualifies; CEFR assessment is not part of this
 * signal, so a pending assessment still unlocks Catch the Point.
 */
const QUALIFYING_CONVERSATION_END_REASONS = [
  'objectives_met',
  'manual_finish',
] as const;

export interface QualifyingConversation {
  sessionId: string;
  endedAt: Date;
}

/**
 * Latest compatible completed AI Conversation for one Student and logical
 * Scenario. Compatibility is pinned content identity: the Conversation must
 * have run against the same sealed Scenario version the new attempt pins.
 */
export async function findQualifyingConversation(
  db: DbReader,
  params: {
    studentId: string;
    scenarioVersionId: string;
  },
): Promise<QualifyingConversation | null> {
  const [row] = await db
    .select({
      sessionId: practiceSessions.id,
      endedAt: practiceSessions.endedAt,
    })
    .from(practiceSessions)
    .innerJoin(
      conversationSessions,
      eq(conversationSessions.sessionId, practiceSessions.id),
    )
    .where(
      and(
        eq(practiceSessions.studentId, params.studentId),
        eq(practiceSessions.activityType, 'conversation'),
        eq(practiceSessions.interactionStatus, 'finished'),
        inArray(practiceSessions.endReason, [
          ...QUALIFYING_CONVERSATION_END_REASONS,
        ]),
        eq(practiceSessions.scenarioVersionId, params.scenarioVersionId),
      ),
    )
    .orderBy(desc(practiceSessions.endedAt), desc(practiceSessions.id))
    .limit(1);

  if (!row || row.endedAt === null) return null;
  return { sessionId: row.sessionId, endedAt: row.endedAt };
}
