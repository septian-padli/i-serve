import { SQL } from 'bun';
import { seedE2ePracticeConfigurations } from './seed-practice';

interface SeedUnitSpec {
  slug: string;
  title: string;
  summary: string;
  objectives: Array<{ key: string; text: string }>;
  materialText: string;
  scenario: {
    slug: string;
    title: string;
    summary: string;
    objectives: Array<{ key: string; text: string }>;
    setting: string;
    studentRole: string;
    brief: string;
  };
}

const E2E_UNITS: readonly SeedUnitSpec[] = [
  {
    slug: 'telephone-courtesy',
    title: 'Telephone Courtesy',
    summary:
      'Answering calls warmly, capturing details accurately, and confirming reservations.',
    objectives: [
      {
        key: 'greet-warmly',
        text: 'Greet callers within three rings using standard hospitality etiquette.',
      },
      {
        key: 'confirm-booking',
        text: 'Read back reservation details clearly to prevent scheduling errors.',
      },
    ],
    materialText:
      'Synthetic telephone greeting and reservation confirmation guide for E2E verification.',
    scenario: {
      slug: 'reservation-call',
      title: 'Taking a Reservation by Phone',
      summary:
        'A guest calls to reserve a table for four and asks about seating availability.',
      objectives: [
        {
          key: 'capture-details',
          text: 'Capture party size, requested time, and guest name politely.',
        },
      ],
      setting: 'Hotel restaurant reception desk',
      studentRole: 'Host / Receptionist',
      brief:
        'Handle an incoming reservation call warmly and confirm all details.',
    },
  },
  {
    slug: 'menu-talk',
    title: 'Menu Talk',
    summary:
      'Explaining daily specials, ingredients, and dietary alternatives clearly.',
    objectives: [
      {
        key: 'describe-dish',
        text: 'Describe cooking style, key ingredients, and flavor profile naturally.',
      },
    ],
    materialText:
      'Synthetic menu explanation and culinary vocabulary guide for E2E verification.',
    scenario: {
      slug: 'menu-explanation',
      title: 'Explaining Daily Specials',
      summary:
        'A dining guest asks for today’s chef special and allergen-friendly options.',
      objectives: [
        {
          key: 'explain-special',
          text: 'Present two specials and clarify common allergens accurately.',
        },
      ],
      setting: 'Hotel fine-dining room',
      studentRole: 'Waiter / Server',
      brief: 'Recommend daily specials and address guest dietary questions.',
    },
  },
  {
    slug: 'vocab-focus-b05',
    title: 'Vocab Focus Lab',
    summary:
      'Synthetic vocabulary reference pool for Vocab Focus browser verification.',
    objectives: [
      {
        key: 'pronounce-vocab',
        text: 'Listen to reviewed reference audio and record clear pronunciation.',
      },
    ],
    materialText:
      'Synthetic Vocab Focus reference material for E2E verification.',
    scenario: {
      slug: 'vocab-learning',
      title: 'Vocab Pronunciation Lab',
      summary:
        'A synthetic hospitality scenario used to verify Vocab Focus delivery.',
      objectives: [
        {
          key: 'retry-and-progress',
          text: 'Complete vocabulary items with technical and academic retries.',
        },
      ],
      setting: 'Synthetic hotel front desk',
      studentRole: 'Guest Relations Agent',
      brief: 'Practise key hospitality vocabulary pronunciation.',
    },
  },
  {
    slug: 'catch-the-point',
    title: 'Catch the Point Lab',
    summary:
      'Synthetic categorized question bank for Catch the Point browser verification.',
    objectives: [
      {
        key: 'answer-categories',
        text: 'Answer True/False, short answer, completion, and case study prompts.',
      },
    ],
    materialText:
      'Synthetic categorized Catch the Point reference material for E2E verification.',
    scenario: {
      slug: 'categorized-activity',
      title: 'Categorized Activity Lab',
      summary:
        'A synthetic hospitality scenario used to verify categorized Catch the Point delivery.',
      objectives: [
        {
          key: 'complete-five',
          text: 'Complete five categorized questions with spoken and boolean responses.',
        },
      ],
      setting: 'Synthetic hotel service desk',
      studentRole: 'Guest Relations Agent',
      brief: 'Handle guest requests using clear spoken English responses.',
    },
  },
];

/**
 * Seeds published E2E catalog units and scenarios into the isolated E2E database
 * (`iserve_e2e_test`). Idempotent by unit/scenario slug so reruns stay clean.
 */
export async function seedE2eLearningFixtures(
  databaseUrl: string,
): Promise<void> {
  const sql = new SQL(databaseUrl, { max: 2 });
  try {
    await sql.begin(async (tx) => {
      for (const spec of E2E_UNITS) {
        let unitId: string;
        const existingUnit = await tx`
          SELECT id, published_version_id
            FROM app.learning_units
           WHERE slug = ${spec.slug}
           LIMIT 1
        `;

        if (existingUnit.length > 0) {
          unitId = existingUnit[0]!.id;
        } else {
          const [unit] = await tx`
            INSERT INTO app.learning_units (slug)
            VALUES (${spec.slug})
            RETURNING id
          `;
          unitId = unit!.id;
          const [unitVersion] = await tx`
            INSERT INTO app.learning_unit_versions
              (unit_id, version_no, sealed_at, title, summary, objectives, materials)
            VALUES (
              ${unitId},
              1,
              now(),
              ${`[SYNTHETIC] ${spec.title}`},
              ${spec.summary},
              ${spec.objectives}::jsonb,
              ${{
                type: 'doc',
                content: [
                  {
                    type: 'paragraph',
                    content: [{ type: 'text', text: spec.materialText }],
                  },
                ],
              }}::jsonb
            )
            RETURNING id
          `;
          await tx`
            UPDATE app.learning_units
               SET published_version_id = ${unitVersion!.id},
                   slug_locked_at = now()
             WHERE id = ${unitId}
          `;
        }

        const existingScenario = await tx`
          SELECT id
            FROM app.scenarios
           WHERE unit_id = ${unitId}
             AND slug = ${spec.scenario.slug}
           LIMIT 1
        `;
        let scenarioId: string;
        if (existingScenario.length === 0) {
          const [scenario] = await tx`
            INSERT INTO app.scenarios (unit_id, slug)
            VALUES (${unitId}, ${spec.scenario.slug})
            RETURNING id
          `;
          scenarioId = scenario!.id;
          const [scenarioVersion] = await tx`
            INSERT INTO app.scenario_versions
              (scenario_id, version_no, sealed_at, title, summary, objectives, context, materials)
            VALUES (
              ${scenarioId},
              1,
              now(),
              ${spec.scenario.title},
              ${spec.scenario.summary},
              ${spec.scenario.objectives}::jsonb,
              ${{
                publicContext: {
                  setting: spec.scenario.setting,
                  studentRole: spec.scenario.studentRole,
                  brief: spec.scenario.brief,
                },
                facts: [],
                notes: null,
              }}::jsonb,
              ${null}
            )
            RETURNING id
          `;
          await tx`
            UPDATE app.scenarios
               SET published_version_id = ${scenarioVersion!.id},
                   slug_locked_at = now()
             WHERE id = ${scenarioId}
          `;
        } else {
          scenarioId = existingScenario[0]!.id;
        }

        await seedE2ePracticeConfigurations(tx, {
          unitSlug: spec.slug,
          scenarioSlug: spec.scenario.slug,
          scenarioId,
        });
      }
    });
  } finally {
    await sql.close();
  }
}
