import {
  availabilityPatchSchema,
  configWriteSchema,
  type ActivityConfig,
  type ConfigList,
  type ConfigManagement,
  type ConfigVersion,
  type ConfigVersionPage,
  type ConfigWrite,
  type ConversationConfig,
  type Fact,
  type Readiness,
  type SimulationEvent,
  type VocabConfig,
} from '../../contracts/dto';
import { verifiedFactDependencyIssues } from './verified-fact-dependencies';
import {
  and,
  asc,
  desc,
  eq,
  inArray,
  isNotNull,
  isNull,
  sql,
  type DatabaseClient,
} from '../../infrastructure/database/client';
import {
  activityConfigurations,
  activityConfigurationVersions,
  activityQuestions,
  aiConfigurationVersions,
  conversationConfigurations,
  learningUnitVersions,
  learningUnits,
  practiceSessions,
  rubricVersions,
  scenarios,
  spokenActivityConfigurations,
  vocabConfigurations,
  vocabReferences,
} from '../../infrastructure/database/schema';
import {
  computeEntityEtag,
  parseCreateOrUpdatePrecondition,
  verifyIfMatch,
} from './etag';
import { parseOffsetPagination, zodIssues, type DomainFailure } from './http';
import { evaluateActivityConfigReadiness } from './readiness';
import {
  resolveOrEnsureSyntheticAiConfig,
  type ActivityType,
} from './synthetic-ai-config';

export type DbExecutor = Pick<
  DatabaseClient['db'],
  'select' | 'insert' | 'update' | 'delete' | 'execute'
>;

type QuestionBankMode = 'legacy' | 'categorized';

const ACTIVITY_ORDER: readonly ActivityType[] = [
  'conversation',
  'activity',
  'vocab_focus',
];

function serializeFactsToDb(facts: Fact[]): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const fact of facts) {
    out[fact.key] = {
      description: fact.description,
      value: fact.value,
    };
  }
  return out;
}

function deserializeFactsFromDb(raw: unknown): Fact[] {
  if (Array.isArray(raw)) return raw as Fact[];
  if (!raw || typeof raw !== 'object') return [];
  const entries = Object.entries(raw as Record<string, unknown>);
  const facts: Fact[] = [];
  for (const [key, entry] of entries) {
    if (key === 'schemaVersion') continue;
    if (
      entry &&
      typeof entry === 'object' &&
      !Array.isArray(entry) &&
      'description' in entry &&
      'value' in entry
    ) {
      const obj = entry as { description: unknown; value: unknown };
      facts.push({
        key,
        description:
          typeof obj.description === 'string' && obj.description.length > 0
            ? obj.description
            : key,
        value: obj.value as Fact['value'],
      });
    } else {
      facts.push({
        key,
        description: key,
        value:
          typeof entry === 'string' ||
          typeof entry === 'number' ||
          typeof entry === 'boolean' ||
          Array.isArray(entry)
            ? (entry as Fact['value'])
            : String(entry),
      });
    }
  }
  return facts;
}

function normalizeGuestProfile(
  raw: unknown,
): ConversationConfig['guestProfile'] {
  const obj =
    raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  return {
    name:
      typeof obj.name === 'string' && obj.name.length > 0
        ? obj.name
        : 'Virtual Guest',
    personality: Array.isArray(obj.personality)
      ? obj.personality.filter((v): v is string => typeof v === 'string')
      : [],
    preferences: Array.isArray(obj.preferences)
      ? obj.preferences.filter((v): v is string => typeof v === 'string')
      : [],
    requirements: Array.isArray(obj.requirements)
      ? obj.requirements.filter((v): v is string => typeof v === 'string')
      : [],
    brief: typeof obj.brief === 'string' ? obj.brief : null,
  };
}

function normalizeObjectiveRules(
  raw: unknown,
): ConversationConfig['objectiveRules'] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((item): item is Record<string, unknown> =>
      Boolean(item && typeof item === 'object'),
    )
    .map((item) => {
      const verifiedFactKeys = Array.isArray(item.verifiedFactKeys)
        ? [
            ...new Set(
              item.verifiedFactKeys.filter(
                (key): key is string =>
                  typeof key === 'string' && key.length > 0,
              ),
            ),
          ]
        : undefined;
      return {
        objectiveKey:
          typeof item.objectiveKey === 'string' && item.objectiveKey.length > 0
            ? item.objectiveKey
            : typeof item.key === 'string' && item.key.length > 0
              ? item.key
              : 'objective',
        rule:
          typeof item.rule === 'string' && item.rule.length > 0
            ? item.rule
            : typeof item.evidence === 'string' && item.evidence.length > 0
              ? item.evidence
              : 'Complete objective',
        required: typeof item.required === 'boolean' ? item.required : true,
        ...(item.closing === true ? { closing: true } : {}),
        ...(verifiedFactKeys && verifiedFactKeys.length > 0
          ? { verifiedFactKeys }
          : {}),
      };
    });
}

