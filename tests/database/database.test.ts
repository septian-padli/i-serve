import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import type { SQL } from 'bun';
import { getConstructionPlans, fromBunSql } from 'pg-boss';
import { getSchema } from 'better-auth/db';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import { eq } from 'drizzle-orm';
import { readMigrationFiles } from 'drizzle-orm/migrator';
import { resolve } from 'node:path';
import { createDatabaseClient } from '../../src/infrastructure/database/client';
import {
  learningUnitVersions,
  learningUnits,
} from '../../src/infrastructure/database/schema';
import {
  assertIsolatedTestDatabase,
  isTestDatabaseName,
} from '../../scripts/database/guard';
import {
  createConversationActivity,
  createConversationSession,
  createProfile,
  createSealedActivity,
  createSealedAiBundle,
  createSealedScenario,
  createSealedUnit,
  createSql,
  databaseUrl,
  newSessionSlug,
  newUserSlug,
  randomSuffix,
  resetAndMigrate,
} from './helpers';

const EXPECTED_TABLES = [
  'accounts',
  'activity_answers',
  'activity_configuration_versions',
  'activity_configurations',
  'activity_questions',
  'activity_session_questions',
  'activity_sessions',
  'activity_statistics',
  'ai_configuration_versions',
  'ai_usage_records',
  'assessment_dimension_results',
  'assessment_results',
  'conversation_configurations',
  'conversation_sessions',
  'learning_asset_links',
  'learning_assets',
  'learning_unit_versions',
  'learning_units',
  'lecturer_invitations',
  'practice_sessions',
  'rubric_criteria',
  'rubric_versions',
  'scenario_statistics',
  'scenario_versions',
  'scenarios',
  'sessions',
  'speech_assessments',
  'spoken_activity_configurations',
  'student_activity_statistics',
  'student_statistics',
  'student_unit_statistics',
  'temporary_evidence_refs',
  'unit_statistics',
  'user_profiles',
  'users',
  'verifications',
  'vocab_configurations',
  'vocab_item_attempts',
  'vocab_references',
  'vocab_session_items',
  'vocab_sessions',
  'ws_connection_tickets',
];

let sql: SQL;
let studentId: string;
let lecturerId: string;

const rejected = async (promise: Promise<unknown>) => {
  try {
    await promise;
  } catch (error) {
    return error as Error;
  }
  throw new Error('expected the statement to be rejected');
};

beforeAll(async () => {
  sql = createSql();
  await resetAndMigrate(sql);
  const student = await createProfile(sql, 'student');
  const lecturer = await createProfile(sql, 'lecturer');
  studentId = student.profileId;
  lecturerId = lecturer.profileId;
});

afterAll(async () => {
  await sql.close();
});

const conversationFixture = async () => {
  const unit = await createSealedUnit(sql);
  const scenario = await createSealedScenario(sql, unit.unitId);
  const activity = await createConversationActivity(sql, scenario.scenarioId);
  return {
    ...unit,
    ...scenario,
    activityConfigurationVersionId: activity.versionId,
    aiConfigurationVersionId: activity.aiConfigurationVersionId,
    activityId: activity.activityId,
  };
};

