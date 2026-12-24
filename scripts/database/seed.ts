import { eq } from 'drizzle-orm';
import { resolveOrEnsureSyntheticAiConfig } from '../../src/features/learning-content/synthetic-ai-config';
import { registerSyntheticProvenance } from '../../src/features/conversation/synthetic-provenance';
import {
  createDatabaseClient,
  type DatabaseClient,
} from '../../src/infrastructure/database/client';
import {
  activityConfigurations,
  aiConfigurationVersions,
  activityConfigurationVersions,
  activityQuestions,
  conversationConfigurations,
  learningUnits,
  learningUnitVersions,
  scenarios,
  scenarioVersions,
  spokenActivityConfigurations,
  vocabConfigurations,
  vocabReferences,
} from '../../src/infrastructure/database/schema';
import {
  isLoopbackTarget,
  isTestDatabaseName,
  parseDatabaseTarget,
} from './guard';
import {
  SEED_UNITS,
  type SeedConversation,
  type SeedFact,
  type SeedScenario,
  type SeedUnit,
} from './seed-content';

const USAGE =
  'Usage: bun scripts/database/seed.ts --dev | --test | --confirm\n' +
  '  --dev      local loopback development database\n' +
  '  --test     local loopback test-named database\n' +
  '  --confirm  explicit confirmation for any other DATABASE_URL';

type SeedTx = Parameters<Parameters<DatabaseClient['db']['transaction']>[0]>[0];

export interface SeedReport {
  seededUnits: string[];
  existingUnits: string[];
  scenarios: number;
  publishedActivities: number;
  draftActivities: number;
}

/**
 * Serializes authored facts into the column shape the Lecturer API reads back
 * (`{ [key]: { description, value } }`) instead of a second, incompatible
 * encoding. The Student catalog never exposes these values; it only projects
 * `publicContext`.
 */
function serializeFacts(facts: readonly SeedFact[]) {
  return Object.fromEntries(
    facts.map((fact) => [
      fact.key,
      { description: fact.description, value: fact.value },
    ]),
  );
}

async function seedConversation(
  tx: SeedTx,
  configurationVersionId: string,
  conversation: SeedConversation,
): Promise<void> {
  await tx.insert(conversationConfigurations).values({
    configurationVersionId,
    initiator: conversation.initiator,
    referenceDialogues: conversation.referenceDialogues,
    guestProfile: conversation.guestProfile,
    studentRole: conversation.studentRole,
    meaning: conversation.meaning,
    rules: conversation.rules,
    simulationFacts: serializeFacts(conversation.simulationFacts),
    simulationEvents: conversation.simulationEvents,
    adaptivePrompts: conversation.adaptivePrompts,
    objectiveRules: conversation.objectiveRules,
    expectedOutcome: conversation.expectedOutcome,
    // Unresolved limits stay NULL (`O-04`); the runtime never invents them.
    inactivityLimitMs: null,
    maxDurationMs: null,
  });
}

