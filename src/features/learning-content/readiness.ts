import { QUESTION_CATEGORY_QUORUM, type Readiness } from '../../contracts/dto';
import {
  and,
  desc,
  eq,
  isNull,
  type DatabaseClient,
} from '../../infrastructure/database/client';
import {
  activityConfigurations,
  activityConfigurationVersions,
  activityQuestions,
  conversationConfigurations,
  learningAssets,
  learningUnits,
  learningUnitVersions,
  scenarios,
  scenarioVersions,
  spokenActivityConfigurations,
  vocabConfigurations,
  vocabReferences,
} from '../../infrastructure/database/schema';
import { findUnreadyLinkedAssetIds } from './rich-text';
import type { ActivityType } from './synthetic-ai-config';

type DbReader = Pick<DatabaseClient['db'], 'select'>;

type QuestionBankMode = 'legacy' | 'categorized';

function normalizeConversationFacts(raw: unknown): unknown[] {
  if (Array.isArray(raw)) return raw;
  if (raw && typeof raw === 'object') {
    return Object.entries(raw as Record<string, unknown>).map(
      ([key, value]) => ({
        key,
        description: key,
        value,
      }),
    );
  }
  return [];
}

export async function evaluateActivityConfigReadiness(
  db: DbReader,
  scenarioId: string,
  activityType: ActivityType,
): Promise<{
  ready: boolean;
  issues: Array<{ code: string; path: string; message: string }>;
  questionBankMode: QuestionBankMode | null;
}> {
  const [cfg] = await db
    .select()
    .from(activityConfigurations)
    .where(
      and(
        eq(activityConfigurations.scenarioId, scenarioId),
        eq(activityConfigurations.activityType, activityType),
      ),
    )
    .limit(1);

  if (!cfg) {
    return {
      ready: false,
      questionBankMode: null,
      issues: [
        {
          code: 'CONFIG_MISSING',
          path: `activities.${activityType}`,
          message: `No ${activityType} configuration exists`,
        },
      ],
    };
  }

  // Prefer unsealed draft if present; otherwise evaluate published version
  const [draftVersion] = await db
    .select()
    .from(activityConfigurationVersions)
    .where(
      and(
        eq(activityConfigurationVersions.configurationId, cfg.id),
        isNull(activityConfigurationVersions.sealedAt),
      ),
    )
    .limit(1);

  const targetVersionId = draftVersion?.id ?? cfg.publishedVersionId;
  if (!targetVersionId) {
    return {
      ready: false,
      questionBankMode: null,
      issues: [
        {
          code: 'VERSION_MISSING',
          path: `activities.${activityType}`,
          message: `No draft or published version found for ${activityType}`,
        },
      ],
    };
  }

  const issues: Array<{ code: string; path: string; message: string }> = [];
  let bankMode: QuestionBankMode | null = null;

  if (activityType === 'conversation') {
    const [conv] = await db
      .select()
      .from(conversationConfigurations)
      .where(
        eq(conversationConfigurations.configurationVersionId, targetVersionId),
      )
      .limit(1);

    if (!conv) {
      issues.push({
        code: 'SUBTYPE_MISSING',
        path: 'configuration',
        message: 'Conversation subtype settings are missing',
      });
    } else {
      if (!conv.studentRole.trim()) {
        issues.push({
          code: 'MISSING_STUDENT_ROLE',
          path: 'configuration.studentRole',
          message: 'Student role is required',
        });
      }
      const guest = conv.guestProfile as Record<string, unknown> | null;
      if (!guest || typeof guest.name !== 'string' || !guest.name.trim()) {
        issues.push({
          code: 'MISSING_GUEST_NAME',
          path: 'configuration.guestProfile.name',
          message: 'Guest profile name is required',
        });
      }
      const facts = normalizeConversationFacts(conv.simulationFacts);
      const objectives = Array.isArray(conv.objectiveRules)
        ? conv.objectiveRules
        : [];
      if (objectives.length === 0 && facts.length === 0) {
        issues.push({
          code: 'CONVERSATION_CONTEXT_EMPTY',
          path: 'configuration.objectiveRules',
          message: 'Add at least one objective rule or simulation fact',
        });
      }
    }
  } else if (activityType === 'activity') {
    const [spoken] = await db
      .select({
        configurationVersionId:
          spokenActivityConfigurations.configurationVersionId,
        questionBankMode: spokenActivityConfigurations.questionBankMode,
      })
      .from(spokenActivityConfigurations)
      .where(
        eq(
          spokenActivityConfigurations.configurationVersionId,
          targetVersionId,
        ),
      )
      .limit(1);

    if (!spoken) {
      issues.push({
        code: 'SUBTYPE_MISSING',
        path: 'configuration',
        message: 'Activity subtype settings are missing',
      });
    }

    const questions = await db
      .select({
        eligible: activityQuestions.eligible,
        questionType: activityQuestions.questionType,
        audioAssetId: activityQuestions.audioAssetId,
        assetKind: learningAssets.kind,
        assetState: learningAssets.state,
        assetReviewedAt: learningAssets.reviewedAt,
      })
      .from(activityQuestions)
      .leftJoin(
        learningAssets,
        eq(learningAssets.id, activityQuestions.audioAssetId),
      )
      .where(eq(activityQuestions.configurationVersionId, targetVersionId));

    const eligibleTotal = questions.filter((q) => q.eligible).length;
    const eligibleReviewedAudio = questions.filter(
      (q) =>
        q.eligible &&
        q.audioAssetId !== null &&
        q.assetKind === 'activity_question_audio' &&
        q.assetState === 'ready' &&
        q.assetReviewedAt !== null,
    ).length;

    if (eligibleTotal < 5) {
      issues.push({
        code: 'INSUFFICIENT_QUESTIONS',
        path: 'questions',
        message: `At least 5 eligible questions are required (found ${eligibleTotal})`,
      });
    } else if (eligibleReviewedAudio < 5) {
      issues.push({
        code: 'UNREVIEWED_QUESTION_AUDIO',
        path: 'questions',
        message: `At least 5 eligible questions must have ready, reviewed TTS audio (found ${eligibleReviewedAudio})`,
      });
    }

    // Category rules apply only to banks that carry academic categories. The
    // durable version-level mode is authoritative: once an author deliberately
    // classifies a question the bank stays categorized even if every current
    // question is deleted, cleared or marked ineligible. A stray category on a
    // legacy row still triggers the gate so the classification cannot be lost.
    const eligibleQuestions = questions.filter((q) => q.eligible);
    const durableMode: QuestionBankMode =
      spoken?.questionBankMode === 'categorized' ? 'categorized' : 'legacy';
    const categorized =
      durableMode === 'categorized' ||
      eligibleQuestions.some((q) => q.questionType !== null);
    bankMode = categorized ? 'categorized' : 'legacy';
    if (categorized) {
      const unclassified = eligibleQuestions.filter(
        (q) => q.questionType === null,
      ).length;
      if (unclassified > 0) {
        issues.push({
          code: 'UNCLASSIFIED_QUESTIONS',
          path: 'questions',
          message: `${unclassified} eligible question(s) have no category; classify them in the draft before publication`,
        });
      }

      const counts: Record<string, number> = {
        true_false: 0,
        short_answer: 0,
        sentence_completion: 0,
        case_study: 0,
      };
      for (const question of eligibleQuestions) {
        if (question.questionType && question.questionType in counts) {
          counts[question.questionType] += 1;
        }
      }
      const missing: string[] = [];
      for (const [category, quorum] of Object.entries(
        QUESTION_CATEGORY_QUORUM,
      )) {
        if (counts[category] < quorum) {
          missing.push(`${category} (${quorum})`);
        }
      }
      if (missing.length > 0) {
        issues.push({
          code: 'INSUFFICIENT_QUESTION_CATEGORIES',
          path: 'questions',
          message: `A five-question package needs at least ${missing.join(', ')}; add or reclassify eligible questions`,
        });
      }

      // The current session selector takes any five eligible questions. A
      // categorized bank therefore stays a draft until B04 adds the
      // category-aware selection; otherwise it could be served in violation of
      // the documented composition.
      issues.push({
        code: 'CATEGORY_SELECTION_PENDING',
        path: 'questions',
        message:
          'Categorized question banks cannot be published until category-aware session selection (B04) is implemented',
      });
    }
  } else if (activityType === 'vocab_focus') {
    const [vocab] = await db
      .select()
      .from(vocabConfigurations)
      .where(eq(vocabConfigurations.configurationVersionId, targetVersionId))
      .limit(1);

    if (!vocab) {
      issues.push({
        code: 'SUBTYPE_MISSING',
        path: 'configuration',
        message: 'Vocab Focus subtype settings are missing',
      });
    }

    const refs = await db
      .select({ eligible: vocabReferences.eligible })
      .from(vocabReferences)
      .where(eq(vocabReferences.configurationVersionId, targetVersionId));

    const eligibleRefs = refs.filter((r) => r.eligible).length;
    if (eligibleRefs < 1) {
      issues.push({
        code: 'INSUFFICIENT_VOCAB_REFERENCES',
        path: 'references',
        message: 'At least 1 eligible vocabulary reference is required',
      });
    }
  }

  return {
    ready: issues.length === 0,
    issues,
    questionBankMode: bankMode,
  };
}

