import { SQL } from 'bun';
import { runMigrations } from '../../scripts/database/migrate';
import { assertIsolatedTestDatabase } from '../../scripts/database/guard';
import { computeTtsSourceDigest } from '../../src/infrastructure/ai/tts/mock-tts-generator';

let randomCounter = 0;
const randomSuffix = () =>
  `${Date.now().toString(36)}${(randomCounter++).toString(36)}${Math.random()
    .toString(36)
    .slice(2, 8)}`;

export function databaseUrl(): string {
  const url = process.env.TEST_DATABASE_URL;
  if (!url) {
    throw new Error('TEST_DATABASE_URL is required for database tests');
  }
  assertIsolatedTestDatabase(url, process.env.DATABASE_URL);
  return url;
}

/** Canonical opaque UserSlug: `usr-` plus 128-bit random token. */
export const newUserSlug = () =>
  `usr-${crypto.randomUUID().replaceAll('-', '')}`;

/** Canonical opaque SessionSlug: `ses-` plus 128-bit random token. */
export const newSessionSlug = () =>
  `ses-${crypto.randomUUID().replaceAll('-', '')}`;

export function createSql(): SQL {
  return new SQL(databaseUrl(), { max: 2 });
}

/** Drops managed schemas and applies every migration once. */
export async function resetAndMigrate(sql: SQL): Promise<void> {
  await sql`DROP SCHEMA IF EXISTS app CASCADE`;
  await sql`DROP SCHEMA IF EXISTS drizzle CASCADE`;
  await sql`DROP SCHEMA IF EXISTS pgboss CASCADE`;
  await runMigrations(databaseUrl());
}

export async function createProfile(
  sql: SQL,
  role: 'student' | 'lecturer' = 'student',
): Promise<{ profileId: string; authUserId: string }> {
  const suffix = randomSuffix();
  const authUserId = `auth_${suffix}`;
  await sql`
    INSERT INTO app.users ("id", "name", "email", "emailVerified", "createdAt", "updatedAt")
    VALUES (${authUserId}, ${`Synthetic ${role}`}, ${`${suffix}@example.test`}, true, now(), now())
  `;
  const [profile] = await sql`
    INSERT INTO app.user_profiles (auth_user_id, slug, role, status)
    VALUES (${authUserId}, ${newUserSlug()}, ${role}, 'active')
    RETURNING id
  `;
  return { profileId: profile.id, authUserId };
}

export async function createSealedUnit(
  sql: SQL,
  slug = `unit-${randomSuffix()}`,
): Promise<{ unitId: string; unitVersionId: string }> {
  const [unit] = await sql`
    INSERT INTO app.learning_units (slug) VALUES (${slug}) RETURNING id
  `;
  const [version] = await sql`
    INSERT INTO app.learning_unit_versions
      (unit_id, version_no, sealed_at, title, objectives, materials)
    VALUES (
      ${unit.id}, 1, now(), 'Synthetic sealed unit',
      ${[{ key: 'u1', text: 'Understand the synthetic request.' }]}::jsonb,
      ${{ schemaVersion: 1, type: 'doc', content: [] }}::jsonb
    )
    RETURNING id
  `;
  return { unitId: unit.id, unitVersionId: version.id };
}

export async function createSealedScenario(
  sql: SQL,
  unitId: string,
  slug = `scenario-${randomSuffix()}`,
): Promise<{ scenarioId: string; scenarioVersionId: string }> {
  const [scenario] = await sql`
    INSERT INTO app.scenarios (unit_id, slug) VALUES (${unitId}, ${slug}) RETURNING id
  `;
  const [version] = await sql`
    INSERT INTO app.scenario_versions
      (scenario_id, version_no, sealed_at, title, objectives, context)
    VALUES (
      ${scenario.id}, 1, now(), 'Synthetic sealed scenario',
      ${[{ key: 's1', text: 'Handle the synthetic scenario.' }]}::jsonb,
      ${{ schemaVersion: 1, roles: { student: 'waiter', guest: 'synthetic guest' } }}::jsonb
    )
    RETURNING id
  `;
  return { scenarioId: scenario.id, scenarioVersionId: version.id };
}

export async function createSealedAiBundle(
  sql: SQL,
  activityType: 'conversation' | 'activity' | 'vocab_focus',
  suffix = randomSuffix(),
): Promise<{ rubricVersionId: string; aiConfigurationVersionId: string }> {
  const [rubric] = await sql`
    INSERT INTO app.rubric_versions
      (activity_type, rubric_key, version_no, label, sealed_at)
    VALUES (${activityType}, ${`synthetic-${activityType}-rubric-${suffix}`}, 1,
            '[SYNTHETIC] Rubric fixture', NULL)
    RETURNING id
  `;
  await sql`
    INSERT INTO app.rubric_criteria
      (rubric_version_id, criterion_key, label, position, required, rating_min, rating_max, rating_step, weight)
    VALUES (${rubric.id}, 'delivery', 'Delivery', 1, true, 1, 6, 1, 1)
  `;
  await sql`
    UPDATE app.rubric_versions SET sealed_at = now() WHERE id = ${rubric.id}
  `;
  const digest = new Bun.CryptoHasher('sha256')
    .update(`bundle-${suffix}`)
    .digest('hex');
  const [ai] = await sql`
    INSERT INTO app.ai_configuration_versions
      (activity_type, configuration_key, version_no, rubric_version_id,
       capabilities, config_digest, sealed_at)
    VALUES (${activityType}, ${`synthetic-${activityType}-bundle-${suffix}`}, 1, ${rubric.id},
            ${{ schemaVersion: 1, note: 'synthetic, no provider binding' }}::jsonb,
            ${digest}, now())
    RETURNING id
  `;
  return { rubricVersionId: rubric.id, aiConfigurationVersionId: ai.id };
}