describe('migration and catalog', () => {
  test('applies 42 application tables plus the managed auth core', async () => {
    const rows = await sql`
      SELECT table_name FROM information_schema.tables
       WHERE table_schema = 'app' ORDER BY table_name
    `;
    const names = rows.map((row: { table_name: string }) => row.table_name);
    expect(names).toEqual(EXPECTED_TABLES);
    expect(names).toHaveLength(42);
  });

  test('replaying migrations is a no-op', async () => {
    await resetAndMigrate(sql);
    const rows = await sql`
      SELECT count(*)::int AS applied FROM drizzle.__drizzle_migrations
    `;
    const expected = readMigrationFiles({
      migrationsFolder: resolve(import.meta.dir, '../../drizzle'),
    }).length;
    expect(rows[0].applied).toBe(expected);
    const student = await createProfile(sql, 'student');
    studentId = student.profileId;
    const lecturer = await createProfile(sql, 'lecturer');
    lecturerId = lecturer.profileId;
  });

  test('every application table has a primary key', async () => {
    const rows = await sql`
      SELECT c.relname AS table_name
        FROM pg_class c
        JOIN pg_namespace n ON n.oid = c.relnamespace
       WHERE n.nspname = 'app' AND c.relkind = 'r'
         AND NOT EXISTS (
           SELECT 1 FROM pg_index i
            WHERE i.indrelid = c.oid AND i.indisprimary
         )
    `;
    expect(rows).toEqual([]);
  });

  test('application uuid ids default to uuidv7 and reject v4', async () => {
    const columns = await sql`
      SELECT table_name, column_name, column_default
        FROM information_schema.columns
       WHERE table_schema = 'app' AND column_name = 'id' AND data_type = 'uuid'
    `;
    expect(columns.length).toBeGreaterThan(25);
    for (const column of columns) {
      expect(column.column_default).toContain('uuidv7()');
    }

    const [inserted] = await sql`
      INSERT INTO app.learning_units (slug)
      VALUES (${`v7-${randomSuffix()}`})
      RETURNING id::text AS id
    `;
    expect(inserted.id).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
    );

    const v4 = crypto.randomUUID();
    const error = await rejected(sql`
      INSERT INTO app.learning_units (id, slug) VALUES (${v4}, ${`v4-${randomSuffix()}`})
    `);
    expect(error.message).toContain('uuidv7');
  });

  test('declares composite foreign keys, partial indexes and guards', async () => {
    const fks = await sql`
      SELECT conname, confdeltype, confupdtype
        FROM pg_constraint c
        JOIN pg_class t ON t.oid = c.conrelid
        JOIN pg_namespace n ON n.oid = t.relnamespace
       WHERE n.nspname = 'app' AND c.contype = 'f'
    `;
    const byName = new Map(
      fks.map(
        (fk: { conname: string; confdeltype: string; confupdtype: string }) => [
          fk.conname,
          fk,
        ],
      ),
    );
    expect(byName.get('practice_sessions_config_type_fk')).toMatchObject({
      confdeltype: 'r',
      confupdtype: 'r',
    });
    expect(
      byName.get('activity_session_questions_session_config_fk'),
    ).toMatchObject({
      confdeltype: 'c',
      confupdtype: 'r',
    });
    expect(byName.get('accounts_user_id_fk')).toMatchObject({
      confdeltype: 'c',
      confupdtype: 'r',
    });
    expect(byName.get('ai_usage_records_asset_fk')).toMatchObject({
      confdeltype: 'n',
      confupdtype: 'r',
    });
    expect(byName.has('learning_units_published_version_fk')).toBe(true);
    expect(byName.has('vocab_session_items_selected_attempt_fk')).toBe(true);
    expect(fks.length).toBeGreaterThanOrEqual(77);

    const indexes = await sql`
      SELECT indexname FROM pg_indexes WHERE schemaname = 'app'
    `;
    const indexNames = indexes.map(
      (row: { indexname: string }) => row.indexname,
    );
    expect(indexNames).toContain('learning_unit_versions_one_draft_idx');
    expect(indexNames).toContain('activity_answers_one_accepted_idx');
    expect(indexNames).toContain('speech_assessments_answer_valid_key');

    const triggers = await sql`
      SELECT tgname FROM pg_trigger g
        JOIN pg_class t ON t.oid = g.tgrelid
        JOIN pg_namespace n ON n.oid = t.relnamespace
       WHERE n.nspname = 'app' AND NOT g.tgisinternal
    `;
    const triggerNames = triggers.map((row: { tgname: string }) => row.tgname);
    for (const name of [
      'practice_sessions_subtype',
      'activity_configuration_versions_seal_type',
      'learning_unit_versions_sealed',
      'assessment_results_guard',
      'practice_sessions_closure',
    ]) {
      expect(triggerNames).toContain(name);
    }
  });

  test('managed auth tables match better-auth 1.7.30 generation', async () => {
    const generated = getSchema({
      secret: 'x'.repeat(32),
      baseURL: 'http://localhost:3000',
      appName: 'i-serve',
      database: drizzleAdapter({} as never, {
        provider: 'pg',
        usePlural: true,
      }),
      emailAndPassword: { enabled: true },
    });
    const tables: Record<string, string> = {
      user: 'users',
      account: 'accounts',
      session: 'sessions',
      verification: 'verifications',
    };

    for (const [model, table] of Object.entries(tables)) {
      const fields = generated[model].fields;
      const actual = await sql`
        SELECT column_name, data_type, is_nullable, column_default
          FROM information_schema.columns
         WHERE table_schema = 'app' AND table_name = ${table}
         ORDER BY column_name
      `;
      const expectedNames = [
        'id',
        ...Object.entries(fields).map(([key, field]) => field.fieldName ?? key),
      ].sort();
      expect(
        actual.map((row: { column_name: string }) => row.column_name),
      ).toEqual(expectedNames);

      const byName = new Map(
        actual.map((row: { column_name: string }) => [row.column_name, row]),
      );
      for (const [key, field] of Object.entries(fields)) {
        const column = byName.get(field.fieldName ?? key) as {
          data_type: string;
          is_nullable: string;
          column_default: string | null;
        };
        const expectedType =
          field.type === 'string'
            ? 'text'
            : field.type === 'boolean'
              ? 'boolean'
              : 'timestamp with time zone';
        expect(column.data_type).toBe(expectedType);
        expect(column.is_nullable).toBe(
          field.required === false ? 'YES' : 'NO',
        );
        if (field.defaultValue === false) {
          expect(column.column_default).toContain('false');
        }
      }
    }

    const fk = await sql`
      SELECT c.confdeltype
        FROM pg_constraint c
        JOIN pg_class t ON t.oid = c.conrelid
        JOIN pg_namespace n ON n.oid = t.relnamespace
       WHERE n.nspname = 'app' AND c.conname = 'accounts_user_id_fk'
    `;
    expect(fk[0].confdeltype).toBe('c');
  });

  test('pg-boss 12.41 keeps its own managed schema', () => {
    expect(typeof fromBunSql).toBe('function');
    const plans = getConstructionPlans('pgboss');
    expect(plans).toContain('pgboss');
    expect(plans).not.toContain('CREATE SCHEMA IF NOT EXISTS "app"');
  });
});

