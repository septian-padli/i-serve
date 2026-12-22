import { SQL } from 'bun';
import type { Objective } from '../../src/contracts/dto';
import {
  createSealedActivity,
  createSealedAiBundle,
} from '../database/helpers';
import type {
  FixtureActivityType,
  FixtureUnitSpec,
} from '../fixtures/r02-catalog-fixtures';

/**
 * Seeds the deterministic catalog fixture specs into an isolated PostgreSQL
 * database and keeps the row identifiers so tests can mutate publication state
 * from a second connection.
 */

export interface SeededActivity {
  activityType: FixtureActivityType;
  configId: string;
  versionId: string;
}

export interface SeededScenario {
  slug: string;
  scenarioId: string;
  versionId: string;
  versionNo: number;
  title: string;
  summary: string | null;
  publishedVersionId: string | null;
  activities: SeededActivity[];
}

export interface SeededUnit {
  slug: string;
  unitId: string;
  versionId: string;
  versionNo: number;
  title: string;
  summary: string | null;
  objectives: Objective[];
  publishedVersionId: string | null;
  scenarios: SeededScenario[];
}

export type SeededCatalog = Map<string, SeededUnit>;

export interface SeedCatalogOptions {
  lecturerProfileId: string;
}

export async function seedCatalogFixtures(
  sql: SQL,
  units: readonly FixtureUnitSpec[],
  options: SeedCatalogOptions,
): Promise<SeededCatalog> {
  const catalog: SeededCatalog = new Map();
  for (const spec of units) {
    catalog.set(spec.slug, await seedUnit(sql, spec, options));
  }
  return catalog;
}

async function seedUnit(
  sql: SQL,
  spec: FixtureUnitSpec,
  options: SeedCatalogOptions,
): Promise<SeededUnit> {
  const [unit] = await sql`
    INSERT INTO app.learning_units (slug) VALUES (${spec.slug}) RETURNING id
  `;
  const [version] = await sql`
    INSERT INTO app.learning_unit_versions
      (unit_id, version_no, sealed_at, title, summary, objectives, materials)
    VALUES (
      ${unit.id}, ${spec.versionNo}, now(), ${spec.title}, ${spec.summary},
      ${spec.objectives}::jsonb, ${spec.materials}::jsonb
    )
    RETURNING id
  `;
  let publishedVersionId: string | null = null;
  if (spec.published) {
    await sql`
      UPDATE app.learning_units
         SET published_version_id = ${version.id}, slug_locked_at = now()
       WHERE id = ${unit.id}
    `;
    publishedVersionId = version.id;
  }

  const scenarios: SeededScenario[] = [];
  for (const scenarioSpec of spec.scenarios) {
    const [scenario] = await sql`
      INSERT INTO app.scenarios (unit_id, slug)
      VALUES (${unit.id}, ${scenarioSpec.slug})
      RETURNING id
    `;
    const [scenarioVersion] = await sql`
      INSERT INTO app.scenario_versions
        (scenario_id, version_no, sealed_at, title, summary, objectives, context, materials)
      VALUES (
        ${scenario.id}, ${scenarioSpec.versionNo}, now(), ${scenarioSpec.title},
        ${scenarioSpec.summary}, ${[{ key: 'scenario-objective', text: 'Synthetic scenario objective.' }]}::jsonb,
        ${{
          publicContext: {
            setting: 'Synthetic hotel',
            studentRole: 'Receptionist',
            brief: 'Synthetic brief.',
          },
          facts: [],
          notes: null,
        }}::jsonb,
        ${null}
      )
      RETURNING id
    `;
    let scenarioPublishedVersionId: string | null = null;
    if (scenarioSpec.published) {
      await sql`
        UPDATE app.scenarios
           SET published_version_id = ${scenarioVersion.id}, slug_locked_at = now()
         WHERE id = ${scenario.id}
      `;
      scenarioPublishedVersionId = scenarioVersion.id;
    }

    const activities: SeededActivity[] = [];
    for (const activity of scenarioSpec.activities) {
      if (
        activity.activityType === 'activity' &&
        activity.published &&
        activity.enabled
      ) {
        const created = await createSealedActivity(
          sql,
          scenario.id,
          options.lecturerProfileId,
          { questions: 5 },
        );
        activities.push({
          activityType: activity.activityType,
          configId: created.activityId,
          versionId: created.versionId,
        });
        continue;
      }
      const ai = await createSealedAiBundle(sql, activity.activityType);
      const [config] = await sql`
        INSERT INTO app.activity_configurations (scenario_id, activity_type)
        VALUES (${scenario.id}, ${activity.activityType})
        RETURNING id
      `;
      const [configVersion] = await sql`
        INSERT INTO app.activity_configuration_versions
          (configuration_id, version_no, activity_type, ai_configuration_version_id)
        VALUES (
          ${config.id}, ${activity.versionNo}, ${activity.activityType},
          ${ai.aiConfigurationVersionId}
        )
        RETURNING id
      `;
      if (activity.activityType === 'conversation') {
        await sql`
          INSERT INTO app.conversation_configurations
            (configuration_version_id, initiator, guest_profile, student_role)
          VALUES (
            ${configVersion.id}, 'ai', ${{ name: '[SYNTHETIC] Guest' }}::jsonb, 'waiter'
          )
        `;
      } else if (activity.activityType === 'vocab_focus') {
        await sql`
          INSERT INTO app.vocab_configurations (configuration_version_id)
          VALUES (${configVersion.id})
        `;
      }
      // Seal only after the matching subtype row exists (seal guard).
      await sql`
        UPDATE app.activity_configuration_versions SET sealed_at = now()
         WHERE id = ${configVersion.id}
      `;
      await sql`
        UPDATE app.activity_configurations
           SET enabled = ${activity.published && activity.enabled},
               published_version_id = ${activity.published ? configVersion.id : null}
         WHERE id = ${config.id}
      `;
      activities.push({
        activityType: activity.activityType,
        configId: config.id,
        versionId: configVersion.id,
      });
    }

    scenarios.push({
      slug: scenarioSpec.slug,
      scenarioId: scenario.id,
      versionId: scenarioVersion.id,
      versionNo: scenarioSpec.versionNo,
      title: scenarioSpec.title,
      summary: scenarioSpec.summary,
      publishedVersionId: scenarioPublishedVersionId,
      activities,
    });
  }

  return {
    slug: spec.slug,
    unitId: unit.id,
    versionId: version.id,
    versionNo: spec.versionNo,
    title: spec.title,
    summary: spec.summary,
    objectives: spec.objectives,
    publishedVersionId,
    scenarios,
  };
}