export async function createConversationActivity(
  sql: SQL,
  scenarioId: string,
): Promise<{
  activityId: string;
  versionId: string;
  aiConfigurationVersionId: string;
}> {
  const ai = await createSealedAiBundle(sql, 'conversation');
  const [activity] = await sql`
    INSERT INTO app.activity_configurations (scenario_id, activity_type)
    VALUES (${scenarioId}, 'conversation') RETURNING id
  `;
  const [version] = await sql`
    INSERT INTO app.activity_configuration_versions
      (configuration_id, version_no, activity_type, ai_configuration_version_id)
    VALUES (${activity.id}, 1, 'conversation', ${ai.aiConfigurationVersionId})
    RETURNING id
  `;
  await sql`
    INSERT INTO app.conversation_configurations
      (configuration_version_id, initiator, guest_profile, student_role)
    VALUES (${version.id}, 'ai', ${{ name: '[SYNTHETIC] Guest' }}::jsonb, 'waiter')
  `;
  await sql`
    UPDATE app.activity_configuration_versions SET sealed_at = now() WHERE id = ${version.id}
  `;
  await sql`
    UPDATE app.activity_configurations
       SET published_version_id = ${version.id}, enabled = true
     WHERE id = ${activity.id}
  `;
  return {
    activityId: activity.id,
    versionId: version.id,
    aiConfigurationVersionId: ai.aiConfigurationVersionId,
  };
}

export async function createReadyAudioAsset(
  sql: SQL,
  lecturerProfileId: string,
  aiConfigurationVersionId: string,
  sourceText = 'Synthetic question?',
): Promise<string> {
  const digest = new Bun.CryptoHasher('sha256')
    .update(`audio-${randomSuffix()}`)
    .digest('hex');
  const sourceDigest = computeTtsSourceDigest({
    text: sourceText,
    kind: 'activity_question_audio',
  });
  const [asset] = await sql`
    INSERT INTO app.learning_assets
      (object_key, kind, content_type, byte_size, sha256, state, verified_at,
       source_digest, ai_configuration_version_id, generation_metadata,
       reviewed_at, reviewed_by)
    VALUES (
      ${`synthetic/${randomSuffix()}.mp3`}, 'activity_question_audio', 'audio/mpeg',
      128000, ${digest}, 'ready', now(), ${sourceDigest}, ${aiConfigurationVersionId},
      ${{ provider: 'synthetic', voice: 'synthetic' }}::jsonb, now(), ${lecturerProfileId}
    )
    RETURNING id
  `;
  return asset.id;
}

export async function createSealedActivity(
  sql: SQL,
  scenarioId: string,
  lecturerProfileId: string,
  options: { questions?: number; seal?: boolean } = {},
): Promise<{ activityId: string; versionId: string; questionIds: string[] }> {
  const questions = options.questions ?? 5;
  const ai = await createSealedAiBundle(sql, 'activity');
  const [activity] = await sql`
    INSERT INTO app.activity_configurations (scenario_id, activity_type)
    VALUES (${scenarioId}, 'activity') RETURNING id
  `;
  const [version] = await sql`
    INSERT INTO app.activity_configuration_versions
      (configuration_id, version_no, activity_type, ai_configuration_version_id)
    VALUES (${activity.id}, 1, 'activity', ${ai.aiConfigurationVersionId})
    RETURNING id
  `;
  await sql`
    INSERT INTO app.spoken_activity_configurations (configuration_version_id)
    VALUES (${version.id})
  `;
  const questionIds: string[] = [];
  for (let position = 1; position <= questions; position += 1) {
    const questionText = `Synthetic question ${position}?`;
    const assetId = await createReadyAudioAsset(
      sql,
      lecturerProfileId,
      ai.aiConfigurationVersionId,
      questionText,
    );
    const [question] = await sql`
      INSERT INTO app.activity_questions
        (configuration_version_id, question_text, reference_answer,
         expected_points, position, audio_asset_id)
      VALUES (${version.id}, ${questionText},
              'Synthetic reference answer.',
              ${['synthetic']}::jsonb, ${position}, ${assetId})
      RETURNING id
    `;
    questionIds.push(question.id);
  }

  if (options.seal === false) {
    return { activityId: activity.id, versionId: version.id, questionIds };
  }

  await sql`
    UPDATE app.activity_configuration_versions SET sealed_at = now() WHERE id = ${version.id}
  `;
  await sql`
    UPDATE app.activity_configurations
       SET published_version_id = ${version.id}, enabled = true
     WHERE id = ${activity.id}
  `;
  return { activityId: activity.id, versionId: version.id, questionIds };
}

export async function createConversationSession(
  sql: SQL,
  fixture: {
    studentId: string;
    unitVersionId: string;
    scenarioVersionId: string;
    activityConfigurationVersionId: string;
    aiConfigurationVersionId: string;
  },
  slug = newSessionSlug(),
): Promise<string> {
  return sql.begin(async (tx) => {
    const [session] = await tx`
      INSERT INTO app.practice_sessions
        (student_id, slug, unit_version_id, scenario_version_id,
         activity_configuration_version_id, activity_type,
         ai_configuration_version_id, creation_key)
      VALUES (
        ${fixture.studentId}, ${slug}, ${fixture.unitVersionId},
        ${fixture.scenarioVersionId}, ${fixture.activityConfigurationVersionId},
        'conversation', ${fixture.aiConfigurationVersionId},
        ${`create-${randomSuffix()}`}
      )
      RETURNING id
    `;
    await tx`
      INSERT INTO app.conversation_sessions (session_id) VALUES (${session.id})
    `;
    return session.id;
  });
}

export { randomSuffix };