async function loadVersionConfigWrite(
  db: DbExecutor,
  versionRow: typeof activityConfigurationVersions.$inferSelect,
): Promise<ConfigWrite> {
  if (versionRow.activityType === 'conversation') {
    const [row] = await db
      .select()
      .from(conversationConfigurations)
      .where(
        eq(conversationConfigurations.configurationVersionId, versionRow.id),
      )
      .limit(1);

    const configuration: ConversationConfig = row
      ? {
          initiator: row.initiator === 'student' ? 'student' : 'ai',
          referenceDialogues: (Array.isArray(row.referenceDialogues)
            ? row.referenceDialogues
            : []) as ConversationConfig['referenceDialogues'],
          guestProfile: normalizeGuestProfile(row.guestProfile),
          studentRole: row.studentRole,
          meaning: row.meaning,
          rules: (Array.isArray(row.rules)
            ? row.rules
            : []) as ConversationConfig['rules'],
          simulationFacts: deserializeFactsFromDb(row.simulationFacts),
          simulationEvents: (Array.isArray(row.simulationEvents)
            ? row.simulationEvents
            : []) as SimulationEvent[],
          adaptivePrompts: (Array.isArray(row.adaptivePrompts)
            ? row.adaptivePrompts
            : []) as ConversationConfig['adaptivePrompts'],
          objectiveRules: normalizeObjectiveRules(row.objectiveRules),
          expectedOutcome:
            (row.expectedOutcome as ConversationConfig['expectedOutcome']) ??
            null,
          inactivityLimitMs:
            row.inactivityLimitMs !== null
              ? String(row.inactivityLimitMs)
              : null,
          maxDurationMs:
            row.maxDurationMs !== null ? String(row.maxDurationMs) : null,
        }
      : {
          initiator: 'ai',
          referenceDialogues: [],
          guestProfile: {
            name: 'Guest',
            personality: [],
            preferences: [],
            requirements: [],
            brief: null,
          },
          studentRole: 'waiter',
          meaning: null,
          rules: [],
          simulationFacts: [],
          simulationEvents: [],
          adaptivePrompts: [],
          objectiveRules: [],
          expectedOutcome: null,
          inactivityLimitMs: null,
          maxDurationMs: null,
        };

    return { activityType: 'conversation', configuration };
  }

  if (versionRow.activityType === 'activity') {
    const [row] = await db
      .select()
      .from(spokenActivityConfigurations)
      .where(
        eq(spokenActivityConfigurations.configurationVersionId, versionRow.id),
      )
      .limit(1);

    const configuration: ActivityConfig = row
      ? {
          replayLimit: row.replayLimit,
          showQuestionText: row.showQuestionText,
          maxAnswerDurationMs:
            row.maxAnswerDurationMs !== null
              ? String(row.maxAnswerDurationMs)
              : null,
          maxAnswerSubmissions: row.maxAnswerSubmissions,
        }
      : {
          replayLimit: null,
          showQuestionText: null,
          maxAnswerDurationMs: null,
          maxAnswerSubmissions: null,
        };

    return { activityType: 'activity', configuration };
  }

  const [row] = await db
    .select()
    .from(vocabConfigurations)
    .where(eq(vocabConfigurations.configurationVersionId, versionRow.id))
    .limit(1);

  const configuration: VocabConfig = row
    ? {
        itemCount: row.itemCount,
        minimumScore: row.minimumScore,
        maxAcademicAttempts: row.maxAcademicAttempts,
        selectionPolicy:
          (row.selectionPolicy as VocabConfig['selectionPolicy']) ?? null,
        progressionPolicy:
          (row.progressionPolicy as VocabConfig['progressionPolicy']) ?? null,
        referenceAudioEnabled: row.referenceAudioEnabled,
        referenceAudioReplayLimit: row.referenceAudioReplayLimit,
      }
    : {
        itemCount: null,
        minimumScore: null,
        maxAcademicAttempts: null,
        selectionPolicy: null,
        progressionPolicy: null,
        referenceAudioEnabled: null,
        referenceAudioReplayLimit: null,
      };

  return { activityType: 'vocab_focus', configuration };
}

async function toConfigVersionDto(
  db: DbExecutor,
  versionRow: typeof activityConfigurationVersions.$inferSelect,
): Promise<ConfigVersion> {
  return {
    version: versionRow.versionNo,
    sealedAt: versionRow.sealedAt ? versionRow.sealedAt.toISOString() : null,
    content: await loadVersionConfigWrite(db, versionRow),
    aiConfigurationVersionId: versionRow.aiConfigurationVersionId,
    updatedAt: versionRow.updatedAt.toISOString(),
  };
}

export function computeConfigEtag(
  cfg: typeof activityConfigurations.$inferSelect,
  published: typeof activityConfigurationVersions.$inferSelect | null,
  draft: typeof activityConfigurationVersions.$inferSelect | null,
  bankRevisionHint?: string,
): string {
  return computeEntityEtag('activity-config:v1', [
    cfg.id,
    cfg.activityType,
    cfg.enabled,
    cfg.publishedVersionId,
    cfg.updatedAt.toISOString(),
    published?.id,
    published?.updatedAt.toISOString(),
    draft?.id,
    draft?.versionNo,
    draft?.updatedAt.toISOString(),
    bankRevisionHint,
  ]);
}

export async function resolveScenarioIds(
  db: DbExecutor,
  unitSlug: string,
  scenarioSlug: string,
): Promise<{ unitId: string; scenarioId: string } | null> {
  const [row] = await db
    .select({
      unitId: learningUnits.id,
      scenarioId: scenarios.id,
    })
    .from(scenarios)
    .innerJoin(learningUnits, eq(learningUnits.id, scenarios.unitId))
    .where(
      and(eq(learningUnits.slug, unitSlug), eq(scenarios.slug, scenarioSlug)),
    )
    .limit(1);
  return row ?? null;
}

async function computeBankRevisionHint(
  db: DbExecutor,
  activityType: ActivityType,
  versionId: string | null,
): Promise<string> {
  if (!versionId) return 'none';
  if (activityType === 'activity') {
    const [spoken] = await db
      .select({
        questionBankMode: spokenActivityConfigurations.questionBankMode,
      })
      .from(spokenActivityConfigurations)
      .where(eq(spokenActivityConfigurations.configurationVersionId, versionId))
      .limit(1);
    const rows = await db
      .select({
        id: activityQuestions.id,
        questionText: activityQuestions.questionText,
        questionType: activityQuestions.questionType,
        sourceKey: activityQuestions.sourceKey,
        eligible: activityQuestions.eligible,
        position: activityQuestions.position,
        audioAssetId: activityQuestions.audioAssetId,
      })
      .from(activityQuestions)
      .where(eq(activityQuestions.configurationVersionId, versionId))
      .orderBy(asc(activityQuestions.position));
    return JSON.stringify({
      questionBankMode: spoken?.questionBankMode ?? 'legacy',
      rows,
    });
  }
  if (activityType === 'vocab_focus') {
    const rows = await db
      .select({
        id: vocabReferences.id,
        referenceText: vocabReferences.referenceText,
        textKind: vocabReferences.textKind,
        eligible: vocabReferences.eligible,
        position: vocabReferences.position,
        audioAssetId: vocabReferences.audioAssetId,
      })
      .from(vocabReferences)
      .where(eq(vocabReferences.configurationVersionId, versionId))
      .orderBy(asc(vocabReferences.position));
    return JSON.stringify(rows);
  }
  return 'conv';
}

export interface LoadedActivityConfigAggregate {
  unitId: string;
  scenarioId: string;
  config: typeof activityConfigurations.$inferSelect;
  published: typeof activityConfigurationVersions.$inferSelect | null;
  draft: typeof activityConfigurationVersions.$inferSelect | null;
  dto: ConfigManagement;
  etag: string;
}

export async function loadActivityConfigAggregate(
  db: DbExecutor,
  unitSlug: string,
  scenarioSlug: string,
  activityType: ActivityType,
): Promise<{
  ids: { unitId: string; scenarioId: string } | null;
  aggregate: LoadedActivityConfigAggregate | null;
}> {
  const ids = await resolveScenarioIds(db, unitSlug, scenarioSlug);
  if (!ids) return { ids: null, aggregate: null };

  const [config] = await db
    .select()
    .from(activityConfigurations)
    .where(
      and(
        eq(activityConfigurations.scenarioId, ids.scenarioId),
        eq(activityConfigurations.activityType, activityType),
      ),
    )
    .limit(1);

  if (!config) return { ids, aggregate: null };

  const [publishedRow] = config.publishedVersionId
    ? await db
        .select()
        .from(activityConfigurationVersions)
        .where(eq(activityConfigurationVersions.id, config.publishedVersionId))
        .limit(1)
    : [];

  const [draftRow] = await db
    .select()
    .from(activityConfigurationVersions)
    .where(
      and(
        eq(activityConfigurationVersions.configurationId, config.id),
        isNull(activityConfigurationVersions.sealedAt),
      ),
    )
    .limit(1);

  const published = publishedRow ?? null;
  const draft = draftRow ?? null;
  const bankHint = await computeBankRevisionHint(
    db,
    activityType,
    draft?.id ?? published?.id ?? null,
  );

  const dto: ConfigManagement = {
    activityType,
    enabled: config.enabled,
    published: published ? await toConfigVersionDto(db, published) : null,
    draft: draft ? await toConfigVersionDto(db, draft) : null,
  };

  return {
    ids,
    aggregate: {
      unitId: ids.unitId,
      scenarioId: ids.scenarioId,
      config,
      published,
      draft,
      dto,
      etag: computeConfigEtag(config, published, draft, bankHint),
    },
  };
}