describe('content constraints', () => {
  test('rejects duplicate, reserved and malformed slugs', async () => {
    const slug = `dup-${randomSuffix()}`;
    await sql`INSERT INTO app.learning_units (slug) VALUES (${slug})`;
    expect(
      await rejected(
        sql`INSERT INTO app.learning_units (slug) VALUES (${slug})`,
      ),
    ).toBeInstanceOf(Error);
    expect(
      await rejected(
        sql`INSERT INTO app.learning_units (slug) VALUES ('create')`,
      ),
    ).toBeInstanceOf(Error);
    expect(
      await rejected(
        sql`INSERT INTO app.learning_units (slug) VALUES ('Invalid Slug')`,
      ),
    ).toBeInstanceOf(Error);
  });

  test('allows one draft version and rejects a second', async () => {
    const [unit] = await sql`
      INSERT INTO app.learning_units (slug) VALUES (${`draft-${randomSuffix()}`}) RETURNING id
    `;
    await sql`
      INSERT INTO app.learning_unit_versions (unit_id, version_no, title, materials)
      VALUES (${unit.id}, 1, 'Draft one', ${{ schemaVersion: 1 }}::jsonb)
    `;
    expect(
      await rejected(sql`
        INSERT INTO app.learning_unit_versions (unit_id, version_no, title, materials)
        VALUES (${unit.id}, 2, 'Draft two', ${{ schemaVersion: 1 }}::jsonb)
      `),
    ).toBeInstanceOf(Error);
  });

  test('publication requires a sealed same-identity version', async () => {
    const [unit] = await sql`
      INSERT INTO app.learning_units (slug) VALUES (${`publish-${randomSuffix()}`}) RETURNING id
    `;
    const [draft] = await sql`
      INSERT INTO app.learning_unit_versions (unit_id, version_no, title, materials)
      VALUES (${unit.id}, 1, 'Draft', ${{ schemaVersion: 1 }}::jsonb)
      RETURNING id
    `;
    expect(
      await rejected(sql`
        UPDATE app.learning_units SET published_version_id = ${draft.id} WHERE id = ${unit.id}
      `),
    ).toBeInstanceOf(Error);
  });

  test('sealed versions and their children are immutable', async () => {
    await resetAndMigrate(sql);
    const student = await createProfile(sql, 'student');
    studentId = student.profileId;
    const lecturer = await createProfile(sql, 'lecturer');
    lecturerId = lecturer.profileId;

    const unit = await createSealedUnit(sql);
    expect(
      await rejected(sql`
        UPDATE app.learning_unit_versions SET title = 'Changed' WHERE id = ${unit.unitVersionId}
      `),
    ).toBeInstanceOf(Error);
    expect(
      await rejected(
        sql`DELETE FROM app.learning_unit_versions WHERE id = ${unit.unitVersionId}`,
      ),
    ).toBeInstanceOf(Error);

    const scenario = await createSealedScenario(sql, unit.unitId);
    const activity = await createSealedActivity(
      sql,
      scenario.scenarioId,
      lecturerId,
    );
    expect(
      await rejected(sql`
        INSERT INTO app.activity_questions
          (configuration_version_id, question_text, position)
        VALUES (${activity.versionId}, 'Late question?', 6)
      `),
    ).toBeInstanceOf(Error);
  });

  test('activity cannot seal or publish below five reviewed questions', async () => {
    const unit = await createSealedUnit(sql);
    const scenario = await createSealedScenario(sql, unit.unitId);
    expect(
      await rejected(
        createSealedActivity(sql, scenario.scenarioId, lecturerId, {
          questions: 4,
        }),
      ),
    ).toBeInstanceOf(Error);
  });

  test('exactly one matching subtype is required at seal', async () => {
    const unit = await createSealedUnit(sql);
    const scenario = await createSealedScenario(sql, unit.unitId);
    const ai = await createSealedAiBundle(sql, 'conversation');
    const [activity] = await sql`
      INSERT INTO app.activity_configurations (scenario_id, activity_type)
      VALUES (${scenario.scenarioId}, 'conversation') RETURNING id
    `;
    const [version] = await sql`
      INSERT INTO app.activity_configuration_versions
        (configuration_id, version_no, activity_type, ai_configuration_version_id)
      VALUES (${activity.id}, 1, 'conversation', ${ai.aiConfigurationVersionId})
      RETURNING id
    `;
    expect(
      await rejected(sql`
        UPDATE app.activity_configuration_versions SET sealed_at = now() WHERE id = ${version.id}
      `),
    ).toBeInstanceOf(Error);
  });

  test('publication pointer rejects a version from another identity', async () => {
    const unit = await createSealedUnit(sql);
    const other = await createSealedUnit(sql);
    const [otherScenario] = await sql`
      INSERT INTO app.scenarios (unit_id, slug) VALUES (${other.unitId}, ${`foreign-${randomSuffix()}`})
      RETURNING id
    `;
    const [foreignVersion] = await sql`
      INSERT INTO app.scenario_versions
        (scenario_id, version_no, sealed_at, title, objectives, context)
      VALUES (${otherScenario.id}, 1, now(), 'Foreign', '[]'::jsonb, '{}'::jsonb)
      RETURNING id
    `;
    const [scenario] = await sql`
      INSERT INTO app.scenarios (unit_id, slug) VALUES (${unit.unitId}, ${`target-${randomSuffix()}`})
      RETURNING id
    `;
    expect(
      await rejected(sql`
        UPDATE app.scenarios SET published_version_id = ${foreignVersion.id} WHERE id = ${scenario.id}
      `),
    ).toBeInstanceOf(Error);
  });
});

describe('publication insert coverage', () => {
  test('direct insert cannot set a publication pointer', async () => {
    const unitError = await rejected(sql`
      INSERT INTO app.learning_units (slug, published_version_id, slug_locked_at)
      VALUES (${`insert-${randomSuffix()}`}, ${crypto.randomUUID()}, now())
    `);
    expect(unitError.message).toContain('cannot be set on insert');

    const unit = await createSealedUnit(sql);
    const scenarioError = await rejected(sql`
      INSERT INTO app.scenarios (unit_id, slug, published_version_id, slug_locked_at)
      VALUES (${unit.unitId}, ${`insert-${randomSuffix()}`}, ${crypto.randomUUID()}, now())
    `);
    expect(scenarioError.message).toContain('cannot be set on insert');

    const scenario = await createSealedScenario(sql, unit.unitId);
    const activityError = await rejected(sql`
      INSERT INTO app.activity_configurations
        (scenario_id, activity_type, enabled, published_version_id)
      VALUES (${scenario.scenarioId}, 'conversation', false, ${crypto.randomUUID()})
    `);
    expect(activityError.message).toContain('cannot be set on insert');
  });

  test('sealed subtype and parent identity are immutable', async () => {
    const unit = await createSealedUnit(sql);
    const scenario = await createSealedScenario(sql, unit.unitId);
    const activity = await createConversationActivity(sql, scenario.scenarioId);

    expect(
      await rejected(sql`
        UPDATE app.conversation_configurations
           SET initiator = 'student'
         WHERE configuration_version_id = ${activity.versionId}
      `),
    ).toBeInstanceOf(Error);

    expect(
      await rejected(sql`
        UPDATE app.activity_configuration_versions
           SET activity_type = 'activity'
         WHERE id = ${activity.versionId}
      `),
    ).toBeInstanceOf(Error);

    expect(
      await rejected(sql`
        UPDATE app.activity_configuration_versions
           SET ai_configuration_version_id = NULL
         WHERE id = ${activity.versionId}
      `),
    ).toBeInstanceOf(Error);
  });

  test('sealed activity version inserted without subtype fails at commit', async () => {
    const unit = await createSealedUnit(sql);
    const scenario = await createSealedScenario(sql, unit.unitId);
    const ai = await createSealedAiBundle(sql, 'conversation');
    const [activity] = await sql`
      INSERT INTO app.activity_configurations (scenario_id, activity_type)
      VALUES (${scenario.scenarioId}, 'conversation') RETURNING id
    `;
    const error = await rejected(sql`
      INSERT INTO app.activity_configuration_versions
        (configuration_id, version_no, sealed_at, activity_type, ai_configuration_version_id)
      VALUES (${activity.id}, 1, now(), 'conversation', ${ai.aiConfigurationVersionId})
    `);
    expect(error.message).toMatch(/matching subtype/);

    const rows = await sql`
      SELECT 1 FROM app.activity_configuration_versions
       WHERE configuration_id = ${activity.id}
    `;
    expect(rows).toHaveLength(0);
  });

  test('children cannot be added after a sealed direct insert', async () => {
    const unit = await createSealedUnit(sql);
    const scenario = await createSealedScenario(sql, unit.unitId);
    const ai = await createSealedAiBundle(sql, 'conversation');
    const [activity] = await sql`
      INSERT INTO app.activity_configurations (scenario_id, activity_type)
      VALUES (${scenario.scenarioId}, 'conversation') RETURNING id
    `;
    const error = await rejected(
      sql.begin(async (tx) => {
        const [version] = await tx`
          INSERT INTO app.activity_configuration_versions
            (configuration_id, version_no, sealed_at, activity_type, ai_configuration_version_id)
          VALUES (${activity.id}, 1, now(), 'conversation', ${ai.aiConfigurationVersionId})
          RETURNING id
        `;
        await tx`
          INSERT INTO app.conversation_configurations
            (configuration_version_id, initiator, guest_profile, student_role)
          VALUES (${version.id}, 'ai', ${{ name: '[SYNTHETIC] Guest' }}::jsonb, 'waiter')
        `;
      }),
    );
    expect(error).toBeInstanceOf(Error);
  });
});

