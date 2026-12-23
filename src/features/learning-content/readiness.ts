import { QUESTION_CATEGORY_QUORUM, type Readiness } from '../../contracts/dto';
import {
  and,
  desc,
  eq,
  isNotNull,
  isNull,
  sql,
  type DatabaseClient,
} from '../../infrastructure/database/client';
import {
  activityConfigurations,
  activityConfigurationVersions,
  aiConfigurationVersions,
  conversationConfigurations,
  learningUnits,
  learningUnitVersions,
  rubricCriteria,
  rubricVersions,
  scenarios,
  scenarioVersions,
  spokenActivityConfigurations,
  syntheticProvenance,
  vocabConfigurations,
} from '../../infrastructure/database/schema';
import {
  CATEGORY_ORDER,
  hasReviewedQuestionAudio,
  loadQuestionPool,
} from './question-eligibility';
import { findUnreadyLinkedAssetIds } from './rich-text';
import { verifiedFactDependencyIssues } from './verified-fact-dependencies';
import type { ActivityType } from './synthetic-ai-config';
import {
  resolveSyntheticProvenance,
  type SyntheticVersionTuple,
} from '../conversation/synthetic-provenance';
import { loadVocabPool, isSelectableVocabCandidate } from './vocab-eligibility';

type DbReader = Pick<DatabaseClient['db'], 'select'>;

type QuestionBankMode = 'legacy' | 'categorized';

/**
 * Structural validation of the AI bundle binding. Synthetic status is never
 * inferred from mutable configuration keys or rubric source prefixes; callers
 * resolve server-owned provenance for the exact sealed version tuple.
 */