async function insertSubtypeRow(
  tx: DbExecutor,
  versionId: string,
  write: ConfigWrite,
  questionBankMode: QuestionBankMode = 'legacy',
): Promise<void> {
  if (write.activityType === 'conversation') {
    const c = write.configuration;
    await tx.insert(conversationConfigurations).values({
      configurationVersionId: versionId,
      initiator: c.initiator,
      referenceDialogues: c.referenceDialogues,
      guestProfile: c.guestProfile,
      studentRole: c.studentRole,
      meaning: c.meaning,
      rules: c.rules,
      simulationFacts: serializeFactsToDb(c.simulationFacts),
      simulationEvents: c.simulationEvents,
      adaptivePrompts: c.adaptivePrompts,
      objectiveRules: c.objectiveRules,
      expectedOutcome: c.expectedOutcome,
      inactivityLimitMs:
        c.inactivityLimitMs !== null ? Number(c.inactivityLimitMs) : null,
      maxDurationMs: c.maxDurationMs !== null ? Number(c.maxDurationMs) : null,
      schemaVersion: 1,
    });
  } else if (write.activityType === 'activity') {
    const c = write.configuration;
    await tx.insert(spokenActivityConfigurations).values({
      configurationVersionId: versionId,
      // A configuration fork inherits the durable classification from the
      // version it forked from; only a brand-new bank starts as `legacy`.
      questionBankMode,
      replayLimit: c.replayLimit,
      showQuestionText: c.showQuestionText,
      maxAnswerDurationMs:
        c.maxAnswerDurationMs !== null ? Number(c.maxAnswerDurationMs) : null,
      maxAnswerSubmissions: c.maxAnswerSubmissions,
    });
  } else {
    const c = write.configuration;
    await tx.insert(vocabConfigurations).values({
      configurationVersionId: versionId,
      itemCount: c.itemCount,
      minimumScore: c.minimumScore,
      maxAcademicAttempts: c.maxAcademicAttempts,
      selectionPolicy: c.selectionPolicy,
      progressionPolicy: c.progressionPolicy,
      referenceAudioEnabled: c.referenceAudioEnabled,
      referenceAudioReplayLimit: c.referenceAudioReplayLimit,
      schemaVersion: 1,
    });
  }
}

async function copySubtypeAndChildren(
  tx: DbExecutor,
  activityType: ActivityType,
  fromVersionId: string,
  toVersionId: string,
): Promise<void> {
  if (activityType === 'conversation') {
    const [src] = await tx
      .select()
      .from(conversationConfigurations)
      .where(
        eq(conversationConfigurations.configurationVersionId, fromVersionId),
      )
      .limit(1);
    if (src) {
      await tx.insert(conversationConfigurations).values({
        configurationVersionId: toVersionId,
        initiator: src.initiator,
        referenceDialogues: src.referenceDialogues,
        guestProfile: src.guestProfile,
        studentRole: src.studentRole,
        meaning: src.meaning,
        rules: src.rules,
        simulationFacts: src.simulationFacts,
        simulationEvents: src.simulationEvents,
        adaptivePrompts: src.adaptivePrompts,
        objectiveRules: src.objectiveRules,
        expectedOutcome: src.expectedOutcome,
        inactivityLimitMs: src.inactivityLimitMs,
        maxDurationMs: src.maxDurationMs,
        schemaVersion: src.schemaVersion,
      });
    }
  } else if (activityType === 'activity') {
    const [src] = await tx
      .select()
      .from(spokenActivityConfigurations)
      .where(
        eq(spokenActivityConfigurations.configurationVersionId, fromVersionId),
      )
      .limit(1);
    if (src) {
      await tx.insert(spokenActivityConfigurations).values({
        configurationVersionId: toVersionId,
        // The draft inherits the durable classification; a categorical bank
        // cannot become legacy by cloning, editing or deleting questions.
        questionBankMode: src.questionBankMode,
        replayLimit: src.replayLimit,
        showQuestionText: src.showQuestionText,
        maxAnswerDurationMs: src.maxAnswerDurationMs,
        maxAnswerSubmissions: src.maxAnswerSubmissions,
      });
    }

    const questions = await tx
      .select()
      .from(activityQuestions)
      .where(eq(activityQuestions.configurationVersionId, fromVersionId))
      .orderBy(asc(activityQuestions.position));

    if (questions.length > 0) {
      await tx.insert(activityQuestions).values(
        questions.map((q) => ({
          id: Bun.randomUUIDv7(),
          configurationVersionId: toVersionId,
          questionKey: q.questionKey,
          questionText: q.questionText,
          questionType: q.questionType,
          sourceKey: q.sourceKey,
          referenceAnswer: q.referenceAnswer,
          expectedPoints: q.expectedPoints,
          eligible: q.eligible,
          position: q.position,
          audioAssetId: q.audioAssetId,
        })),
      );
    }
  } else {
    const [src] = await tx
      .select()
      .from(vocabConfigurations)
      .where(eq(vocabConfigurations.configurationVersionId, fromVersionId))
      .limit(1);
    if (src) {
      await tx.insert(vocabConfigurations).values({
        configurationVersionId: toVersionId,
        itemCount: src.itemCount,
        minimumScore: src.minimumScore,
        maxAcademicAttempts: src.maxAcademicAttempts,
        selectionPolicy: src.selectionPolicy,
        progressionPolicy: src.progressionPolicy,
        referenceAudioEnabled: src.referenceAudioEnabled,
        referenceAudioReplayLimit: src.referenceAudioReplayLimit,
        schemaVersion: src.schemaVersion,
      });
    }

    const refs = await tx
      .select()
      .from(vocabReferences)
      .where(eq(vocabReferences.configurationVersionId, fromVersionId))
      .orderBy(asc(vocabReferences.position));

    if (refs.length > 0) {
      await tx.insert(vocabReferences).values(
        refs.map((r) => ({
          id: Bun.randomUUIDv7(),
          configurationVersionId: toVersionId,
          referenceKey: r.referenceKey,
          referenceText: r.referenceText,
          textKind: r.textKind,
          eligible: r.eligible,
          position: r.position,
          audioAssetId: r.audioAssetId,
        })),
      );
    }
  }
}