describe('practice session integrity', () => {
  test('a practice session requires exactly one matching subtype', async () => {
    const fixture = await conversationFixture();
    const error = await rejected(sql`
      INSERT INTO app.practice_sessions
        (student_id, slug, unit_version_id, scenario_version_id,
         activity_configuration_version_id, activity_type,
         ai_configuration_version_id, creation_key)
      VALUES (
        ${studentId}, ${newSessionSlug()}, ${fixture.unitVersionId},
        ${fixture.scenarioVersionId}, ${fixture.activityConfigurationVersionId},
        'conversation', ${fixture.aiConfigurationVersionId}, ${`create-${randomSuffix()}`}
      )
    `);
    expect(error.message).toContain('conversation subtype');
  });

  test('pinned version and activity type must agree', async () => {
    const fixture = await conversationFixture();
    const unit = await createSealedUnit(sql);
    const scenario = await createSealedScenario(sql, unit.unitId);
    const activity = await createSealedActivity(
      sql,
      scenario.scenarioId,
      lecturerId,
    );
    const [config] = await sql`
      SELECT ai_configuration_version_id
        FROM app.activity_configuration_versions WHERE id = ${activity.versionId}
    `;
    expect(
      await rejected(sql`
        INSERT INTO app.practice_sessions
          (student_id, slug, unit_version_id, scenario_version_id,
           activity_configuration_version_id, activity_type,
           ai_configuration_version_id, creation_key)
        VALUES (
          ${studentId}, ${newSessionSlug()}, ${fixture.unitVersionId},
          ${fixture.scenarioVersionId}, ${activity.versionId}, 'conversation',
          ${config.ai_configuration_version_id}, ${`create-${randomSuffix()}`}
        )
      `),
    ).toBeInstanceOf(Error);
  });

  test('session content closure rejects a foreign unit version', async () => {
    const fixture = await conversationFixture();
    const otherUnit = await createSealedUnit(sql);
    const error = await rejected(sql`
      INSERT INTO app.practice_sessions
        (student_id, slug, unit_version_id, scenario_version_id,
         activity_configuration_version_id, activity_type,
         ai_configuration_version_id, creation_key)
      VALUES (
        ${studentId}, ${newSessionSlug()}, ${otherUnit.unitVersionId},
        ${fixture.scenarioVersionId}, ${fixture.activityConfigurationVersionId},
        'conversation', ${fixture.aiConfigurationVersionId}, ${`create-${randomSuffix()}`}
      )
    `);
    expect(error.message).toContain('different units');
  });

  test('activity activation and finish require five slots and accepted answers', async () => {
    const unit = await createSealedUnit(sql);
    const scenario = await createSealedScenario(sql, unit.unitId);
    const activity = await createSealedActivity(
      sql,
      scenario.scenarioId,
      lecturerId,
    );

    const [config] = await sql`
      SELECT ai_configuration_version_id FROM app.activity_configuration_versions
       WHERE id = ${activity.versionId}
    `;
    const session = await sql.begin(async (tx) => {
      const [row] = await tx`
        INSERT INTO app.practice_sessions
          (student_id, slug, unit_version_id, scenario_version_id,
           activity_configuration_version_id, activity_type,
           ai_configuration_version_id, creation_key)
        VALUES (
          ${studentId}, ${newSessionSlug()}, ${unit.unitVersionId},
          ${scenario.scenarioVersionId}, ${activity.versionId}, 'activity',
          ${config.ai_configuration_version_id}, ${`create-${randomSuffix()}`}
        )
        RETURNING id
      `;
      await tx`
        INSERT INTO app.activity_sessions (session_id, configuration_version_id, selection_completed_at)
        VALUES (${row.id}, ${activity.versionId}, now())
      `;
      return row.id;
    });
    for (const [index, questionId] of activity.questionIds
      .slice(0, 3)
      .entries()) {
      await sql`
        INSERT INTO app.activity_session_questions
          (session_id, configuration_version_id, question_id, position)
        VALUES (${session}, ${activity.versionId}, ${questionId}, ${index + 1})
      `;
    }
    expect(
      await rejected(sql`
        UPDATE app.practice_sessions
           SET interaction_status = 'active', started_at = now()
         WHERE id = ${session}
      `),
    ).toBeInstanceOf(Error);
  });

  test('accepted answers are unique per slot and required before finishing', async () => {
    const unit = await createSealedUnit(sql);
    const scenario = await createSealedScenario(sql, unit.unitId);
    const activity = await createSealedActivity(
      sql,
      scenario.scenarioId,
      lecturerId,
    );
    const [config] = await sql`
      SELECT ai_configuration_version_id FROM app.activity_configuration_versions
       WHERE id = ${activity.versionId}
    `;
    const sessionId = await sql.begin(async (tx) => {
      const [row] = await tx`
        INSERT INTO app.practice_sessions
          (student_id, slug, unit_version_id, scenario_version_id,
           activity_configuration_version_id, activity_type,
           ai_configuration_version_id, creation_key)
        VALUES (
          ${studentId}, ${newSessionSlug()}, ${unit.unitVersionId},
          ${scenario.scenarioVersionId}, ${activity.versionId}, 'activity',
          ${config.ai_configuration_version_id}, ${`create-${randomSuffix()}`}
        )
        RETURNING id
      `;
      await tx`
        INSERT INTO app.activity_sessions (session_id, configuration_version_id, selection_completed_at)
        VALUES (${row.id}, ${activity.versionId}, now())
      `;
      return row.id;
    });
    const slotIds: string[] = [];
    for (const [index, questionId] of activity.questionIds.entries()) {
      const [slot] = await sql`
        INSERT INTO app.activity_session_questions
          (session_id, configuration_version_id, question_id, position)
        VALUES (${sessionId}, ${activity.versionId}, ${questionId}, ${index + 1})
        RETURNING id
      `;
      slotIds.push(slot.id);
    }
    await sql`
      UPDATE app.practice_sessions SET interaction_status = 'active', started_at = now()
       WHERE id = ${sessionId}
    `;

    for (const slotId of slotIds.slice(0, 4)) {
      await sql`
        INSERT INTO app.activity_answers
          (session_question_id, submission_key, submission_no, status, accepted_at)
        VALUES (${slotId}, ${`sub-${randomSuffix()}`}, 1, 'accepted', now())
      `;
    }
    expect(
      await rejected(sql`
        INSERT INTO app.activity_answers
          (session_question_id, submission_key, submission_no, status, accepted_at)
        VALUES (${slotIds[0]}, ${`sub-${randomSuffix()}`}, 2, 'accepted', now())
      `),
    ).toBeInstanceOf(Error);
    expect(
      await rejected(sql`
        UPDATE app.practice_sessions
           SET interaction_status = 'finished', ended_at = now(), end_reason = 'all_answers'
         WHERE id = ${sessionId}
      `),
    ).toBeInstanceOf(Error);
  });

  test('referenced historical versions cannot be deleted', async () => {
    const fixture = await conversationFixture();
    await createConversationSession(sql, {
      studentId,
      unitVersionId: fixture.unitVersionId,
      scenarioVersionId: fixture.scenarioVersionId,
      activityConfigurationVersionId: fixture.activityConfigurationVersionId,
      aiConfigurationVersionId: fixture.aiConfigurationVersionId,
    });
    expect(
      await rejected(
        sql`DELETE FROM app.learning_unit_versions WHERE id = ${fixture.unitVersionId}`,
      ),
    ).toBeInstanceOf(Error);
  });
});

