import type { SQL } from 'bun';
import { createConversationActivity } from '../../database/helpers';

export interface ConversationSessionFixture {
  sessionId: string;
  slug: string;
}

/**
 * Creates a Conversation session row pinned to the supplied sealed scenario
 * versions so prerequisite tests can vary the completion state.
 */
export async function createConversationSessionFixture(
  sql: SQL,
  options: {
    studentProfileId: string;
    unitVersionId: string;
    scenarioVersionId: string;
    scenarioId: string;
    interactionStatus?: string;
    endReason?: string | null;
    startedAt?: Date | null;
    endedAt?: Date | null;
    withConversationSubtype?: boolean;
  },
): Promise<ConversationSessionFixture> {
  const interactionStatus = options.interactionStatus ?? 'finished';
  const endReason =
    options.endReason === undefined ? 'objectives_met' : options.endReason;
  const startedAt =
    options.startedAt === undefined
      ? new Date(Date.now() - 60_000)
      : options.startedAt;
  const endedAt = options.endedAt === undefined ? new Date() : options.endedAt;

  const [existing] = await sql`
    SELECT v.id, v.ai_configuration_version_id
      FROM app.activity_configurations c
      JOIN app.activity_configuration_versions v
        ON v.configuration_id = c.id
     WHERE c.scenario_id = ${options.scenarioId}
       AND c.activity_type = 'conversation'
     ORDER BY v.version_no DESC
     LIMIT 1
  `;
  const conversation = existing
    ? {
        versionId: existing.id as string,
        aiConfigurationVersionId:
          existing.ai_configuration_version_id as string,
      }
    : await createConversationActivity(sql, options.scenarioId);
  const [provenance] = await sql`
    SELECT 1 AS present
      FROM app.synthetic_provenance sp
      JOIN app.ai_configuration_versions aiv
        ON aiv.id = sp.ai_configuration_version_id
       AND aiv.rubric_version_id = sp.rubric_version_id
     WHERE sp.activity_type = 'conversation'
       AND sp.unit_version_id = ${options.unitVersionId}
       AND sp.scenario_version_id = ${options.scenarioVersionId}
       AND sp.configuration_version_id = ${conversation.versionId}
       AND sp.ai_configuration_version_id = ${conversation.aiConfigurationVersionId}
  `;
  const synthetic = Boolean(provenance);
  const slug = `ses-${crypto.randomUUID().replaceAll('-', '').slice(0, 24)}`;
  const createdAt = new Date(
    Math.min(
      startedAt?.getTime() ?? Date.now(),
      endedAt?.getTime() ?? Date.now(),
    ),
  );
  const session = await sql.begin(async (tx) => {
    const [created] = await tx`
    INSERT INTO app.practice_sessions (
      student_id, slug, unit_version_id, scenario_version_id,
      activity_configuration_version_id, activity_type,
      ai_configuration_version_id, creation_key, interaction_status,
      end_reason, started_at, ended_at, last_activity_at, created_at, updated_at,
      synthetic
    )
    VALUES (
      ${options.studentProfileId}, ${slug}, ${options.unitVersionId},
      ${options.scenarioVersionId}, ${conversation.versionId}, 'conversation',
      ${conversation.aiConfigurationVersionId},
      ${`conv-${crypto.randomUUID()}`},
      ${interactionStatus}, ${endReason}, ${startedAt}, ${endedAt},
      ${endedAt ?? startedAt}, ${createdAt}, ${createdAt}, ${synthetic}
    )
    RETURNING id
  `;
    if (options.withConversationSubtype !== false) {
      await tx`
        INSERT INTO app.conversation_sessions (session_id)
        VALUES (${created.id})
      `;
    }
    return { id: created.id as string };
  });
  return { sessionId: session.id, slug };
}