/**
 * Ensures an unsealed mutable draft version exists inside an active transaction,
 * verifying `If-Match` against the locked configuration aggregate and forking
 * from the latest sealed version (including bank items) when needed.
 */
export async function ensureMutableDraftForBankMutation(
  tx: DbExecutor,
  unitSlug: string,
  scenarioSlug: string,
  activityType: ActivityType,
  ifMatchHeader: string | null,
): Promise<
  | {
      ok: true;
      configId: string;
      draftVersionId: string;
    }
  | { ok: false; failure: DomainFailure }
> {
  await tx.execute(
    sql`SELECT s.id
          FROM app.scenarios s
          JOIN app.learning_units u ON u.id = s.unit_id
         WHERE u.slug = ${unitSlug} AND s.slug = ${scenarioSlug}
         FOR UPDATE`,
  );

  const loaded = await loadActivityConfigAggregate(
    tx,
    unitSlug,
    scenarioSlug,
    activityType,
  );
  if (!loaded.ids || !loaded.aggregate) {
    return {
      ok: false,
      failure: {
        status: 404,
        code: 'RESOURCE_NOT_FOUND',
        detail: `${activityType} configuration was not found`,
      },
    };
  }

  const matchCheck = verifyIfMatch(ifMatchHeader, loaded.aggregate.etag);
  if (!matchCheck.ok) return matchCheck;

  if (loaded.aggregate.draft) {
    return {
      ok: true,
      configId: loaded.aggregate.config.id,
      draftVersionId: loaded.aggregate.draft.id,
    };
  }

  const [latest] = await tx
    .select()
    .from(activityConfigurationVersions)
    .where(
      eq(
        activityConfigurationVersions.configurationId,
        loaded.aggregate.config.id,
      ),
    )
    .orderBy(desc(activityConfigurationVersions.versionNo))
    .limit(1);

  if (!latest) {
    return {
      ok: false,
      failure: {
        status: 409,
        code: 'INVALID_TRANSITION',
        detail: 'No base activity configuration version exists to fork from',
      },
    };
  }

  const newDraftId = Bun.randomUUIDv7();
  await tx.insert(activityConfigurationVersions).values({
    id: newDraftId,
    configurationId: loaded.aggregate.config.id,
    versionNo: latest.versionNo + 1,
    activityType,
    aiConfigurationVersionId: latest.aiConfigurationVersionId,
    trainingParameters: latest.trainingParameters,
    schemaVersion: 1,
  });

  await copySubtypeAndChildren(tx, activityType, latest.id, newDraftId);

  return {
    ok: true,
    configId: loaded.aggregate.config.id,
    draftVersionId: newDraftId,
  };
}

export async function listActivityConfigs(
  db: DatabaseClient['db'],
  unitSlug: string,
  scenarioSlug: string,
): Promise<
  { ok: true; list: ConfigList } | { ok: false; failure: DomainFailure }
> {
  const ids = await resolveScenarioIds(db, unitSlug, scenarioSlug);
  if (!ids) {
    return {
      ok: false,
      failure: {
        status: 404,
        code: 'RESOURCE_NOT_FOUND',
        detail: 'Scenario was not found',
      },
    };
  }

  const items: ConfigManagement[] = [];
  for (const activityType of ACTIVITY_ORDER) {
    const res = await loadActivityConfigAggregate(
      db,
      unitSlug,
      scenarioSlug,
      activityType,
    );
    if (res.aggregate) {
      items.push(res.aggregate.dto);
    }
  }

  return { ok: true, list: { items } };
}

export async function getActivityConfig(
  db: DatabaseClient['db'],
  unitSlug: string,
  scenarioSlug: string,
  activityType: ActivityType,
): Promise<
  | { ok: true; config: ConfigManagement; etag: string }
  | { ok: false; failure: DomainFailure }
> {
  const loaded = await loadActivityConfigAggregate(
    db,
    unitSlug,
    scenarioSlug,
    activityType,
  );
  if (!loaded.ids || !loaded.aggregate) {
    return {
      ok: false,
      failure: {
        status: 404,
        code: 'RESOURCE_NOT_FOUND',
        detail: `${activityType} configuration was not found`,
      },
    };
  }
  return {
    ok: true,
    config: loaded.aggregate.dto,
    etag: loaded.aggregate.etag,
  };
}

export async function putActivityConfig(
  db: DatabaseClient['db'],
  unitSlug: string,
  scenarioSlug: string,
  activityType: ActivityType,
  ifNoneMatch: string | null,
  ifMatch: string | null,
  rawBody: unknown,
): Promise<
  | { ok: true; config: ConfigManagement; etag: string }
  | { ok: false; failure: DomainFailure }
