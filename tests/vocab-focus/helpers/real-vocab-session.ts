import type { SQL } from 'bun';
import { sessionEtag } from '../../../src/features/conversation/session-etag';
import type { SealedVocabFixture } from './sealed-vocab-fixture';

export interface DirectVocabSession {
  sessionId: string;
  slug: string;
  etag: string;
}

/**
 * Inserts a directly constructed non-synthetic Vocab session for boundary tests
 * where normal creation is intentionally blocked by the A09 policy gate.
 */
export async function createNonSyntheticVocabSession(
  sql: SQL,
  fixture: SealedVocabFixture,
  options: { studentId: string; itemCount?: number },
): Promise<DirectVocabSession> {
  const itemCount = options.itemCount ?? 2;
  const slug = `ses-${crypto.randomUUID().replaceAll('-', '')}`;
  const result = await sql.begin(async (tx) => {
    const [session] = (await tx`
      INSERT INTO app.practice_sessions (
        student_id, slug, unit_version_id, scenario_version_id,
        activity_configuration_version_id, activity_type,
        ai_configuration_version_id, creation_key, interaction_status,
        state_revision, synthetic
      )
      VALUES (
        ${options.studentId}, ${slug}, ${fixture.unitVersionId},
        ${fixture.scenarioVersionId}, ${fixture.configurationVersionId},
        'vocab_focus', ${fixture.aiConfigurationVersionId},
        ${`real-session-${crypto.randomUUID()}`}, 'created', 0, false
      )
      RETURNING id
    `) as Array<{ id: string }>;
    await tx`
      INSERT INTO app.vocab_sessions (
        session_id, configuration_version_id, target_item_count
      )
      VALUES (${session.id}, ${fixture.configurationVersionId}, ${itemCount})
    `;
    const refs = (await tx`
      SELECT id
        FROM app.vocab_references
       WHERE configuration_version_id = ${fixture.configurationVersionId}
         AND eligible = true
       ORDER BY position ASC
       LIMIT ${itemCount}
    `) as Array<{ id: string }>;
    for (let index = 0; index < refs.length; index += 1) {
      await tx`
        INSERT INTO app.vocab_session_items (
          session_id, configuration_version_id, reference_id, position, status
        )
        VALUES (
          ${session.id}, ${fixture.configurationVersionId}, ${refs[index].id},
          ${index + 1}, 'pending'
        )
      `;
    }
    return { sessionId: session.id, slug };
  });
  return {
    sessionId: result.sessionId,
    slug: result.slug,
    etag: sessionEtag(result.sessionId, 0),
  };
}

/**
 * Seeds historical assessed attempts directly for a non-synthetic session so a
 * worker withholding regression can exercise legacy/mock evidence without
 * bypassing the live submission policy gate.
 */
export async function seedLegacyAssessedAttempts(
  sql: SQL,
  sessionId: string,
  score = '90',
): Promise<void> {
  await sql.begin(async (tx) => {
    const items = (await tx`
      SELECT id
        FROM app.vocab_session_items
       WHERE session_id = ${sessionId}
       ORDER BY position ASC
    `) as Array<{ id: string }>;
    for (const item of items) {
      const [attempt] = (await tx`
        INSERT INTO app.vocab_item_attempts (
          item_id, submission_key, submission_no, academic_attempt_no,
          status, item_score, meets_threshold, feedback, submitted_at, assessed_at
        )
        VALUES (
          ${item.id}, ${`legacy-real-${crypto.randomUUID()}`}, 1, 1,
          'assessed', ${score}, true, 'Legacy mock evidence', now(), now()
        )
        RETURNING id
      `) as Array<{ id: string }>;
      await tx`
        UPDATE app.vocab_session_items
           SET status = 'passed',
               selected_attempt_id = ${attempt.id},
               resolved_at = now()
         WHERE id = ${item.id}
      `;
    }
  });
}
