import { SQL } from 'bun';
import { e2eDatabaseUrl } from '../../tests/integration/helpers';
import { seedCatalogFixtures } from '../../tests/integration/r02-catalog-db';
import {
  activitySpec,
  scenarioSpec,
  unitSpec,
} from '../../tests/fixtures/r02-catalog-fixtures';

/**
 * R02 browser fixtures. Existing seed functions keep their default output;
 * these helpers only add/hide the extra catalog units the six-card and
 * collection-mutation specs need.
 */

function withSql<T>(work: (sql: SQL) => Promise<T>): Promise<T> {
  const sql = new SQL(e2eDatabaseUrl(), { max: 1 });
  return work(sql).finally(() => sql.close({ timeout: 1 }));
}

function extraUnit(index: number) {
  const suffix = String(index).padStart(2, '0');
  return unitSpec({
    slug: `r02-extra-${suffix}`,
    title: `R02 Extra Unit ${suffix}`,
    objectives: [
      { key: `extra-${suffix}-a`, text: `Extra objective A ${suffix}.` },
      { key: `extra-${suffix}-b`, text: `Extra objective B ${suffix}.` },
      { key: `extra-${suffix}-c`, text: `Extra objective C ${suffix}.` },
    ],
    scenarios: [
      scenarioSpec({
        slug: `r02-extra-scenario-${suffix}`,
        title: `R02 Extra Scenario ${suffix}`,
        activities: [activitySpec('conversation')],
      }),
    ],
  });
}

export const R02_EXTRA_UNITS = [1, 2, 3, 4].map(extraUnit);

/** Idempotently ensures the four extra published units exist and are visible. */
const EXTRA_SLUGS = R02_EXTRA_UNITS.map((unit) => unit.slug);
const EXTRA_SLUG_TEXT = EXTRA_SLUGS.join(',');
const extraSlugList = (sql: SQL) =>
  sql`string_to_array(${EXTRA_SLUG_TEXT}, ',')`;

export async function seedR02CatalogUnits(): Promise<void> {
  await withSql(async (sql) => {
    const missing = [];
    for (const spec of R02_EXTRA_UNITS) {
      const rows = await sql`
        SELECT 1 FROM app.learning_units WHERE slug = ${spec.slug}
      `;
      if (rows.length === 0) missing.push(spec);
    }
    if (missing.length > 0) {
      const [lecturer] = await sql`
        SELECT id FROM app.user_profiles
         WHERE role = 'lecturer' ORDER BY created_at LIMIT 1
      `;
      if (!lecturer) {
        throw new Error('R02 catalog fixtures need the bootstrap Lecturer');
      }
      await seedCatalogFixtures(sql, missing, {
        lecturerProfileId: lecturer.id as string,
      });
    }
    // Repair leftovers from an interrupted run.
    await sql`
      UPDATE app.learning_units AS unit
         SET published_version_id = COALESCE(
               unit.published_version_id,
               (SELECT version.id FROM app.learning_unit_versions AS version
                 WHERE version.unit_id = unit.id AND version.sealed_at IS NOT NULL
                 ORDER BY version.version_no DESC LIMIT 1)
             )
       WHERE unit.slug = ANY(${extraSlugList(sql)})
    `;
    await sql`
      UPDATE app.scenarios AS scenario
         SET published_version_id = COALESCE(
               scenario.published_version_id,
               (SELECT version.id FROM app.scenario_versions AS version
                 WHERE version.scenario_id = scenario.id AND version.sealed_at IS NOT NULL
                 ORDER BY version.version_no DESC LIMIT 1)
             )
        FROM app.learning_units AS unit
       WHERE scenario.unit_id = unit.id AND unit.slug = ANY(${extraSlugList(sql)})
    `;
    await sql`
      UPDATE app.activity_configurations AS configuration
         SET enabled = true,
             published_version_id = COALESCE(
               configuration.published_version_id,
               (SELECT version.id FROM app.activity_configuration_versions AS version
                 WHERE version.configuration_id = configuration.id
                   AND version.sealed_at IS NOT NULL
                 ORDER BY version.version_no DESC LIMIT 1)
             )
        FROM app.scenarios AS scenario
        JOIN app.learning_units AS unit ON unit.id = scenario.unit_id
       WHERE configuration.scenario_id = scenario.id
         AND unit.slug = ANY(${extraSlugList(sql)})
    `;
  });
}