> {
  const precond = parseCreateOrUpdatePrecondition(ifNoneMatch, ifMatch);
  if (!precond.ok) return precond;

  const parsed = configWriteSchema.safeParse(rawBody);
  if (!parsed.success) {
    return {
      ok: false,
      failure: {
        status: 422,
        code: 'VALIDATION_FAILED',
        detail: 'Invalid activity configuration payload',
        issues: zodIssues(parsed.error),
      },
    };
  }
  if (parsed.data.activityType !== activityType) {
    return {
      ok: false,
      failure: {
        status: 422,
        code: 'VALIDATION_FAILED',
        detail: `Body activityType "${parsed.data.activityType}" does not match path "${activityType}"`,
        issues: [
          {
            path: 'activityType',
            code: 'mismatch',
            message: `Expected activityType "${activityType}"`,
          },
        ],
      },
    };
  }
  if (parsed.data.activityType === 'conversation') {
    const config = parsed.data.configuration;
    const dependencyIssues = verifiedFactDependencyIssues({
      simulationFacts: config.simulationFacts,
      simulationEvents: config.simulationEvents,
      objectiveRules: config.objectiveRules,
    });
    if (dependencyIssues.length > 0) {
      return {
        ok: false,
        failure: {
          status: 422,
          code: 'VALIDATION_FAILED',
          detail:
            'Conversation objective verification dependencies are invalid',
          issues: dependencyIssues.map((issue) => ({
            path: issue.path,
            code: issue.code,
            message: issue.message,
          })),
        },
      };
    }
  }
  if (parsed.data.activityType === 'vocab_focus') {
    const minimumScore = parsed.data.configuration.minimumScore;
    if (minimumScore !== null) {
      const numeric = Number(minimumScore);
      if (!Number.isFinite(numeric) || numeric < 0 || numeric > 100) {
        return {
          ok: false,
          failure: {
            status: 422,
            code: 'VALIDATION_FAILED',
            detail: 'Language Boost minimumScore must be between 0 and 100',
            issues: [
              {
                path: 'configuration.minimumScore',
                code: 'range',
                message: 'minimumScore must be between 0 and 100',
              },
            ],
          },
        };
      }
    }
  }

  return db.transaction(async (tx) => {
    await tx.execute(
      sql`SELECT s.id
            FROM app.scenarios s
            JOIN app.learning_units u ON u.id = s.unit_id
           WHERE u.slug = ${unitSlug} AND s.slug = ${scenarioSlug}
           FOR UPDATE`,
    );

    const loaded = await loadActivityConfigAggregate(
      tx,
      unitSlug,
      scenarioSlug,
      activityType,
    );
    if (!loaded.ids) {
      return {
        ok: false,
        failure: {
          status: 404,
          code: 'RESOURCE_NOT_FOUND',
          detail: 'Scenario was not found',
        },
      };
    }

    if (precond.precondition.kind === 'create') {
      if (loaded.aggregate) {
        return {
          ok: false,
          failure: {
            status: 412,
            code: 'STALE_VERSION',
            detail: `${activityType} configuration already exists`,
          },
        };
      }

      const configId = Bun.randomUUIDv7();
      const versionId = Bun.randomUUIDv7();

      await tx.insert(activityConfigurations).values({
        id: configId,
        scenarioId: loaded.ids.scenarioId,
        activityType,
        enabled: false,
      });

      await tx.insert(activityConfigurationVersions).values({
        id: versionId,
        configurationId: configId,
        versionNo: 1,
        activityType,
        trainingParameters: {},
        schemaVersion: 1,
      });

      await insertSubtypeRow(tx, versionId, parsed.data);
    } else {
      if (!loaded.aggregate) {
        return {
          ok: false,
          failure: {
            status: 404,
            code: 'RESOURCE_NOT_FOUND',
            detail: `${activityType} configuration was not found`,
          },
        };
      }
      if (precond.precondition.etag !== loaded.aggregate.etag) {
        return {
          ok: false,
          failure: {
            status: 412,
            code: 'STALE_VERSION',
            detail: 'Configuration state changed; refresh ETag and retry',
          },
        };
      }

      if (!loaded.aggregate.draft) {
        const [latest] = await tx
          .select()
          .from(activityConfigurationVersions)
          .where(
            eq(
              activityConfigurationVersions.configurationId,
              loaded.aggregate.config.id,
            ),
          )
          .orderBy(desc(activityConfigurationVersions.versionNo))
          .limit(1);

        if (!latest) {
          return {
            ok: false,
            failure: {
              status: 409,
              code: 'INVALID_TRANSITION',
              detail: 'No base version found to fork draft from',
            },
          };
        }

        const newVersionId = Bun.randomUUIDv7();
        await tx.insert(activityConfigurationVersions).values({
          id: newVersionId,
          configurationId: loaded.aggregate.config.id,
          versionNo: latest.versionNo + 1,
          activityType,
          aiConfigurationVersionId: latest.aiConfigurationVersionId,
          trainingParameters: latest.trainingParameters,
          schemaVersion: 1,
        });

        let forkedBankMode: QuestionBankMode = 'legacy';
        if (activityType === 'activity') {
          const [sourceSpoken] = await tx
            .select({
              questionBankMode: spokenActivityConfigurations.questionBankMode,
            })
            .from(spokenActivityConfigurations)
            .where(
              eq(
                spokenActivityConfigurations.configurationVersionId,
                latest.id,
              ),
            )
            .limit(1);
          forkedBankMode =
            sourceSpoken?.questionBankMode === 'categorized'
              ? 'categorized'
              : 'legacy';
        }
        await insertSubtypeRow(tx, newVersionId, parsed.data, forkedBankMode);

        // Preserve question bank / vocab references across fork
        if (activityType === 'activity') {
          const questions = await tx
            .select()
            .from(activityQuestions)
            .where(eq(activityQuestions.configurationVersionId, latest.id))
            .orderBy(asc(activityQuestions.position));
          if (questions.length > 0) {
            await tx.insert(activityQuestions).values(
              questions.map((q) => ({
                id: Bun.randomUUIDv7(),
                configurationVersionId: newVersionId,
                questionKey: q.questionKey,
                questionText: q.questionText,
                questionType: q.questionType,
                sourceKey: q.sourceKey,
                referenceAnswer: q.referenceAnswer,
                expectedPoints: q.expectedPoints,
                eligible: q.eligible,
                position: q.position,
                audioAssetId: q.audioAssetId,
              })),
            );
          }
        } else if (activityType === 'vocab_focus') {
          const refs = await tx
            .select()
            .from(vocabReferences)
            .where(eq(vocabReferences.configurationVersionId, latest.id))
            .orderBy(asc(vocabReferences.position));
          if (refs.length > 0) {
            await tx.insert(vocabReferences).values(
              refs.map((r) => ({
                id: Bun.randomUUIDv7(),
                configurationVersionId: newVersionId,
                referenceKey: r.referenceKey,
                referenceText: r.referenceText,
                textKind: r.textKind,
                eligible: r.eligible,
                position: r.position,
                audioAssetId: r.audioAssetId,
              })),
            );
          }
        }
      } else {
        const draftId = loaded.aggregate.draft.id;
        await tx
          .update(activityConfigurationVersions)
          .set({ updatedAt: new Date() })
          .where(eq(activityConfigurationVersions.id, draftId));

        if (parsed.data.activityType === 'conversation') {
          const c = parsed.data.configuration;
          await tx
            .update(conversationConfigurations)
            .set({
              initiator: c.initiator,
              referenceDialogues: c.referenceDialogues,
              guestProfile: c.guestProfile,
              studentRole: c.studentRole,
              meaning: c.meaning,
              rules: c.rules,
              simulationFacts: serializeFactsToDb(c.simulationFacts),
              simulationEvents: c.simulationEvents,
              adaptivePrompts: c.adaptivePrompts,
              objectiveRules: c.objectiveRules,
              expectedOutcome: c.expectedOutcome,
              inactivityLimitMs:
                c.inactivityLimitMs !== null
                  ? Number(c.inactivityLimitMs)
                  : null,
              maxDurationMs:
                c.maxDurationMs !== null ? Number(c.maxDurationMs) : null,
            })
            .where(
              eq(conversationConfigurations.configurationVersionId, draftId),
            );
        } else if (parsed.data.activityType === 'activity') {
          const c = parsed.data.configuration;
          await tx
            .update(spokenActivityConfigurations)
            .set({
              replayLimit: c.replayLimit,
              showQuestionText: c.showQuestionText,
              maxAnswerDurationMs:
                c.maxAnswerDurationMs !== null
                  ? Number(c.maxAnswerDurationMs)
                  : null,
              maxAnswerSubmissions: c.maxAnswerSubmissions,
            })
            .where(
              eq(spokenActivityConfigurations.configurationVersionId, draftId),
            );
        } else {
          const c = parsed.data.configuration;
          await tx
            .update(vocabConfigurations)
            .set({
              itemCount: c.itemCount,
              minimumScore: c.minimumScore,
              maxAcademicAttempts: c.maxAcademicAttempts,
              selectionPolicy: c.selectionPolicy,
              progressionPolicy: c.progressionPolicy,
              referenceAudioEnabled: c.referenceAudioEnabled,
              referenceAudioReplayLimit: c.referenceAudioReplayLimit,
            })
            .where(eq(vocabConfigurations.configurationVersionId, draftId));
        }
      }
    }

    const updated = await loadActivityConfigAggregate(
      tx,
      unitSlug,
      scenarioSlug,
      activityType,
    );
    return {
      ok: true,
      config: updated.aggregate!.dto,
      etag: updated.aggregate!.etag,
    };
  });
}