describe('assessment and vocabulary integrity', () => {
  test('assessed results are frozen and cannot be deleted', async () => {
    const fixture = await conversationFixture();
    const sessionId = await createConversationSession(sql, {
      studentId,
      unitVersionId: fixture.unitVersionId,
      scenarioVersionId: fixture.scenarioVersionId,
      activityConfigurationVersionId: fixture.activityConfigurationVersionId,
      aiConfigurationVersionId: fixture.aiConfigurationVersionId,
    });
    const [result] = await sql`
      INSERT INTO app.assessment_results
        (session_id, rubric_version_id, ai_configuration_version_id,
         status, final_score, assessed_at)
      VALUES (
        ${sessionId},
        (SELECT rubric_version_id FROM app.ai_configuration_versions
          WHERE id = ${fixture.aiConfigurationVersionId}),
        ${fixture.aiConfigurationVersionId}, 'completed', 72.5, now()
      )
      RETURNING id
    `;
    expect(
      await rejected(
        sql`UPDATE app.assessment_results SET final_score = 99 WHERE id = ${result.id}`,
      ),
    ).toBeInstanceOf(Error);
    expect(
      await rejected(
        sql`DELETE FROM app.assessment_results WHERE id = ${result.id}`,
      ),
    ).toBeInstanceOf(Error);
  });

  test('completed results require a score and rating status coupling', async () => {
    const fixture = await conversationFixture();
    const sessionId = await createConversationSession(sql, {
      studentId,
      unitVersionId: fixture.unitVersionId,
      scenarioVersionId: fixture.scenarioVersionId,
      activityConfigurationVersionId: fixture.activityConfigurationVersionId,
      aiConfigurationVersionId: fixture.aiConfigurationVersionId,
    });
    expect(
      await rejected(sql`
        INSERT INTO app.assessment_results
          (session_id, rubric_version_id, ai_configuration_version_id, status, assessed_at)
        VALUES (
          ${sessionId},
          (SELECT rubric_version_id FROM app.ai_configuration_versions
            WHERE id = ${fixture.aiConfigurationVersionId}),
          ${fixture.aiConfigurationVersionId}, 'completed', now()
        )
      `),
    ).toBeInstanceOf(Error);
  });

  test('vocab selected attempt must belong to the same item', async () => {
    const unit = await createSealedUnit(sql);
    const scenario = await createSealedScenario(sql, unit.unitId);
    const ai = await createSealedAiBundle(sql, 'vocab_focus');
    const [activity] = await sql`
      INSERT INTO app.activity_configurations (scenario_id, activity_type)
      VALUES (${scenario.scenarioId}, 'vocab_focus') RETURNING id
    `;
    const [version] = await sql`
      INSERT INTO app.activity_configuration_versions
        (configuration_id, version_no, activity_type, ai_configuration_version_id)
      VALUES (${activity.id}, 1, 'vocab_focus', ${ai.aiConfigurationVersionId})
      RETURNING id
    `;
    await sql`
      INSERT INTO app.vocab_configurations (configuration_version_id, item_count)
      VALUES (${version.id}, 2)
    `;
    const [firstReference] = await sql`
      INSERT INTO app.vocab_references
        (configuration_version_id, reference_text, text_kind, position)
      VALUES (${version.id}, 'reservation', 'word', 1) RETURNING id
    `;
    const [secondReference] = await sql`
      INSERT INTO app.vocab_references
        (configuration_version_id, reference_text, text_kind, position)
      VALUES (${version.id}, 'menu', 'word', 2) RETURNING id
    `;
    await sql`UPDATE app.activity_configuration_versions SET sealed_at = now() WHERE id = ${version.id}`;
    await sql`
      UPDATE app.activity_configurations
         SET published_version_id = ${version.id}, enabled = true
       WHERE id = ${activity.id}
    `;

    const sessionId = await sql.begin(async (tx) => {
      const [row] = await tx`
        INSERT INTO app.practice_sessions
          (student_id, slug, unit_version_id, scenario_version_id,
           activity_configuration_version_id, activity_type,
           ai_configuration_version_id, creation_key)
        VALUES (
          ${studentId}, ${newSessionSlug()}, ${unit.unitVersionId},
          ${scenario.scenarioVersionId}, ${version.id}, 'vocab_focus',
          ${ai.aiConfigurationVersionId}, ${`create-${randomSuffix()}`}
        )
        RETURNING id
      `;
      await tx`
        INSERT INTO app.vocab_sessions (session_id, configuration_version_id, target_item_count)
        VALUES (${row.id}, ${version.id}, 2)
      `;
      return row.id;
    });
    const [firstItem] = await sql`
      INSERT INTO app.vocab_session_items
        (session_id, configuration_version_id, reference_id, position)
      VALUES (${sessionId}, ${version.id}, ${firstReference.id}, 1) RETURNING id
    `;
    const [secondItem] = await sql`
      INSERT INTO app.vocab_session_items
        (session_id, configuration_version_id, reference_id, position)
      VALUES (${sessionId}, ${version.id}, ${secondReference.id}, 2) RETURNING id
    `;
    const [attempt] = await sql`
      INSERT INTO app.vocab_item_attempts
        (item_id, submission_key, submission_no, academic_attempt_no, status,
         item_score, meets_threshold, assessed_at)
      VALUES (${secondItem.id}, ${`sub-${randomSuffix()}`}, 1, 1, 'assessed', 88.5, true, now())
      RETURNING id
    `;
    expect(
      await rejected(sql`
        UPDATE app.vocab_session_items
           SET status = 'passed', resolved_at = now(), selected_attempt_id = ${attempt.id}
         WHERE id = ${firstItem.id}
      `),
    ).toBeInstanceOf(Error);
  });
});