/** Removes the extra units from the catalog without touching other seeds. */
export async function hideR02CatalogUnits(): Promise<void> {
  await withSql(async (sql) => {
    await sql`
      UPDATE app.learning_units SET published_version_id = NULL
       WHERE slug = ANY(${extraSlugList(sql)})
    `;
  });
}

export async function setR02UnitPublished(
  slug: string,
  published: boolean,
): Promise<void> {
  await withSql(async (sql) => {
    if (published) {
      await sql`
        UPDATE app.learning_units AS unit
           SET published_version_id = (
                 SELECT version.id FROM app.learning_unit_versions AS version
                  WHERE version.unit_id = unit.id AND version.sealed_at IS NOT NULL
                  ORDER BY version.version_no DESC LIMIT 1
               ),
               slug_locked_at = COALESCE(unit.slug_locked_at, now())
         WHERE unit.slug = ${slug}
      `;
    } else {
      await sql`
        UPDATE app.learning_units SET published_version_id = NULL
         WHERE slug = ${slug}
      `;
    }
  });
}

/** Publishes a new sealed unit version with a new title (catalog metadata). */
export async function renameR02Unit(
  slug: string,
  title: string,
): Promise<void> {
  await withSql(async (sql) => {
    const [unit] = await sql`
      SELECT id FROM app.learning_units WHERE slug = ${slug}
    `;
    if (!unit) throw new Error(`Unknown R02 unit ${slug}`);
    const [version] = await sql`
      SELECT id, version_no, summary, objectives
        FROM app.learning_unit_versions
       WHERE unit_id = ${unit.id} AND sealed_at IS NOT NULL
       ORDER BY version_no DESC LIMIT 1
    `;
    if (!version) throw new Error(`R02 unit ${slug} has no sealed version`);
    const [created] = await sql`
      INSERT INTO app.learning_unit_versions
        (unit_id, version_no, sealed_at, title, summary, objectives, materials)
      VALUES (
        ${unit.id}, ${Number(version.version_no) + 1}, now(), ${title},
        ${version.summary}, ${version.objectives}::jsonb,
        ${{ type: 'doc', content: [] }}::jsonb
      )
      RETURNING id
    `;
    await sql`
      UPDATE app.learning_units SET published_version_id = ${created.id}
       WHERE id = ${unit.id}
    `;
  });
}

/** Disables every activity configuration of one unit. */
export async function disableR02UnitActivities(slug: string): Promise<void> {
  await withSql(async (sql) => {
    await sql`
      UPDATE app.activity_configurations AS configuration
         SET enabled = false
        FROM app.scenarios AS scenario
        JOIN app.learning_units AS unit ON unit.id = scenario.unit_id
       WHERE configuration.scenario_id = scenario.id AND unit.slug = ${slug}
    `;
  });
}

/** Re-enables one published activity configuration per scenario of a unit. */
export async function enableR02UnitActivities(slug: string): Promise<void> {
  await withSql(async (sql) => {
    await sql`
      UPDATE app.activity_configurations AS configuration
         SET enabled = true,
             published_version_id = COALESCE(
               configuration.published_version_id,
               (SELECT version.id FROM app.activity_configuration_versions AS version
                 WHERE version.configuration_id = configuration.id
                   AND version.sealed_at IS NOT NULL
                 ORDER BY version.version_no DESC LIMIT 1)
             )
        FROM app.scenarios AS scenario
        JOIN app.learning_units AS unit ON unit.id = scenario.unit_id
       WHERE configuration.scenario_id = scenario.id AND unit.slug = ${slug}
    `;
  });
}