export async function deleteActivityConfig(
  db: DatabaseClient['db'],
  unitSlug: string,
  scenarioSlug: string,
  activityType: ActivityType,
  ifMatchHeader: string | null,
): Promise<{ ok: true } | { ok: false; failure: DomainFailure }> {
  return db.transaction(async (tx) => {
    await tx.execute(
      sql`SELECT s.id
            FROM app.scenarios s
            JOIN app.learning_units u ON u.id = s.unit_id
           WHERE u.slug = ${unitSlug} AND s.slug = ${scenarioSlug}
           FOR UPDATE`,
    );

    const loaded = await loadActivityConfigAggregate(
      tx,
      unitSlug,
      scenarioSlug,
      activityType,
    );
    if (!loaded.ids || !loaded.aggregate) {
      return {
        ok: false,
        failure: {
          status: 404,
          code: 'RESOURCE_NOT_FOUND',
          detail: `${activityType} configuration was not found`,
        },
      };
    }

    const matchCheck = verifyIfMatch(ifMatchHeader, loaded.aggregate.etag);
    if (!matchCheck.ok) return matchCheck;

    const allVersionRows = await tx
      .select({
        id: activityConfigurationVersions.id,
        sealedAt: activityConfigurationVersions.sealedAt,
      })
      .from(activityConfigurationVersions)
      .where(
        eq(
          activityConfigurationVersions.configurationId,
          loaded.aggregate.config.id,
        ),
      );

    const sealedOrSession = allVersionRows.some((v) => v.sealedAt !== null);
    const versionIds = allVersionRows.map((v) => v.id);
    const [usedInSession] =
      versionIds.length > 0
        ? await tx
            .select({ id: practiceSessions.id })
            .from(practiceSessions)
            .where(
              inArray(
                practiceSessions.activityConfigurationVersionId,
                versionIds,
              ),
            )
            .limit(1)
        : [];

    if (
      loaded.aggregate.config.publishedVersionId !== null ||
      sealedOrSession ||
      usedInSession
    ) {
      return {
        ok: false,
        failure: {
          status: 409,
          code: 'CONTENT_REFERENCED',
          detail:
            'Published or referenced activity configuration cannot be deleted; unpublish instead',
        },
      };
    }

    await tx
      .delete(activityConfigurations)
      .where(eq(activityConfigurations.id, loaded.aggregate.config.id));

    return { ok: true };
  });
}

export async function listConfigVersions(
  db: DatabaseClient['db'],
  unitSlug: string,
  scenarioSlug: string,
  activityType: ActivityType,
  searchParams: URLSearchParams,
): Promise<
  { ok: true; page: ConfigVersionPage } | { ok: false; failure: DomainFailure }
> {
  const paginationRes = parseOffsetPagination(searchParams);
  if (!paginationRes.ok) return paginationRes;
  const { page, pageSize, offset } = paginationRes.pagination;

  const sort = searchParams.get('sort') ?? 'version';
  if (!['version', 'updatedAt'].includes(sort)) {
    return {
      ok: false,
      failure: {
        status: 400,
        code: 'VALIDATION_FAILED',
        detail: 'sort must be version or updatedAt',
      },
    };
  }
  const direction = searchParams.get('direction') ?? 'desc';
  if (!['asc', 'desc'].includes(direction)) {
    return {
      ok: false,
      failure: {
        status: 400,
        code: 'VALIDATION_FAILED',
        detail: 'direction must be asc or desc',
      },
    };
  }

  const loaded = await loadActivityConfigAggregate(
    db,
    unitSlug,
    scenarioSlug,
    activityType,
  );
  if (!loaded.ids || !loaded.aggregate) {
    return {
      ok: false,
      failure: {
        status: 404,
        code: 'RESOURCE_NOT_FOUND',
        detail: `${activityType} configuration was not found`,
      },
    };
  }

  const versions = await db
    .select()
    .from(activityConfigurationVersions)
    .where(
      eq(
        activityConfigurationVersions.configurationId,
        loaded.aggregate.config.id,
      ),
    );

  versions.sort((a, b) => {
    const dir = direction === 'asc' ? 1 : -1;
    if (sort === 'updatedAt') {
      return (a.updatedAt.getTime() - b.updatedAt.getTime()) * dir;
    }
    return (a.versionNo - b.versionNo) * dir;
  });

  const sliced = versions.slice(offset, offset + pageSize);
  const items: ConfigVersion[] = [];
  for (const v of sliced) {
    items.push(await toConfigVersionDto(db, v));
  }

  return {
    ok: true,
    page: {
      items,
      pagination: {
        page,
        pageSize,
        total: String(versions.length),
      },
    },
  };
}

export async function getConfigVersion(
  db: DatabaseClient['db'],
  unitSlug: string,
  scenarioSlug: string,
  activityType: ActivityType,
  versionNo: number,
): Promise<
  { ok: true; version: ConfigVersion } | { ok: false; failure: DomainFailure }
> {
  const loaded = await loadActivityConfigAggregate(
    db,
    unitSlug,
    scenarioSlug,
    activityType,
  );
  if (!loaded.ids || !loaded.aggregate) {
    return {
      ok: false,
      failure: {
        status: 404,
        code: 'RESOURCE_NOT_FOUND',
        detail: `${activityType} configuration was not found`,
      },
    };
  }

  const [row] = await db
    .select()
    .from(activityConfigurationVersions)
    .where(
      and(
        eq(
          activityConfigurationVersions.configurationId,
          loaded.aggregate.config.id,
        ),
        eq(activityConfigurationVersions.versionNo, versionNo),
      ),
    )
    .limit(1);

  if (!row) {
    return {
      ok: false,
      failure: {
        status: 404,
        code: 'RESOURCE_NOT_FOUND',
        detail: 'Configuration version was not found',
      },
    };
  }

  return { ok: true, version: await toConfigVersionDto(db, row) };
}

export async function checkActivityReadiness(
  db: DatabaseClient['db'],
  unitSlug: string,
  scenarioSlug: string,
  activityType: ActivityType,
): Promise<
  { ok: true; readiness: Readiness } | { ok: false; failure: DomainFailure }