describe('practice subtype session identity', () => {
  test('conversation subtype cannot move to another practice session', async () => {
    const unit = await createSealedUnit(sql);
    const scenario = await createSealedScenario(sql, unit.unitId);
    const activity = await createConversationActivity(sql, scenario.scenarioId);
    const sourceId = await createConversationSession(sql, {
      studentId,
      unitVersionId: unit.unitVersionId,
      scenarioVersionId: scenario.scenarioVersionId,
      activityConfigurationVersionId: activity.versionId,
      aiConfigurationVersionId: activity.aiConfigurationVersionId,
    });

    let destinationId = '';
    const error = await rejected(
      sql.begin(async (tx) => {
        const [destination] = await tx`
          INSERT INTO app.practice_sessions
            (student_id, slug, unit_version_id, scenario_version_id,
             activity_configuration_version_id, activity_type,
             ai_configuration_version_id, creation_key)
          VALUES (
            ${studentId}, ${newSessionSlug()}, ${unit.unitVersionId},
            ${scenario.scenarioVersionId}, ${activity.versionId}, 'conversation',
            ${activity.aiConfigurationVersionId}, ${`create-${randomSuffix()}`}
          )
          RETURNING id
        `;
        destinationId = destination.id;
        await tx`
          UPDATE app.conversation_sessions SET session_id = ${destination.id}
           WHERE session_id = ${sourceId}
        `;
      }),
    );
    expect(error.message).toContain('cannot move between practice sessions');

    const [source] = await sql`
      SELECT count(*)::int AS n FROM app.conversation_sessions
       WHERE session_id = ${sourceId}
    `;
    expect(source.n).toBe(1);
    const destination = await sql`
      SELECT 1 FROM app.practice_sessions WHERE id = ${destinationId}
    `;
    expect(destination).toHaveLength(0);
  });

  test('activity subtype cannot move to another practice session', async () => {
    const unit = await createSealedUnit(sql);
    const scenario = await createSealedScenario(sql, unit.unitId);
    const activity = await createSealedActivity(
      sql,
      scenario.scenarioId,
      lecturerId,
    );
    const [config] = await sql`
      SELECT ai_configuration_version_id FROM app.activity_configuration_versions
       WHERE id = ${activity.versionId}
    `;
    const sourceId = await sql.begin(async (tx) => {
      const [row] = await tx`
        INSERT INTO app.practice_sessions
          (student_id, slug, unit_version_id, scenario_version_id,
           activity_configuration_version_id, activity_type,
           ai_configuration_version_id, creation_key)
        VALUES (
          ${studentId}, ${newSessionSlug()}, ${unit.unitVersionId},
          ${scenario.scenarioVersionId}, ${activity.versionId}, 'activity',
          ${config.ai_configuration_version_id}, ${`create-${randomSuffix()}`}
        )
        RETURNING id
      `;
      await tx`
        INSERT INTO app.activity_sessions
          (session_id, configuration_version_id, selection_completed_at)
        VALUES (${row.id}, ${activity.versionId}, now())
      `;
      return row.id;
    });

    let destinationId = '';
    const error = await rejected(
      sql.begin(async (tx) => {
        const [destination] = await tx`
          INSERT INTO app.practice_sessions
            (student_id, slug, unit_version_id, scenario_version_id,
             activity_configuration_version_id, activity_type,
             ai_configuration_version_id, creation_key)
          VALUES (
            ${studentId}, ${newSessionSlug()}, ${unit.unitVersionId},
            ${scenario.scenarioVersionId}, ${activity.versionId}, 'activity',
            ${config.ai_configuration_version_id}, ${`create-${randomSuffix()}`}
          )
          RETURNING id
        `;
        destinationId = destination.id;
        await tx`
          UPDATE app.activity_sessions SET session_id = ${destination.id}
           WHERE session_id = ${sourceId}
        `;
      }),
    );
    expect(error.message).toContain('cannot move between practice sessions');

    const [source] = await sql`
      SELECT count(*)::int AS n FROM app.activity_sessions
       WHERE session_id = ${sourceId}
    `;
    expect(source.n).toBe(1);
    const destination = await sql`
      SELECT 1 FROM app.practice_sessions WHERE id = ${destinationId}
    `;
    expect(destination).toHaveLength(0);
  });

  test('vocab subtype cannot move to another practice session', async () => {
    const unit = await createSealedUnit(sql);
    const scenario = await createSealedScenario(sql, unit.unitId);
    const ai = await createSealedAiBundle(sql, 'vocab_focus');
    const [activity] = await sql`
      INSERT INTO app.activity_configurations (scenario_id, activity_type)
      VALUES (${scenario.scenarioId}, 'vocab_focus') RETURNING id
    `;
    const [version] = await sql`
      INSERT INTO app.activity_configuration_versions
        (configuration_id, version_no, activity_type, ai_configuration_version_id)
      VALUES (${activity.id}, 1, 'vocab_focus', ${ai.aiConfigurationVersionId})
      RETURNING id
    `;
    await sql`
      INSERT INTO app.vocab_configurations (configuration_version_id, item_count)
      VALUES (${version.id}, 1)
    `;
    await sql`
      UPDATE app.activity_configuration_versions SET sealed_at = now()
       WHERE id = ${version.id}
    `;
    await sql`
      UPDATE app.activity_configurations
         SET published_version_id = ${version.id}, enabled = true
       WHERE id = ${activity.id}
    `;

    const sourceId = await sql.begin(async (tx) => {
      const [row] = await tx`
        INSERT INTO app.practice_sessions
          (student_id, slug, unit_version_id, scenario_version_id,
           activity_configuration_version_id, activity_type,
           ai_configuration_version_id, creation_key)
        VALUES (
          ${studentId}, ${newSessionSlug()}, ${unit.unitVersionId},
          ${scenario.scenarioVersionId}, ${version.id}, 'vocab_focus',
          ${ai.aiConfigurationVersionId}, ${`create-${randomSuffix()}`}
        )
        RETURNING id
      `;
      await tx`
        INSERT INTO app.vocab_sessions
          (session_id, configuration_version_id, target_item_count)
        VALUES (${row.id}, ${version.id}, 1)
      `;
      return row.id;
    });

    let destinationId = '';
    const error = await rejected(
      sql.begin(async (tx) => {
        const [destination] = await tx`
          INSERT INTO app.practice_sessions
            (student_id, slug, unit_version_id, scenario_version_id,
             activity_configuration_version_id, activity_type,
             ai_configuration_version_id, creation_key)
          VALUES (
            ${studentId}, ${newSessionSlug()}, ${unit.unitVersionId},
            ${scenario.scenarioVersionId}, ${version.id}, 'vocab_focus',
            ${ai.aiConfigurationVersionId}, ${`create-${randomSuffix()}`}
          )
          RETURNING id
        `;
        destinationId = destination.id;
        await tx`
          UPDATE app.vocab_sessions SET session_id = ${destination.id}
           WHERE session_id = ${sourceId}
        `;
      }),
    );
    expect(error.message).toContain('cannot move between practice sessions');

    const [source] = await sql`
      SELECT count(*)::int AS n FROM app.vocab_sessions
       WHERE session_id = ${sourceId}
    `;
    expect(source.n).toBe(1);
    const destination = await sql`
      SELECT 1 FROM app.practice_sessions WHERE id = ${destinationId}
    `;
    expect(destination).toHaveLength(0);
  });
});