async function seedScenario(
  tx: SeedTx,
  unitId: string,
  spec: SeedScenario,
  report: SeedReport,
  createdAt: Date,
): Promise<void> {
  const sealedAt = createdAt;

  const [scenario] = await tx
    .insert(scenarios)
    .values({ unitId, slug: spec.slug, createdAt, updatedAt: createdAt })
    .returning({ id: scenarios.id });

  const [scenarioVersion] = await tx
    .insert(scenarioVersions)
    .values({
      scenarioId: scenario.id,
      versionNo: 1,
      createdAt,
      sealedAt,
      title: spec.title,
      summary: spec.summary,
      objectives: spec.objectives,
      context: {
        publicContext: {
          setting: spec.context.setting,
          studentRole: spec.context.studentRole,
          brief: spec.context.brief,
        },
        facts: spec.context.facts,
        notes: spec.context.notes,
      },
      materials: spec.materials ?? null,
    })
    .returning({ id: scenarioVersions.id });

  await tx
    .update(scenarios)
    .set({ publishedVersionId: scenarioVersion.id, slugLockedAt: sealedAt })
    .where(eq(scenarios.id, scenario.id));

  report.scenarios += 1;

  if (spec.conversation) {
    await seedActivity(
      tx,
      scenario.id,
      'conversation',
      report,
      async (txn) => {
        const aiConfigurationVersionId = await resolveOrEnsureSyntheticAiConfig(
          txn,
          'conversation',
        );
        return { aiConfigurationVersionId };
      },
      async (txn, configurationVersionId) => {
        await seedConversation(txn, configurationVersionId, spec.conversation!);
      },
      { createdAt },
    );
  }

  if (spec.vocabFocus) {
    await seedActivity(
      tx,
      scenario.id,
      'vocab_focus',
      report,
      async (txn) => {
        const aiConfigurationVersionId = await resolveOrEnsureSyntheticAiConfig(
          txn,
          'vocab_focus',
        );
        return { aiConfigurationVersionId };
      },
      async (txn, configurationVersionId) => {
        await txn.insert(vocabConfigurations).values({
          configurationVersionId,
          // Every academic parameter is still OPEN (`O-01`, `O-02`, `O-05`).
          itemCount: null,
          minimumScore: null,
          maxAcademicAttempts: null,
          selectionPolicy: null,
          progressionPolicy: null,
          referenceAudioEnabled: null,
          referenceAudioReplayLimit: null,
        });
        await txn.insert(vocabReferences).values(
          spec.vocabFocus!.references.map((reference, index) => ({
            configurationVersionId,
            referenceText: reference.referenceText,
            textKind: reference.textKind,
            eligible: true,
            position: index + 1,
          })),
        );
      },
      {
        // DATABASE.md §03 blocks Vocab Focus publication while approved
        // item-count/threshold policies are missing; those values are OPEN.
        publish: false,
        createdAt,
      },
    );
  }

  if (spec.activity) {
    await seedActivity(
      tx,
      scenario.id,
      'activity',
      report,
      async (txn) => {
        const aiConfigurationVersionId = await resolveOrEnsureSyntheticAiConfig(
          txn,
          'activity',
        );
        return { aiConfigurationVersionId };
      },
      async (txn, configurationVersionId) => {
        await txn.insert(spokenActivityConfigurations).values({
          configurationVersionId,
          // The seeded Catch the Point banks carry academic categories, so the
          // version starts in the durable categorized mode rather than legacy.
          questionBankMode: 'categorized',
          // Replay, text visibility, duration and re-record policy stay OPEN.
          replayLimit: null,
          showQuestionText: null,
          maxAnswerDurationMs: null,
          maxAnswerSubmissions: null,
        });
        await txn.insert(activityQuestions).values(
          spec.activity!.questions.map((question, index) => ({
            configurationVersionId,
            questionText: question.questionText,
            questionType: question.questionType,
            sourceKey: question.sourceKey,
            referenceAnswer: question.referenceAnswer,
            expectedPoints: question.expectedPoints,
            eligible: true,
            position: index + 1,
          })),
        );
      },
      {
        // AI Activity publication needs five questions with reviewed TTS audio.
        // Mock TTS bytes do not survive the seeding process, so the question bank
        // is seeded as an honest draft a Lecturer can finish in the UI.
        publish: false,
        createdAt,
      },
    );
  }
}

async function seedActivity(
  tx: SeedTx,
  scenarioId: string,
  activityType: 'conversation' | 'activity' | 'vocab_focus',
  report: SeedReport,
  resolveAiConfig: (
    tx: SeedTx,
  ) => Promise<{ aiConfigurationVersionId: string }>,
  seedSubtype: (tx: SeedTx, configurationVersionId: string) => Promise<void>,
  options: { publish?: boolean; createdAt?: Date } = {},
): Promise<void> {
  const publish = options.publish ?? true;
  const createdAt = options.createdAt ?? new Date();

  const [configuration] = await tx
    .insert(activityConfigurations)
    .values({ scenarioId, activityType, createdAt, updatedAt: createdAt })
    .returning({ id: activityConfigurations.id });

  const { aiConfigurationVersionId } = await resolveAiConfig(tx);
  const [bundle] = await tx
    .select({ rubricVersionId: aiConfigurationVersions.rubricVersionId })
    .from(aiConfigurationVersions)
    .where(eq(aiConfigurationVersions.id, aiConfigurationVersionId))
    .limit(1);
  const [parent] = await tx
    .select({
      unitVersionId: learningUnits.publishedVersionId,
      scenarioVersionId: scenarios.publishedVersionId,
    })
    .from(scenarios)
    .innerJoin(learningUnits, eq(learningUnits.id, scenarios.unitId))
    .where(eq(scenarios.id, scenarioId))
    .limit(1);
  if (
    !bundle?.rubricVersionId ||
    !parent?.unitVersionId ||
    !parent.scenarioVersionId
  ) {
    throw new Error(
      'Synthetic seed requires a sealed AI bundle and unit parent',
    );
  }
  const [version] = await tx
    .insert(activityConfigurationVersions)
    .values({
      configurationId: configuration.id,
      versionNo: 1,
      createdAt,
      activityType,
      aiConfigurationVersionId,
      trainingParameters: {},
    })
    .returning({ id: activityConfigurationVersions.id });
  // Children are written while the version is still mutable, then the version
  // is sealed (immutability guards) and, when playable, published.
  await seedSubtype(tx, version.id);

  if (!publish) {
    report.draftActivities += 1;
    return;
  }

  await tx
    .update(activityConfigurationVersions)
    .set({ sealedAt: createdAt })
    .where(eq(activityConfigurationVersions.id, version.id));

  await tx
    .update(activityConfigurations)
    .set({ enabled: true, publishedVersionId: version.id })
    .where(eq(activityConfigurations.id, configuration.id));
  await registerSyntheticProvenance(tx, {
    activityType,
    unitVersionId: parent.unitVersionId,
    scenarioVersionId: parent.scenarioVersionId,
    configurationVersionId: version.id,
    aiConfigurationVersionId,
    rubricVersionId: bundle.rubricVersionId,
    registeredBy: 'server:seed',
  });
  report.publishedActivities += 1;
}