> {
  const loaded = await loadActivityConfigAggregate(
    db,
    unitSlug,
    scenarioSlug,
    activityType,
  );
  if (!loaded.ids || !loaded.aggregate) {
    return {
      ok: false,
      failure: {
        status: 404,
        code: 'RESOURCE_NOT_FOUND',
        detail: `${activityType} configuration was not found`,
      },
    };
  }

  const res = await evaluateActivityConfigReadiness(
    db,
    loaded.ids.scenarioId,
    activityType,
  );
  return {
    ok: true,
    readiness: {
      ready: res.ready,
      issues: res.issues,
      activities: [
        {
          activityType,
          ready: res.ready,
          issues: res.issues,
          questionBankMode: res.questionBankMode,
        },
      ],
    },
  };
}

const SYNTHETIC_AI_CONFIG_KEY_PREFIX = 'synthetic-default-';
const SYNTHETIC_RUBRIC_SOURCE_PREFIX = 'synthetic';

async function validateAiConfigurationBinding(
  tx: DbExecutor,
  activityType: ActivityType,
  aiConfigurationVersionId: string,
): Promise<{ ok: true; synthetic: boolean } | { ok: false; message: string }> {
  const [config] = await tx
    .select({
      activityType: aiConfigurationVersions.activityType,
      sealedAt: aiConfigurationVersions.sealedAt,
      configurationKey: aiConfigurationVersions.configurationKey,
      rubricVersionId: aiConfigurationVersions.rubricVersionId,
    })
    .from(aiConfigurationVersions)
    .where(eq(aiConfigurationVersions.id, aiConfigurationVersionId))
    .limit(1);
  if (!config) {
    return { ok: false, message: 'AI configuration version was not found' };
  }
  if (config.activityType !== activityType) {
    return {
      ok: false,
      message: `AI configuration version activity type ${config.activityType} does not match ${activityType}`,
    };
  }
  if (!config.sealedAt) {
    return {
      ok: false,
      message: 'AI configuration version must be sealed before publication',
    };
  }
  if (!config.rubricVersionId) {
    return {
      ok: false,
      message: 'AI configuration version has no rubric version',
    };
  }
  const [rubric] = await tx
    .select({
      activityType: rubricVersions.activityType,
      sealedAt: rubricVersions.sealedAt,
      sourceReference: rubricVersions.sourceReference,
    })
    .from(rubricVersions)
    .where(eq(rubricVersions.id, config.rubricVersionId))
    .limit(1);
  if (!rubric) {
    return {
      ok: false,
      message: 'AI configuration version has no rubric version',
    };
  }
  if (rubric.activityType !== activityType) {
    return {
      ok: false,
      message: `Pinned rubric activity type ${rubric.activityType} does not match ${activityType}`,
    };
  }
  if (!rubric.sealedAt) {
    return {
      ok: false,
      message: 'Pinned rubric version must be sealed before publication',
    };
  }
  const synthetic =
    config.configurationKey.startsWith(SYNTHETIC_AI_CONFIG_KEY_PREFIX) ||
    (rubric.sourceReference ?? '').startsWith(SYNTHETIC_RUBRIC_SOURCE_PREFIX);
  return { ok: true, synthetic };
}

export async function publishActivityConfig(
  db: DatabaseClient['db'],
  unitSlug: string,
  scenarioSlug: string,
  activityType: ActivityType,
  ifMatchHeader: string | null,
): Promise<
  | { ok: true; config: ConfigManagement; etag: string }
  | { ok: false; failure: DomainFailure }
> {
  return db.transaction(async (tx) => {
    await tx.execute(
      sql`SELECT s.id
            FROM app.scenarios s
            JOIN app.learning_units u ON u.id = s.unit_id
           WHERE u.slug = ${unitSlug} AND s.slug = ${scenarioSlug}
           FOR UPDATE`,
    );

    const loaded = await loadActivityConfigAggregate(
      tx,
      unitSlug,
      scenarioSlug,
      activityType,
    );
    if (!loaded.ids || !loaded.aggregate) {
      return {
        ok: false,
        failure: {
          status: 404,
          code: 'RESOURCE_NOT_FOUND',
          detail: `${activityType} configuration was not found`,
        },
      };
    }

    const matchCheck = verifyIfMatch(ifMatchHeader, loaded.aggregate.etag);
    if (!matchCheck.ok) return matchCheck;

    if (!loaded.aggregate.draft) {
      return {
        ok: false,
        failure: {
          status: 409,
          code: 'INVALID_TRANSITION',
          detail: 'No unsealed configuration draft available to publish',
        },
      };
    }

    const readiness = await evaluateActivityConfigReadiness(
      tx,
      loaded.ids.scenarioId,
      activityType,
    );
    if (!readiness.ready) {
      return {
        ok: false,
        failure: {
          status: 409,
          code: 'READINESS_FAILED',
          detail: `${activityType} draft is not ready for publication`,
          issues: readiness.issues,
        },
      };
    }

    const [contentLabel] = await tx
      .select({ title: learningUnitVersions.title })
      .from(scenarios)
      .innerJoin(learningUnits, eq(learningUnits.id, scenarios.unitId))
      .innerJoin(
        learningUnitVersions,
        eq(learningUnitVersions.unitId, learningUnits.id),
      )
      .where(
        and(
          eq(scenarios.id, loaded.ids.scenarioId),
          isNotNull(learningUnitVersions.sealedAt),
        ),
      )
      .orderBy(
        sql`(${learningUnitVersions.id} = ${learningUnits.publishedVersionId}) DESC, ${learningUnitVersions.versionNo} DESC`,
      )
      .limit(1);
    const syntheticContent = (contentLabel?.title ?? '').startsWith(
      '[SYNTHETIC]',
    );
    let aiConfigId = loaded.aggregate.draft.aiConfigurationVersionId;
    if (!aiConfigId) {
      if (!syntheticContent) {
        return {
          ok: false,
          failure: {
            status: 409,
            code: 'READINESS_FAILED',
            detail: `${activityType} draft is not ready for publication`,
            issues: [
              {
                code: 'AI_CONFIGURATION_REQUIRED',
                path: 'configuration.aiConfigurationVersionId',
                message:
                  'Non-synthetic content requires an explicit sealed AI configuration version before publication; a synthetic bundle is only bound to explicitly labeled synthetic fixtures',
              },
            ],
          },
        };
      }
      aiConfigId = await resolveOrEnsureSyntheticAiConfig(tx, activityType);
    }
    const binding = await validateAiConfigurationBinding(
      tx,
      activityType,
      aiConfigId,
    );
    if (!binding.ok || (!syntheticContent && binding.synthetic)) {
      const message = !binding.ok
        ? binding.message
        : 'Non-synthetic content cannot be published with a synthetic AI configuration';
      return {
        ok: false,
        failure: {
          status: 409,
          code: 'READINESS_FAILED',
          detail: `${activityType} draft is not ready for publication`,
          issues: [
            {
              code: !binding.ok
                ? 'AI_CONFIGURATION_INVALID'
                : 'AI_CONFIGURATION_REQUIRED',
              path: 'configuration.aiConfigurationVersionId',
              message,
            },
          ],
        },
      };
    }
    await tx
      .update(activityConfigurationVersions)
      .set({
        aiConfigurationVersionId: aiConfigId,
        sealedAt: new Date(),
      })
      .where(eq(activityConfigurationVersions.id, loaded.aggregate.draft.id));

    await tx
      .update(activityConfigurations)
      .set({ publishedVersionId: loaded.aggregate.draft.id })
      .where(eq(activityConfigurations.id, loaded.aggregate.config.id));

    const updated = await loadActivityConfigAggregate(
      tx,
      unitSlug,
      scenarioSlug,
      activityType,
    );
    return {
      ok: true,
      config: updated.aggregate!.dto,
      etag: updated.aggregate!.etag,
    };
  });
}