describe('canonical opaque slug formats', () => {
  test('accepts canonical user and session slugs', async () => {
    const userSlug = `usr-${'aB3_-'.repeat(6)}`;
    await sql`
      INSERT INTO app.user_profiles (slug, role, status)
      VALUES (${userSlug}, 'student', 'inactive')
    `;
    await sql`
      INSERT INTO app.user_profiles (slug, role, status)
      VALUES (${newUserSlug()}, 'student', 'inactive')
    `;

    const unit = await createSealedUnit(sql);
    const scenario = await createSealedScenario(sql, unit.unitId);
    const activity = await createConversationActivity(sql, scenario.scenarioId);
    const sessionSlug = await createConversationSession(sql, {
      studentId,
      unitVersionId: unit.unitVersionId,
      scenarioVersionId: scenario.scenarioVersionId,
      activityConfigurationVersionId: activity.versionId,
      aiConfigurationVersionId: activity.aiConfigurationVersionId,
    });
    const [row] = await sql`
      SELECT slug FROM app.practice_sessions WHERE id = ${sessionSlug}
    `;
    expect(row.slug).toMatch(/^ses-[A-Za-z0-9_-]{22,}$/);
  });

  test('rejects non-canonical user slugs', async () => {
    const invalid = [
      `usr_${'a'.repeat(22)}`,
      `usr-${'a'.repeat(21)}`,
      `ses-${'a'.repeat(22)}`,
      `usr-${'a'.repeat(22)}.`,
      `usr-${'a'.repeat(22)} `,
    ];
    for (const slug of invalid) {
      expect(
        await rejected(sql`
          INSERT INTO app.user_profiles (slug, role, status)
          VALUES (${slug}, 'student', 'inactive')
        `),
      ).toBeInstanceOf(Error);
    }
  });

  test('rejects non-canonical session slugs', async () => {
    const unit = await createSealedUnit(sql);
    const scenario = await createSealedScenario(sql, unit.unitId);
    const activity = await createConversationActivity(sql, scenario.scenarioId);
    const fixture = {
      studentId,
      unitVersionId: unit.unitVersionId,
      scenarioVersionId: scenario.scenarioVersionId,
      activityConfigurationVersionId: activity.versionId,
      aiConfigurationVersionId: activity.aiConfigurationVersionId,
    };
    const invalid = [
      `sess_${'a'.repeat(22)}`,
      `usr-${'a'.repeat(22)}`,
      `ses-${'a'.repeat(21)}`,
      `ses-${'a'.repeat(22)}.`,
    ];
    for (const slug of invalid) {
      expect(
        await rejected(createConversationSession(sql, fixture, slug)),
      ).toBeInstanceOf(Error);
    }
  });
});

describe('test database target guard', () => {
  test('accepts an explicit isolated test-named database', () => {
    expect(
      assertIsolatedTestDatabase(
        'postgresql://iserve:secret@127.0.0.1:5433/iserve_test',
        'postgresql://iserve:secret@127.0.0.1:5432/iserve',
      ),
    ).toEqual({ host: 'loopback', port: '5433', database: 'iserve_test' });
  });

  test('rejects the development database and non-test names', () => {
    expect(() =>
      assertIsolatedTestDatabase(
        'postgresql://iserve:secret@127.0.0.1:5432/iserve',
        'postgresql://iserve:secret@127.0.0.1:5432/iserve',
      ),
    ).toThrow(/test-named database/);
    expect(() =>
      assertIsolatedTestDatabase(
        'postgresql://iserve:secret@127.0.0.1:5433/iserve',
        'postgresql://iserve:secret@127.0.0.1:5432/iserve',
      ),
    ).toThrow(/test-named database/);
  });

  test('rejects an equivalent URL spelling of the development database', () => {
    expect(() =>
      assertIsolatedTestDatabase(
        'postgres://iserve:secret@localhost:5432/iserve_test/',
        'postgresql://iserve:secret@127.0.0.1/iserve_test',
      ),
    ).toThrow(/same database/);
    expect(() =>
      assertIsolatedTestDatabase(
        'postgresql://iserve:secret@db.example:5432/iserve_test',
        'postgresql://iserve:secret@127.0.0.1:5432/iserve_test',
      ),
    ).toThrow(/database name/);
  });

  test('rejects malformed test targets and unsafe environment override', () => {
    expect(() =>
      assertIsolatedTestDatabase('mysql://localhost:3306/iserve_test'),
    ).toThrow(/postgres/);
    expect(() =>
      assertIsolatedTestDatabase('postgresql://localhost:5432'),
    ).toThrow(/exactly one database/);

    const previous = process.env.TEST_DATABASE_URL;
    try {
      process.env.TEST_DATABASE_URL = process.env.DATABASE_URL;
      expect(() => databaseUrl()).toThrow();
    } finally {
      process.env.TEST_DATABASE_URL = previous;
    }
  });

  test('seed CLI requires an explicit safe target', () => {
    const repoRoot = resolve(import.meta.dir, '../..');
    const run = (args: string[], databaseUrl: string) =>
      Bun.spawnSync({
        cmd: ['bun', 'scripts/database/seed.ts', ...args],
        cwd: repoRoot,
        env: { ...process.env, DATABASE_URL: databaseUrl },
        stdout: 'ignore',
        stderr: 'ignore',
      });

    expect(run([], process.env.TEST_DATABASE_URL!).exitCode).toBe(1);
    expect(run(['--dev'], process.env.TEST_DATABASE_URL!).exitCode).toBe(1);
    expect(
      run(['--test'], 'postgresql://iserve:secret@db.example/iserve_test')
        .exitCode,
    ).toBe(1);
  });

  test('classifies test-named databases', () => {
    expect(isTestDatabaseName('iserve_test')).toBe(true);
    expect(isTestDatabaseName('iserve-test')).toBe(true);
    expect(isTestDatabaseName('test')).toBe(true);
    expect(isTestDatabaseName('testing')).toBe(false);
    expect(isTestDatabaseName('iserve')).toBe(false);
  });
});