export async function validateAiConfigurationBinding(
  db: DbReader,
  activityType: ActivityType,
  aiConfigurationVersionId: string,
): Promise<{ ok: true } | { ok: false; message: string }> {
  const [config] = await db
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
  const [rubric] = await db
    .select({
      activityType: rubricVersions.activityType,
      sealedAt: rubricVersions.sealedAt,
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
  const [criterion] = await db
    .select({ id: rubricCriteria.id })
    .from(rubricCriteria)
    .where(eq(rubricCriteria.rubricVersionId, config.rubricVersionId))
    .limit(1);
  if (!criterion) {
    return {
      ok: false,
      message: 'Pinned rubric version has no criteria',
    };
  }
  return { ok: true };
}

/**
 * Resolves synthetic content classification for publication from the exact
 * draft/published version tuple's server-owned provenance. A `[SYNTHETIC]`
 * title or synthetic-looking config key never grants synthetic status.
 */
export async function isSyntheticPublicationTuple(
  db: DbReader,
  tuple: SyntheticVersionTuple,
): Promise<boolean> {
  const provenance = await resolveSyntheticProvenance(db, tuple);
  return provenance.status === 'authorized' && provenance.synthetic;
}

export async function evaluateActivityPublicationReadiness(
  db: DbReader,
  scenarioId: string,
  activityType: ActivityType,
): Promise<
  Awaited<ReturnType<typeof evaluateActivityConfigReadiness>> & {
    syntheticContent: boolean;
  }
> {
  const content = await evaluateActivityConfigReadiness(
    db,
    scenarioId,
    activityType,
  );
  const issues = [...content.issues];

  const [unitParent] = await db
    .select({
      publishedVersionId: learningUnits.publishedVersionId,
    })
    .from(scenarios)
    .innerJoin(learningUnits, eq(learningUnits.id, scenarios.unitId))
    .where(eq(scenarios.id, scenarioId))
    .limit(1);
  const [unitVersion] = unitParent?.publishedVersionId
    ? await db
        .select({
          id: learningUnitVersions.id,
          sealedAt: learningUnitVersions.sealedAt,
        })
        .from(learningUnitVersions)
        .where(eq(learningUnitVersions.id, unitParent.publishedVersionId))
        .limit(1)
    : [];
  const [scenarioVersion] = await db
    .select({
      id: scenarioVersions.id,
      sealedAt: scenarioVersions.sealedAt,
    })
    .from(scenarioVersions)
    .where(eq(scenarioVersions.scenarioId, scenarioId))
    .orderBy(desc(scenarioVersions.versionNo))
    .limit(1);

  const [cfg] = await db
    .select({
      id: activityConfigurations.id,
      publishedVersionId: activityConfigurations.publishedVersionId,
    })
    .from(activityConfigurations)
    .where(
      and(
        eq(activityConfigurations.scenarioId, scenarioId),
        eq(activityConfigurations.activityType, activityType),
      ),
    )
    .limit(1);
  const [draft] = cfg
    ? await db
        .select({ id: activityConfigurationVersions.id })
        .from(activityConfigurationVersions)
        .where(
          and(
            eq(activityConfigurationVersions.configurationId, cfg.id),
            isNull(activityConfigurationVersions.sealedAt),
          ),
        )
        .limit(1)
    : [];
  const targetVersionId = draft?.id ?? cfg?.publishedVersionId ?? null;
  let targetVersion:
    | {
        id: string;
        aiConfigurationVersionId: string | null;
        rubricVersionId: string | null;
      }
    | undefined;
  if (targetVersionId) {
    [targetVersion] = await db
      .select({
        id: activityConfigurationVersions.id,
        aiConfigurationVersionId:
          activityConfigurationVersions.aiConfigurationVersionId,
        rubricVersionId: aiConfigurationVersions.rubricVersionId,
      })
      .from(activityConfigurationVersions)
      .leftJoin(
        aiConfigurationVersions,
        eq(
          aiConfigurationVersions.id,
          activityConfigurationVersions.aiConfigurationVersionId,
        ),
      )
      .where(eq(activityConfigurationVersions.id, targetVersionId))
      .limit(1);
  }
  const aiConfigurationVersionId =
    targetVersion?.aiConfigurationVersionId ?? null;
  if (!aiConfigurationVersionId) {
    issues.push({
      code: 'AI_CONFIGURATION_REQUIRED',
      path: 'configuration.aiConfigurationVersionId',
      message:
        'An explicit sealed AI configuration version is required before publication',
    });
  } else {
    const binding = await validateAiConfigurationBinding(
      db,
      activityType,
      aiConfigurationVersionId,
    );
    if (!binding.ok) {
      issues.push({
        code: 'AI_CONFIGURATION_INVALID',
        path: 'configuration.aiConfigurationVersionId',
        message: binding.message,
      });
    }
  }

  let syntheticContent = false;
  if (
    unitVersion?.sealedAt &&
    scenarioVersion?.sealedAt &&
    targetVersion &&
    aiConfigurationVersionId &&
    targetVersion.rubricVersionId
  ) {
    const provenance = await resolveSyntheticProvenance(db, {
      activityType,
      unitVersionId: unitVersion.id,
      scenarioVersionId: scenarioVersion.id,
      configurationVersionId: targetVersion.id,
      aiConfigurationVersionId,
      rubricVersionId: targetVersion.rubricVersionId,
    });
    syntheticContent =
      provenance.status === 'authorized' && provenance.synthetic;
  }

  return {
    ...content,
    ready: issues.length === 0,
    issues,
    syntheticContent,
  };
}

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
      issues.push(
        ...verifiedFactDependencyIssues({
          simulationFacts: conv.simulationFacts,
          simulationEvents: conv.simulationEvents,
          objectiveRules: conv.objectiveRules,
        }),
      );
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

    const questions = await loadQuestionPool(db, targetVersionId);

    const eligibleTotal = questions.filter((q) => q.eligible).length;
    const eligibleReviewedAudio = questions.filter(
      (q) => q.eligible && hasReviewedQuestionAudio(q),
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

      // The runtime selector draws one compliant package per category, so each
      // category needs its own quorum of ready, reviewed audio. Aggregate audio
      // readiness must never satisfy a categorized bank on its own.
      const missingAudio: string[] = [];
      for (const questionType of CATEGORY_ORDER) {
        const reviewedAudio = eligibleQuestions.filter(
          (question) =>
            question.questionType === questionType &&
            hasReviewedQuestionAudio(question),
        ).length;
        if (reviewedAudio < QUESTION_CATEGORY_QUORUM[questionType]) {
          missingAudio.push(
            `${questionType} (${reviewedAudio}/${QUESTION_CATEGORY_QUORUM[questionType]})`,
          );
        }
      }
      if (missingAudio.length > 0) {
        issues.push({
          code: 'INSUFFICIENT_CATEGORY_AUDIO',
          path: 'questions',
          message: `Each category needs ready, reviewed TTS audio; insufficient: ${missingAudio.join(', ')}`,
        });
      }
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
        message: 'Language Boost subtype settings are missing',
      });
    }

    const pool = await loadVocabPool(db, targetVersionId);
    const eligibleRefs = pool.filter((r) => r.eligible).length;
    const readyRefs = pool.filter(isSelectableVocabCandidate).length;

    if (!vocab || vocab.itemCount === null) {
      issues.push({
        code: 'VOCAB_ITEM_COUNT_REQUIRED',
        path: 'configuration.itemCount',
        message: 'A positive Language Boost item count must be configured',
      });
    }
    if (!vocab || vocab.minimumScore === null) {
      issues.push({
        code: 'VOCAB_MINIMUM_SCORE_REQUIRED',
        path: 'configuration.minimumScore',
        message: 'A minimum pronunciation score must be configured',
      });
    }
    if (!vocab || vocab.maxAcademicAttempts === null) {
      issues.push({
        code: 'VOCAB_MAX_ATTEMPTS_REQUIRED',
        path: 'configuration.maxAcademicAttempts',
        message: 'Maximum academic attempts must be configured',
      });
    }
    if (!vocab || vocab.referenceAudioEnabled !== true) {
      issues.push({
        code: 'VOCAB_REFERENCE_AUDIO_REQUIRED',
        path: 'configuration.referenceAudioEnabled',
        message: 'Reviewed reference audio must be enabled for Language Boost',
      });
    }
    if (vocab) {
      if (
        vocab.itemCount !== null &&
        (!Number.isInteger(vocab.itemCount) || vocab.itemCount <= 0)
      ) {
        issues.push({
          code: 'VOCAB_ITEM_COUNT_INVALID',
          path: 'configuration.itemCount',
          message: 'Language Boost item count must be a positive integer',
        });
      }
      if (vocab.minimumScore !== null) {
        const minimumScore = Number(vocab.minimumScore);
        if (
          !Number.isFinite(minimumScore) ||
          minimumScore < 0 ||
          minimumScore > 100
        ) {
          issues.push({
            code: 'VOCAB_MINIMUM_SCORE_INVALID',
            path: 'configuration.minimumScore',
            message: 'Language Boost minimum score must be between 0 and 100',
          });
        }
      }
      if (
        vocab.maxAcademicAttempts !== null &&
        (!Number.isInteger(vocab.maxAcademicAttempts) ||
          vocab.maxAcademicAttempts <= 0)
      ) {
        issues.push({
          code: 'VOCAB_MAX_ATTEMPTS_INVALID',
          path: 'configuration.maxAcademicAttempts',
          message: 'Maximum academic attempts must be a positive integer',
        });
      }
      if (
        vocab.referenceAudioReplayLimit !== null &&
        (!Number.isInteger(vocab.referenceAudioReplayLimit) ||
          vocab.referenceAudioReplayLimit < 0)
      ) {
        issues.push({
          code: 'VOCAB_REFERENCE_REPLAY_INVALID',
          path: 'configuration.referenceAudioReplayLimit',
          message: 'Reference audio replay limit must be zero or greater',
        });
      }
    }
    if (eligibleRefs < 1) {
      issues.push({
        code: 'INSUFFICIENT_VOCAB_REFERENCES',
        path: 'references',
        message: 'At least 1 eligible vocabulary reference is required',
      });
    }
    if (vocab?.itemCount !== null && vocab?.itemCount !== undefined) {
      if (readyRefs < vocab.itemCount) {
        issues.push({
          code: 'INSUFFICIENT_VOCAB_AUDIO',
          path: 'references',
          message: `At least ${vocab.itemCount} eligible references need ready, reviewed, source-matching reference audio (found ${readyRefs})`,
        });
      }
    } else if (readyRefs < 1) {
      issues.push({
        code: 'INSUFFICIENT_VOCAB_AUDIO',
        path: 'references',
        message:
          'Eligible references need ready, reviewed, source-matching reference audio',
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
    const res = await evaluateActivityPublicationReadiness(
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