export async function unpublishActivityConfig(
  db: DatabaseClient['db'],
  unitSlug: string,
  scenarioSlug: string,
  activityType: ActivityType,
  ifMatchHeader: string | null,
): Promise<
  | { ok: true; config: ConfigManagement; etag: string }
  | { ok: false; failure: DomainFailure }
> {
  return db.transaction(async (tx) => {
    await tx.execute(
      sql`SELECT s.id
            FROM app.scenarios s
            JOIN app.learning_units u ON u.id = s.unit_id
           WHERE u.slug = ${unitSlug} AND s.slug = ${scenarioSlug}
           FOR UPDATE`,
    );

    const loaded = await loadActivityConfigAggregate(
      tx,
      unitSlug,
      scenarioSlug,
      activityType,
    );
    if (!loaded.ids || !loaded.aggregate) {
      return {
        ok: false,
        failure: {
          status: 404,
          code: 'RESOURCE_NOT_FOUND',
          detail: `${activityType} configuration was not found`,
        },
      };
    }

    const matchCheck = verifyIfMatch(ifMatchHeader, loaded.aggregate.etag);
    if (!matchCheck.ok) return matchCheck;

    if (loaded.aggregate.config.publishedVersionId === null) {
      return {
        ok: false,
        failure: {
          status: 409,
          code: 'INVALID_TRANSITION',
          detail: `${activityType} configuration is not currently published`,
        },
      };
    }

    await tx
      .update(activityConfigurations)
      .set({ publishedVersionId: null, enabled: false })
      .where(eq(activityConfigurations.id, loaded.aggregate.config.id));

    const updated = await loadActivityConfigAggregate(
      tx,
      unitSlug,
      scenarioSlug,
      activityType,
    );
    return {
      ok: true,
      config: updated.aggregate!.dto,
      etag: updated.aggregate!.etag,
    };
  });
}

export async function setActivityAvailability(
  db: DatabaseClient['db'],
  unitSlug: string,
  scenarioSlug: string,
  activityType: ActivityType,
  ifMatchHeader: string | null,
  rawBody: unknown,
): Promise<
  | { ok: true; config: ConfigManagement; etag: string }
  | { ok: false; failure: DomainFailure }
> {
  const parsed = availabilityPatchSchema.safeParse(rawBody);
  if (!parsed.success) {
    return {
      ok: false,
      failure: {
        status: 422,
        code: 'VALIDATION_FAILED',
        detail: 'Invalid availability payload',
        issues: zodIssues(parsed.error),
      },
    };
  }

  return db.transaction(async (tx) => {
    await tx.execute(
      sql`SELECT s.id
            FROM app.scenarios s
            JOIN app.learning_units u ON u.id = s.unit_id
           WHERE u.slug = ${unitSlug} AND s.slug = ${scenarioSlug}
           FOR UPDATE`,
    );

    const loaded = await loadActivityConfigAggregate(
      tx,
      unitSlug,
      scenarioSlug,
      activityType,
    );
    if (!loaded.ids || !loaded.aggregate) {
      return {
        ok: false,
        failure: {
          status: 404,
          code: 'RESOURCE_NOT_FOUND',
          detail: `${activityType} configuration was not found`,
        },
      };
    }

    const matchCheck = verifyIfMatch(ifMatchHeader, loaded.aggregate.etag);
    if (!matchCheck.ok) return matchCheck;

    if (
      parsed.data.enabled &&
      loaded.aggregate.config.publishedVersionId === null
    ) {
      return {
        ok: false,
        failure: {
          status: 409,
          code: 'INVALID_TRANSITION',
          detail: 'Activity must be published before it can be enabled',
        },
      };
    }

    await tx
      .update(activityConfigurations)
      .set({ enabled: parsed.data.enabled })
      .where(eq(activityConfigurations.id, loaded.aggregate.config.id));

    const updated = await loadActivityConfigAggregate(
      tx,
      unitSlug,
      scenarioSlug,
      activityType,
    );
    return {
      ok: true,
      config: updated.aggregate!.dto,
      etag: updated.aggregate!.etag,
    };
  });
}

export async function discardActivityDraft(
  db: DatabaseClient['db'],
  unitSlug: string,
  scenarioSlug: string,
  activityType: ActivityType,
  ifMatchHeader: string | null,
): Promise<{ ok: true } | { ok: false; failure: DomainFailure }> {
  return db.transaction(async (tx) => {
    await tx.execute(
      sql`SELECT s.id
            FROM app.scenarios s
            JOIN app.learning_units u ON u.id = s.unit_id
           WHERE u.slug = ${unitSlug} AND s.slug = ${scenarioSlug}
           FOR UPDATE`,
    );

    const loaded = await loadActivityConfigAggregate(
      tx,
      unitSlug,
      scenarioSlug,
      activityType,
    );
    if (!loaded.ids || !loaded.aggregate) {
      return {
        ok: false,
        failure: {
          status: 404,
          code: 'RESOURCE_NOT_FOUND',
          detail: `${activityType} configuration was not found`,
        },
      };
    }

    const matchCheck = verifyIfMatch(ifMatchHeader, loaded.aggregate.etag);
    if (!matchCheck.ok) return matchCheck;

    if (!loaded.aggregate.draft) {
      return {
        ok: false,
        failure: {
          status: 409,
          code: 'INVALID_TRANSITION',
          detail: 'No unsealed configuration draft exists to discard',
        },
      };
    }

    const [sealedVersion] = await tx
      .select({ id: activityConfigurationVersions.id })
      .from(activityConfigurationVersions)
      .where(
        and(
          eq(
            activityConfigurationVersions.configurationId,
            loaded.aggregate.config.id,
          ),
          isNotNull(activityConfigurationVersions.sealedAt),
        ),
      )
      .limit(1);

    if (!sealedVersion) {
      return {
        ok: false,
        failure: {
          status: 409,
          code: 'INVALID_TRANSITION',
          detail:
            'Cannot discard the only draft of an unpublished configuration; delete the configuration instead',
        },
      };
    }

    await tx
      .delete(activityConfigurationVersions)
      .where(eq(activityConfigurationVersions.id, loaded.aggregate.draft.id));

    return { ok: true };
  });
}