describe('Bun SQL runtime behavior', () => {
  test('round-trips jsonb, numeric and timestamptz without coercion', async () => {
    const [row] = await sql`
      SELECT ${{ nested: [1, 2], flag: true }}::jsonb AS doc,
             ${'123.456789012345678901'}::numeric AS amount,
             ${new Date('2026-12-09T00:00:00.000Z')}::timestamptz AS instant,
             ${42}::bigint AS counter
    `;
    expect(row.doc).toEqual({ nested: [1, 2], flag: true });
    expect(typeof row.amount).toBe('string');
    expect(row.amount).toBe('123.456789012345678901');
    expect(row.instant).toBeInstanceOf(Date);
    expect(Number(row.counter)).toBe(42);
  });

  test('rolls back a failed transaction without leaving rows', async () => {
    const slug = `rollback-${randomSuffix()}`;
    const error = await rejected(
      sql.begin(async (tx) => {
        await tx`INSERT INTO app.learning_units (slug) VALUES (${slug})`;
        throw new Error('force rollback');
      }),
    );
    expect(error.message).toContain('force rollback');
    const rows =
      await sql`SELECT 1 FROM app.learning_units WHERE slug = ${slug}`;
    expect(rows).toHaveLength(0);
  });

  test('Drizzle bun-sql client round-trips typed jsonb and timestamps', async () => {
    const client = createDatabaseClient(process.env.TEST_DATABASE_URL!);
    try {
      const slug = `drizzle-${randomSuffix()}`;
      const [unit] = await client.db
        .insert(learningUnits)
        .values({ slug })
        .returning({ id: learningUnits.id });
      await client.db.insert(learningUnitVersions).values({
        unitId: unit.id,
        versionNo: 1,
        title: 'Drizzle synthetic draft',
        objectives: [{ key: 'drizzle', text: 'synthetic' }],
        materials: { schemaVersion: 1, type: 'doc', content: [] },
      });
      const [version] = await client.db
        .select()
        .from(learningUnitVersions)
        .where(eq(learningUnitVersions.unitId, unit.id));
      expect(version.objectives).toEqual([
        { key: 'drizzle', text: 'synthetic' },
      ]);
      expect(version.createdAt).toBeInstanceOf(Date);
    } finally {
      await client.close();
    }
  });

  test('ws_connection_tickets enforces token_hash digest, expiry, and mutually exclusive consumed/revoked state', async () => {
    const fixture = await conversationFixture();
    const sessionSlug = newSessionSlug();
    const sessionId = await createConversationSession(
      sql,
      {
        studentId,
        unitVersionId: fixture.unitVersionId,
        scenarioVersionId: fixture.scenarioVersionId,
        activityConfigurationVersionId: fixture.activityConfigurationVersionId,
        aiConfigurationVersionId: fixture.aiConfigurationVersionId,
      },
      sessionSlug,
    );
    const validHash = 'a'.repeat(64);

    // Rejects non-hex token_hash
    expect(
      await rejected(sql`
        INSERT INTO app.ws_connection_tickets
          (token_hash, session_id, session_slug, student_id, auth_session_id, origin, expires_at)
        VALUES (
          'not-a-sha256-digest', ${sessionId}, ${sessionSlug}, ${studentId},
          'auth-ses-1', 'http://localhost:3000', now() + interval '1 minute'
        )
      `),
    ).toBeInstanceOf(Error);

    // Rejects expires_at <= created_at
    expect(
      await rejected(sql`
        INSERT INTO app.ws_connection_tickets
          (token_hash, session_id, session_slug, student_id, auth_session_id, origin, expires_at)
        VALUES (
          ${validHash}, ${sessionId}, ${sessionSlug}, ${studentId},
          'auth-ses-1', 'http://localhost:3000', now() - interval '1 second'
        )
      `),
    ).toBeInstanceOf(Error);

    // Accepts valid ticket and updates updated_at via trigger on consume
    const [inserted] = await sql`
      INSERT INTO app.ws_connection_tickets
        (token_hash, session_id, session_slug, student_id, auth_session_id, origin, expires_at)
      VALUES (
        ${validHash}, ${sessionId}, ${sessionSlug}, ${studentId},
        'auth-ses-1', 'http://localhost:3000', now() + interval '1 minute'
      )
      RETURNING id, updated_at
    `;
    await Bun.sleep(15);
    const [consumed] = await sql`
      UPDATE app.ws_connection_tickets
         SET consumed_at = GREATEST(now(), created_at)
       WHERE id = ${inserted.id}
      RETURNING updated_at
    `;
    expect(consumed.updated_at.getTime()).toBeGreaterThanOrEqual(
      inserted.updated_at.getTime(),
    );

    // Rejects both consumed_at and revoked_at set simultaneously
    expect(
      await rejected(sql`
        UPDATE app.ws_connection_tickets
           SET revoked_at = GREATEST(now(), created_at)
         WHERE id = ${inserted.id}
      `),
    ).toBeInstanceOf(Error);
  });
});