export async function evaluateScenarioReadiness(
  db: DbReader,
  scenarioId: string,
): Promise<Readiness | null> {
  const [scenario] = await db
    .select()
    .from(scenarios)
    .where(eq(scenarios.id, scenarioId))
    .limit(1);

  if (!scenario) return null;

  const [draftVersion] = await db
    .select()
    .from(scenarioVersions)
    .where(
      and(
        eq(scenarioVersions.scenarioId, scenarioId),
        isNull(scenarioVersions.sealedAt),
      ),
    )
    .limit(1);

  const [targetVersion] = draftVersion
    ? [draftVersion]
    : scenario.publishedVersionId
      ? await db
          .select()
          .from(scenarioVersions)
          .where(eq(scenarioVersions.id, scenario.publishedVersionId))
          .limit(1)
      : await db
          .select()
          .from(scenarioVersions)
          .where(eq(scenarioVersions.scenarioId, scenarioId))
          .orderBy(desc(scenarioVersions.versionNo))
          .limit(1);

  const issues: Readiness['issues'] = [];

  if (!targetVersion) {
    issues.push({
      code: 'VERSION_MISSING',
      path: 'scenario',
      message: 'Scenario has no content version',
    });
  } else {
    if (!targetVersion.title.trim()) {
      issues.push({
        code: 'MISSING_TITLE',
        path: 'title',
        message: 'Scenario title is required',
      });
    }
    const objectives = Array.isArray(targetVersion.objectives)
      ? targetVersion.objectives
      : [];
    if (objectives.length === 0) {
      issues.push({
        code: 'MISSING_OBJECTIVES',
        path: 'objectives',
        message: 'At least one learning objective is required',
      });
    }
    const unreadyAssets = await findUnreadyLinkedAssetIds(db, {
      kind: 'scenario',
      versionId: targetVersion.id,
    });
    if (unreadyAssets.length > 0) {
      issues.push({
        code: 'ASSETS_NOT_READY',
        path: 'materials',
        message: `Referenced material assets are not ready: ${unreadyAssets.join(', ')}`,
      });
    }
  }

  const activityTypes: ActivityType[] = [
    'conversation',
    'activity',
    'vocab_focus',
  ];
  const activities: Readiness['activities'] = [];

  for (const activityType of activityTypes) {
    const res = await evaluateActivityConfigReadiness(
      db,
      scenarioId,
      activityType,
    );
    activities.push({
      activityType,
      ready: res.ready,
      issues: res.issues,
      questionBankMode: res.questionBankMode,
    });
  }

  return {
    ready: issues.length === 0,
    issues,
    activities,
  };
}