/** Creates a new sealed unit version and repoints publication at it. */
export async function publishNewUnitVersion(
  sql: SQL,
  unit: SeededUnit,
  changes: {
    title?: string;
    summary?: string | null;
    objectives?: Objective[];
  } = {},
): Promise<void> {
  const versionNo = unit.versionNo + 1;
  const title = changes.title ?? unit.title;
  const summary =
    changes.summary === undefined ? unit.summary : changes.summary;
  const objectives = changes.objectives ?? unit.objectives;
  const [version] = await sql`
    INSERT INTO app.learning_unit_versions
      (unit_id, version_no, sealed_at, title, summary, objectives, materials)
    VALUES (
      ${unit.unitId}, ${versionNo}, now(), ${title}, ${summary},
      ${objectives}::jsonb, ${{ type: 'doc', content: [] }}::jsonb
    )
    RETURNING id
  `;
  await sql`
    UPDATE app.learning_units SET published_version_id = ${version.id}
     WHERE id = ${unit.unitId}
  `;
  unit.versionId = version.id;
  unit.versionNo = versionNo;
  unit.title = title;
  unit.summary = summary;
  unit.objectives = objectives;
  unit.publishedVersionId = version.id;
}

/** Creates a new sealed scenario version and repoints publication at it. */
export async function publishNewScenarioVersion(
  sql: SQL,
  scenario: SeededScenario,
  changes: { title?: string; summary?: string | null } = {},
): Promise<void> {
  const versionNo = scenario.versionNo + 1;
  const title = changes.title ?? scenario.title;
  const summary =
    changes.summary === undefined ? scenario.summary : changes.summary;
  const [version] = await sql`
    INSERT INTO app.scenario_versions
      (scenario_id, version_no, sealed_at, title, summary, objectives, context, materials)
    VALUES (
      ${scenario.scenarioId}, ${versionNo}, now(), ${title}, ${summary},
      ${[]}::jsonb,
      ${{ publicContext: {}, facts: [], notes: null }}::jsonb, ${null}
    )
    RETURNING id
  `;
  await sql`
    UPDATE app.scenarios SET published_version_id = ${version.id}
     WHERE id = ${scenario.scenarioId}
  `;
  scenario.versionId = version.id;
  scenario.versionNo = versionNo;
  scenario.title = title;
  scenario.summary = summary;
  scenario.publishedVersionId = version.id;
}

export async function setUnitPublication(
  sql: SQL,
  unit: SeededUnit,
  published: boolean,
): Promise<void> {
  if (published) {
    await sql`
      UPDATE app.learning_units
         SET published_version_id = ${unit.versionId}, slug_locked_at = now()
       WHERE id = ${unit.unitId}
    `;
    unit.publishedVersionId = unit.versionId;
  } else {
    await sql`
      UPDATE app.learning_units SET published_version_id = NULL
       WHERE id = ${unit.unitId}
    `;
    unit.publishedVersionId = null;
  }
}

export async function setScenarioPublication(
  sql: SQL,
  scenario: SeededScenario,
  published: boolean,
): Promise<void> {
  if (published) {
    await sql`
      UPDATE app.scenarios
         SET published_version_id = ${scenario.versionId}, slug_locked_at = now()
       WHERE id = ${scenario.scenarioId}
    `;
    scenario.publishedVersionId = scenario.versionId;
  } else {
    await sql`
      UPDATE app.scenarios SET published_version_id = NULL
       WHERE id = ${scenario.scenarioId}
    `;
    scenario.publishedVersionId = null;
  }
}

export async function setActivityAvailability(
  sql: SQL,
  activity: SeededActivity,
  options: { enabled: boolean; published: boolean },
): Promise<void> {
  if (options.published) {
    await sql`
      UPDATE app.activity_configurations
         SET enabled = ${options.enabled}, published_version_id = ${activity.versionId}
       WHERE id = ${activity.configId}
    `;
  } else {
    await sql`
      UPDATE app.activity_configurations
         SET enabled = false, published_version_id = NULL
       WHERE id = ${activity.configId}
    `;
  }
}

/**
 * Restores a seeded catalog to an unpublished state. Sealed rows are
 * immutable by database guard, so cleanup removes catalog visibility instead
 * of deleting fixture history; integration runs also reset the schema first.
 */
export async function unpublishCatalogFixtures(
  sql: SQL,
  catalog: SeededCatalog,
): Promise<void> {
  for (const unit of catalog.values()) {
    await sql`
      UPDATE app.learning_units SET published_version_id = NULL
       WHERE id = ${unit.unitId}
    `;
  }
}