/**
 * Seeds one fixture Unit and its scenarios/activities inside the caller's
 * transaction. Exported so the staging internal-QA initializer reuses the same
 * persistence, sealing and provenance path instead of a second seed shape.
 */
export async function seedUnit(
  tx: SeedTx,
  spec: SeedUnit,
  report: SeedReport,
  createdAt: Date,
): Promise<void> {
  const sealedAt = createdAt;

  const [unit] = await tx
    .insert(learningUnits)
    .values({ slug: spec.slug, createdAt, updatedAt: createdAt })
    .returning({ id: learningUnits.id });

  const [unitVersion] = await tx
    .insert(learningUnitVersions)
    .values({
      unitId: unit.id,
      versionNo: 1,
      createdAt,
      sealedAt,
      title: `[SYNTHETIC] ${spec.title}`,
      summary: spec.summary,
      objectives: spec.objectives,
      materials: spec.materials,
    })
    .returning({ id: learningUnitVersions.id });

  await tx
    .update(learningUnits)
    .set({ publishedVersionId: unitVersion.id, slugLockedAt: sealedAt })
    .where(eq(learningUnits.id, unit.id));

  for (const scenario of spec.scenarios) {
    await seedScenario(tx, unit.id, scenario, report, createdAt);
  }
}

/**
 * Seeds production-shaped development content: two published Units with
 * scenarios and activity configurations that match the real content hierarchy.
 *
 * Deliberately excluded:
 * - real or synthetic Students, credentials and practice sessions (results are
 *   research data and must never be fabricated by a seed);
 * - ready TTS audio assets whose bytes would not exist in the running dev
 *   server;
 * - approved rubrics or academic thresholds (`O-01`/`O-02` still open).
 *
 * Idempotent by Unit slug: an existing Unit is left untouched, so reruns never
 * duplicate or rewrite content a Lecturer may have edited.
 */
export async function seedDevelopmentContent(
  db: DatabaseClient['db'],
  options: { createdAt?: Date } = {},
): Promise<SeedReport> {
  const createdAt = options.createdAt ?? new Date();
  return db.transaction(async (tx) => {
    const report: SeedReport = {
      seededUnits: [],
      existingUnits: [],
      scenarios: 0,
      publishedActivities: 0,
      draftActivities: 0,
    };

    for (const spec of SEED_UNITS) {
      const [existing] = await tx
        .select({ id: learningUnits.id })
        .from(learningUnits)
        .where(eq(learningUnits.slug, spec.slug))
        .limit(1);

      if (existing) {
        report.existingUnits.push(spec.slug);
        continue;
      }

      await seedUnit(tx, spec, report, createdAt);
      report.seededUnits.push(spec.slug);
    }

    return report;
  });
}

/** Compact CLI summary that never claims more than the transaction returned. */
export function formatSeedReport(report: SeedReport): string {
  const lines = [
    report.seededUnits.length > 0
      ? `Seeded ${report.seededUnits.length} unit(s): ${report.seededUnits.join(', ')}.`
      : 'No new units needed seeding.',
    `Content: ${report.scenarios} scenario(s), ${report.publishedActivities} published activity configuration(s), ${report.draftActivities} draft activity configuration(s).`,
  ];
  if (report.existingUnits.length > 0) {
    lines.push(
      `Already present (left untouched): ${report.existingUnits.join(', ')}.`,
    );
  }
  return lines.join('\n');
}

if (import.meta.main) {
  const flags = Bun.argv.slice(2);
  const modes = [
    flags.includes('--dev') ? 'development' : null,
    flags.includes('--test') ? 'test' : null,
    flags.includes('--confirm') ? 'confirmed' : null,
  ].filter(
    (mode): mode is 'development' | 'test' | 'confirmed' => mode !== null,
  );

  if (modes.length !== 1) {
    console.error(USAGE);
    process.exit(1);
  }
  const mode = modes[0];

  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    console.error('DATABASE_URL is required');
    process.exit(1);
  }

  const target = parseDatabaseTarget(databaseUrl, 'DATABASE_URL');
  if (mode === 'development') {
    if (!isLoopbackTarget(target)) {
      console.error('--dev targets a loopback development database only');
      process.exit(1);
    }
    if (isTestDatabaseName(target.database)) {
      console.error('--dev refuses a test-named database; use --test');
      process.exit(1);
    }
  }
  if (mode === 'test') {
    if (!isLoopbackTarget(target)) {
      console.error('--test targets a loopback test database only');
      process.exit(1);
    }
    if (!isTestDatabaseName(target.database)) {
      console.error(
        '--test requires a test-named database such as iserve_test',
      );
      process.exit(1);
    }
  }
  if (mode === 'confirmed' && !isLoopbackTarget(target)) {
    console.warn(
      `WARNING: seeding non-loopback database "${target.database}" after explicit --confirm`,
    );
  }

  const client = createDatabaseClient(databaseUrl);
  try {
    const report = await seedDevelopmentContent(client.db);
    console.log(formatSeedReport(report));
  } finally {
    await client.close();
  }
}