export async function evaluateUnitReadiness(
  db: DbReader,
  unitId: string,
): Promise<Readiness | null> {
  const [unit] = await db
    .select()
    .from(learningUnits)
    .where(eq(learningUnits.id, unitId))
    .limit(1);

  if (!unit) return null;

  const [draftVersion] = await db
    .select()
    .from(learningUnitVersions)
    .where(
      and(
        eq(learningUnitVersions.unitId, unitId),
        isNull(learningUnitVersions.sealedAt),
      ),
    )
    .limit(1);

  const [targetVersion] = draftVersion
    ? [draftVersion]
    : unit.publishedVersionId
      ? await db
          .select()
          .from(learningUnitVersions)
          .where(eq(learningUnitVersions.id, unit.publishedVersionId))
          .limit(1)
      : await db
          .select()
          .from(learningUnitVersions)
          .where(eq(learningUnitVersions.unitId, unitId))
          .orderBy(desc(learningUnitVersions.versionNo))
          .limit(1);

  const issues: Readiness['issues'] = [];

  if (!targetVersion) {
    issues.push({
      code: 'VERSION_MISSING',
      path: 'unit',
      message: 'Unit has no content version',
    });
  } else {
    if (!targetVersion.title.trim()) {
      issues.push({
        code: 'MISSING_TITLE',
        path: 'title',
        message: 'Unit title is required',
      });
    }
    const objectives = Array.isArray(targetVersion.objectives)
      ? targetVersion.objectives
      : [];
    if (objectives.length === 0) {
      issues.push({
        code: 'MISSING_OBJECTIVES',
        path: 'objectives',
        message: 'At least one unit objective is required',
      });
    }
    const unreadyAssets = await findUnreadyLinkedAssetIds(db, {
      kind: 'unit',
      versionId: targetVersion.id,
    });
    if (unreadyAssets.length > 0) {
      issues.push({
        code: 'ASSETS_NOT_READY',
        path: 'materials',
        message: `Referenced material assets are not ready: ${unreadyAssets.join(', ')}`,
      });
    }
  }

  return {
    ready: issues.length === 0,
    issues,
    activities: [],
  };
}
