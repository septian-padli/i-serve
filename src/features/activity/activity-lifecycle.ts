import { randomInt } from 'node:crypto';
import {
  and,
  asc,
  eq,
  isNotNull,
  sql,
  activityAnswers,
  activityConfigurationVersions,
  activityConfigurations,
  activityQuestions,
  activitySessionQuestions,
  activitySessions,
  aiConfigurationVersions,
  assessmentResults,
  learningAssets,
  learningUnitVersions,
  learningUnits,
  practiceSessions,
  rubricVersions,
  scenarioVersions,
  scenarios,
  spokenActivityConfigurations,
  temporaryEvidenceRefs,
  type DatabaseClient,
} from '../../infrastructure/database/client';
import {
  activitySessionSchema,
  answerSubmissionSchema,
  audioAccessSchema,
  sessionCreateSchema,
  type ActivitySession,
  type AnswerSubmission,
  type AudioAccess,
  type SessionCreate,
  type SessionStatus,
} from '../../contracts/dto';
import { type DomainFailure } from '../conversation/policy-gate';
import {
  createSessionSlug,
  requireIfMatch,
  sessionEtag,
} from '../conversation/session-etag';
import { buildSessionStatus } from '../conversation/session-read';
import { signScopedAudioAccessToken } from '../learning-content/asset-service';
import {
  SCOPED_AUDIO_URL_POLICY_VERSION,
  buildSignedReadUrlKey,
  scopedAudioUrlResolver,
} from '../learning-content/signed-audio-url-resolver';
import { loadQuestionPool } from '../learning-content/question-eligibility';
import { findQualifyingConversation } from './conversation-prerequisite';
import { selectCategorizedQuestionPackage } from './question-selection';
import {
  computeAudioSha256Hex,
  isWavMimeType,
  parsePcmWavBytes,
  type VerifiedPcmWav,
} from './audio-validation';
import { getAssetStorage } from '../../infrastructure/storage';
import { upsertTemporaryEvidenceRef } from '../../infrastructure/evidence/evidence-refs';
import type { TemporaryEvidenceStore } from '../../infrastructure/evidence/types';

type AppDb = DatabaseClient['db'];

const MAX_AUDIO_BYTES = 10 * 1024 * 1024;
export const DEFAULT_ACTIVITY_INACTIVITY_TIMEOUT_MS = 30 * 60 * 1000;
const EVIDENCE_TTL_MS = 35 * 60 * 1000;

const RESUMABLE_STATUS_SET = new Set(['created', 'active', 'interrupted']);

export function resolveActivityInactivityTimeoutMs(): number {
  const raw = process.env.ACTIVITY_INACTIVITY_TIMEOUT_MS;
  if (!raw) return DEFAULT_ACTIVITY_INACTIVITY_TIMEOUT_MS;
  const parsed = Number(raw);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    return DEFAULT_ACTIVITY_INACTIVITY_TIMEOUT_MS;
  }
  return Math.trunc(parsed);
}

/**
 * Checks whether a Catch the Point session has exceeded the inactivity limit,
 * preventing stale sessions from staying open for hours/days.
 */
export function isActivitySessionInactive(
  lastActivityAt: Date | null,
  startedAt: Date | null,
  createdAt: Date,
  nowMs: number = Date.now(),
  timeoutMs: number = resolveActivityInactivityTimeoutMs(),
): boolean {
  const reference = lastActivityAt ?? startedAt ?? createdAt;
  return nowMs - reference.getTime() > timeoutMs;
}

async function expireInactiveActivitySession(
  db: AppDb,
  params: { sessionId: string; currentRevision: number; now: Date },
): Promise<boolean> {
  const updated = await db
    .update(practiceSessions)
    .set({
      interactionStatus: 'finished',
      endReason: 'inactivity',
      endedAt: params.now,
      stateRevision: params.currentRevision + 1,
    })
    .where(
      and(
        eq(practiceSessions.id, params.sessionId),
        sql`${practiceSessions.interactionStatus} IN ('created', 'active', 'interrupted')`,
      ),
    )
    .returning({ id: practiceSessions.id });
  return updated.length > 0;
}

export type CreateActivitySessionResult =
  | { ok: true; session: ActivitySession; etag: string }
  | { ok: false; failure: DomainFailure };

export type AuthorizeAudioResult =
  | { ok: true; access: AudioAccess; etag: string }
  | { ok: false; failure: DomainFailure };

export type SubmitAnswerResult =
  | { ok: true; submission: AnswerSubmission; etag: string; replayed: boolean }
  | { ok: false; failure: DomainFailure };

export type GetAnswerResult =
  | { ok: true; submission: AnswerSubmission }
  | { ok: false; failure: DomainFailure };

export type FinishActivityResult =
  | { ok: true; status: SessionStatus; etag: string }
  | { ok: false; failure: DomainFailure };

function selectFiveDistinctQuestions<
  T extends { id: string; questionKey: string },
>(candidates: T[]): T[] {
  const byKey = new Map<string, T>();
  for (const item of candidates) {
    if (!byKey.has(item.questionKey)) {
      byKey.set(item.questionKey, item);
    }
  }
  const unique = [...byKey.values()];
  for (let i = unique.length - 1; i > 0; i -= 1) {
    const j = randomInt(0, i + 1);
    const tmp = unique[i];
    unique[i] = unique[j];
    unique[j] = tmp;
  }
  return unique.slice(0, 5);
}

function toAnswerSubmissionDto(
  row: typeof activityAnswers.$inferSelect,
  position: number,
  stateRevision: number,
): AnswerSubmission {
  return answerSubmissionSchema.parse({
    submissionNo: row.submissionNo,
    position,
    answerType: row.answerType,
    booleanValue: row.booleanValue,
    status: row.status,
    acceptedAt: row.acceptedAt ? row.acceptedAt.toISOString() : null,
    failureCode: row.failureCode,
    stateRevision: String(stateRevision),
  });
}

export async function loadActivitySessionDetail(
  db: AppDb,
  params: { studentId: string; sessionSlug: string },
): Promise<CreateActivitySessionResult> {
  const [row] = await db
    .select({
      id: practiceSessions.id,
      slug: practiceSessions.slug,
      activityType: practiceSessions.activityType,
      interactionStatus: practiceSessions.interactionStatus,
      endReason: practiceSessions.endReason,
      stateRevision: practiceSessions.stateRevision,
      startedAt: practiceSessions.startedAt,
      endedAt: practiceSessions.endedAt,
      lastActivityAt: practiceSessions.lastActivityAt,
      createdAt: practiceSessions.createdAt,
      updatedAt: practiceSessions.updatedAt,
      unitSlug: learningUnits.slug,
      unitTitle: learningUnitVersions.title,
      unitVersion: learningUnitVersions.versionNo,
      scenarioSlug: scenarios.slug,
      scenarioTitle: scenarioVersions.title,
      scenarioVersion: scenarioVersions.versionNo,
      configurationVersionId: activityConfigurationVersions.id,
      configurationVersion: activityConfigurationVersions.versionNo,
      aiConfigurationVersionId: practiceSessions.aiConfigurationVersionId,
      rubricVersionId: aiConfigurationVersions.rubricVersionId,
      showQuestionText: spokenActivityConfigurations.showQuestionText,
      replayLimit: spokenActivityConfigurations.replayLimit,
      maxAnswerDurationMs: spokenActivityConfigurations.maxAnswerDurationMs,
      maxAnswerSubmissions: spokenActivityConfigurations.maxAnswerSubmissions,
      assessmentStatus: assessmentResults.status,
      feedbackStatus: assessmentResults.feedbackStatus,
      finalScore: assessmentResults.finalScore,
    })
    .from(practiceSessions)
    .innerJoin(
      learningUnitVersions,
      eq(learningUnitVersions.id, practiceSessions.unitVersionId),
    )
    .innerJoin(learningUnits, eq(learningUnits.id, learningUnitVersions.unitId))
    .innerJoin(
      scenarioVersions,
      eq(scenarioVersions.id, practiceSessions.scenarioVersionId),
    )
    .innerJoin(scenarios, eq(scenarios.id, scenarioVersions.scenarioId))
    .innerJoin(
      activityConfigurationVersions,
      eq(
        activityConfigurationVersions.id,
        practiceSessions.activityConfigurationVersionId,
      ),
    )
    .innerJoin(
      spokenActivityConfigurations,
      eq(
        spokenActivityConfigurations.configurationVersionId,
        activityConfigurationVersions.id,
      ),
    )
    .innerJoin(
      aiConfigurationVersions,
      eq(aiConfigurationVersions.id, practiceSessions.aiConfigurationVersionId),
    )
    .leftJoin(
      assessmentResults,
      eq(assessmentResults.sessionId, practiceSessions.id),
    )
    .where(
      and(
        eq(practiceSessions.slug, params.sessionSlug),
        eq(practiceSessions.studentId, params.studentId),
      ),
    )
    .limit(1);

  if (!row) {
    return {
      ok: false,
      failure: {
        status: 404,
        code: 'RESOURCE_NOT_FOUND',
        detail: 'Practice session was not found',
      },
    };
  }

  if (row.activityType !== 'activity') {
    return {
      ok: false,
      failure: {
        status: 409,
        code: 'INVALID_TRANSITION',
        detail: 'Session is not a Catch the Point session',
      },
    };
  }

  if (!row.rubricVersionId) {
    return {
      ok: false,
      failure: {
        status: 409,
        code: 'ACADEMIC_POLICY_REQUIRED',
        detail: 'Session lacks a pinned rubric version',
      },
    };
  }

  if (
    RESUMABLE_STATUS_SET.has(row.interactionStatus) &&
    isActivitySessionInactive(row.lastActivityAt, row.startedAt, row.createdAt)
  ) {
    const expiredAt = new Date();
    const expired = await expireInactiveActivitySession(db, {
      sessionId: row.id,
      currentRevision: row.stateRevision,
      now: expiredAt,
    });
    if (expired) {
      row.interactionStatus = 'finished';
      row.endReason = 'inactivity';
      row.endedAt = expiredAt;
      row.stateRevision += 1;
    }
  }

  const slots = await db
    .select({
      slotId: activitySessionQuestions.id,
      position: activitySessionQuestions.position,
      playedCount: activitySessionQuestions.playedCount,
      questionText: activityQuestions.questionText,
      questionType: activityQuestions.questionType,
    })
    .from(activitySessionQuestions)
    .innerJoin(
      activityQuestions,
      eq(activityQuestions.id, activitySessionQuestions.questionId),
    )
    .where(eq(activitySessionQuestions.sessionId, row.id))
    .orderBy(asc(activitySessionQuestions.position));

  const acceptedRows = await db
    .select({
      sessionQuestionId: activityAnswers.sessionQuestionId,
      booleanValue: activityAnswers.booleanValue,
    })
    .from(activityAnswers)
    .innerJoin(
      activitySessionQuestions,
      eq(activitySessionQuestions.id, activityAnswers.sessionQuestionId),
    )
    .where(
      and(
        eq(activitySessionQuestions.sessionId, row.id),
        eq(activityAnswers.status, 'accepted'),
      ),
    );

  const acceptedBySlot = new Map(
    acceptedRows.map((accepted) => [
      accepted.sessionQuestionId,
      accepted.booleanValue,
    ]),
  );
  const revealText = row.showQuestionText === true;

  const questionSlots = slots.map((slot) => {
    const accepted = acceptedBySlot.has(slot.slotId);
    return {
      position: slot.position,
      questionType: slot.questionType,
      answerType:
        slot.questionType === 'true_false'
          ? ('boolean' as const)
          : ('audio' as const),
      questionText: revealText ? slot.questionText : null,
      playedCount: slot.playedCount,
      accepted,
      acceptedValue: accepted
        ? (acceptedBySlot.get(slot.slotId) ?? null)
        : null,
    };
  });

  const acceptedCount = questionSlots.filter((s) => s.accepted).length;
  const firstPending = questionSlots.find((s) => !s.accepted);

  const status = buildSessionStatus({
    slug: row.slug,
    activityType: row.activityType,
    interactionStatus: row.interactionStatus,
    endReason: row.endReason,
    stateRevision: row.stateRevision,
    startedAt: row.startedAt,
    endedAt: row.endedAt,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    assessmentStatus: row.assessmentStatus ?? null,
    feedbackStatus: row.feedbackStatus ?? null,
  });

  const session = activitySessionSchema.parse({
    activityType: 'activity',
    summary: {
      status,
      unitSlug: row.unitSlug,
      scenarioSlug: row.scenarioSlug,
      unitTitle: row.unitTitle,
      scenarioTitle: row.scenarioTitle,
      finalScore: row.assessmentStatus === 'completed' ? row.finalScore : null,
    },
    versions: {
      unitVersion: row.unitVersion,
      scenarioVersion: row.scenarioVersion,
      configurationVersion: row.configurationVersion,
      aiConfigurationVersionId: row.aiConfigurationVersionId,
      rubricVersionId: row.rubricVersionId,
    },
    limits: {
      replayLimit:
        process.env.NODE_ENV === 'development' ? null : row.replayLimit,
      maxAnswerDurationMs: row.maxAnswerDurationMs,
      maxAnswerSubmissions: row.maxAnswerSubmissions,
      showQuestionText: row.showQuestionText,
    },
    progress: {
      questions: questionSlots,
      acceptedCount,
      currentPosition: firstPending ? firstPending.position : null,
    },
  });

  return {
    ok: true,
    session,
    etag: sessionEtag(row.id, row.stateRevision),
  };
}

export async function createActivitySession(
  db: AppDb,
  params: {
    studentId: string;
    creationKey: string | null;
    rawBody: unknown;
  },
): Promise<CreateActivitySessionResult> {
  if (
    params.creationKey === null ||
    params.creationKey.length < 16 ||
    params.creationKey.length > 200
  ) {
    return {
      ok: false,
      failure: {
        status: 422,
        code: 'VALIDATION_FAILED',
        detail: 'Idempotency-Key header must be between 16 and 200 characters',
      },
    };
  }

  const parsed = sessionCreateSchema.safeParse(params.rawBody);
  if (!parsed.success) {
    return {
      ok: false,
      failure: {
        status: 422,
        code: 'VALIDATION_FAILED',
        detail: 'Invalid session creation payload',
        issues: parsed.error.issues.map((issue) => ({
          path: `/${issue.path.join('/')}`,
          code: issue.code,
          message: issue.message,
        })),
      },
    };
  }

  const input: SessionCreate = parsed.data;
  if (input.activityType !== 'activity') {
    return {
      ok: false,
      failure: {
        status: 422,
        code: 'VALIDATION_FAILED',
        detail: 'Expected activityType "activity"',
      },
    };
  }

  const creationKey = params.creationKey;
  const txOutcome = await db.transaction(
    async (
      tx,
    ): Promise<
      | { kind: 'created'; sessionSlug: string }
      | { kind: 'replay'; sessionSlug: string }
      | { kind: 'failure'; failure: DomainFailure }
    > => {
      // Same-key requests serialize before the lookup so a concurrent replay
      // observes the first attempt instead of hitting the unique key.
      await tx.execute(
        sql`SELECT pg_advisory_xact_lock(hashtext(${params.studentId}), hashtext(${creationKey}))`,
      );

      const [existing] = await tx
        .select({
          slug: practiceSessions.slug,
          activityType: practiceSessions.activityType,
          unitSlug: learningUnits.slug,
          scenarioSlug: scenarios.slug,
        })
        .from(practiceSessions)
        .innerJoin(
          learningUnitVersions,
          eq(learningUnitVersions.id, practiceSessions.unitVersionId),
        )
        .innerJoin(
          learningUnits,
          eq(learningUnits.id, learningUnitVersions.unitId),
        )
        .innerJoin(
          scenarioVersions,
          eq(scenarioVersions.id, practiceSessions.scenarioVersionId),
        )
        .innerJoin(scenarios, eq(scenarios.id, scenarioVersions.scenarioId))
        .where(
          and(
            eq(practiceSessions.studentId, params.studentId),
            eq(practiceSessions.creationKey, creationKey),
          ),
        )
        .limit(1);

      if (existing) {
        if (
          existing.activityType !== input.activityType ||
          existing.unitSlug !== input.unitSlug ||
          existing.scenarioSlug !== input.scenarioSlug
        ) {
          return {
            kind: 'failure',
            failure: {
              status: 409,
              code: 'IDEMPOTENCY_CONFLICT',
              detail:
                'Idempotency-Key was already used with a different session request',
            },
          };
        }
        return { kind: 'replay', sessionSlug: existing.slug };
      }

      const [unit] = await tx
        .select({
          id: learningUnits.id,
          publishedVersionId: learningUnits.publishedVersionId,
        })
        .from(learningUnits)
        .where(eq(learningUnits.slug, input.unitSlug))
        .limit(1);

      if (!unit) {
        return {
          kind: 'failure',
          failure: {
            status: 404,
            code: 'RESOURCE_NOT_FOUND',
            detail: 'Learning unit was not found',
          },
        };
      }
      if (!unit.publishedVersionId) {
        return {
          kind: 'failure',
          failure: {
            status: 409,
            code: 'CONTENT_NOT_AVAILABLE',
            detail: 'Learning unit is not published',
          },
        };
      }

      const [unitVersion] = await tx
        .select({
          id: learningUnitVersions.id,
          title: learningUnitVersions.title,
          sealedAt: learningUnitVersions.sealedAt,
        })
        .from(learningUnitVersions)
        .where(eq(learningUnitVersions.id, unit.publishedVersionId))
        .limit(1);

      if (!unitVersion || !unitVersion.sealedAt) {
        return {
          kind: 'failure',
          failure: {
            status: 409,
            code: 'CONTENT_NOT_AVAILABLE',
            detail: 'Learning unit version is not sealed',
          },
        };
      }

      const [scenario] = await tx
        .select({
          id: scenarios.id,
          slug: scenarios.slug,
          publishedVersionId: scenarios.publishedVersionId,
        })
        .from(scenarios)
        .where(
          and(
            eq(scenarios.unitId, unit.id),
            eq(scenarios.slug, input.scenarioSlug),
          ),
        )
        .limit(1);

      if (!scenario) {
        return {
          kind: 'failure',
          failure: {
            status: 404,
            code: 'RESOURCE_NOT_FOUND',
            detail: 'Scenario was not found',
          },
        };
      }
      if (!scenario.publishedVersionId) {
        return {
          kind: 'failure',
          failure: {
            status: 409,
            code: 'CONTENT_NOT_AVAILABLE',
            detail: 'Scenario is not published',
          },
        };
      }

      const [scenarioVersion] = await tx
        .select({
          id: scenarioVersions.id,
          sealedAt: scenarioVersions.sealedAt,
        })
        .from(scenarioVersions)
        .where(eq(scenarioVersions.id, scenario.publishedVersionId))
        .limit(1);

      if (!scenarioVersion || !scenarioVersion.sealedAt) {
        return {
          kind: 'failure',
          failure: {
            status: 409,
            code: 'CONTENT_NOT_AVAILABLE',
            detail: 'Scenario version is not sealed',
          },
        };
      }

      const [activityConfig] = await tx
        .select({
          id: activityConfigurations.id,
          enabled: activityConfigurations.enabled,
          publishedVersionId: activityConfigurations.publishedVersionId,
        })
        .from(activityConfigurations)
        .where(
          and(
            eq(activityConfigurations.scenarioId, scenario.id),
            eq(activityConfigurations.activityType, 'activity'),
          ),
        )
        .limit(1);

      if (
        !activityConfig ||
        !activityConfig.enabled ||
        !activityConfig.publishedVersionId
      ) {
        return {
          kind: 'failure',
          failure: {
            status: 409,
            code: 'CONTENT_NOT_AVAILABLE',
            detail: 'Catch the Point is not published or enabled',
          },
        };
      }

      const [configVersion] = await tx
        .select({
          id: activityConfigurationVersions.id,
          sealedAt: activityConfigurationVersions.sealedAt,
          aiConfigurationVersionId:
            activityConfigurationVersions.aiConfigurationVersionId,
          questionBankMode: spokenActivityConfigurations.questionBankMode,
        })
        .from(activityConfigurationVersions)
        .innerJoin(
          spokenActivityConfigurations,
          eq(
            spokenActivityConfigurations.configurationVersionId,
            activityConfigurationVersions.id,
          ),
        )
        .where(
          eq(
            activityConfigurationVersions.id,
            activityConfig.publishedVersionId,
          ),
        )
        .limit(1);

      if (
        !configVersion ||
        !configVersion.sealedAt ||
        !configVersion.aiConfigurationVersionId
      ) {
        return {
          kind: 'failure',
          failure: {
            status: 409,
            code: 'READINESS_FAILED',
            detail:
              'Catch the Point configuration is not sealed with AI bundle',
          },
        };
      }

      const [aiBundle] = await tx
        .select({
          id: aiConfigurationVersions.id,
          sealedAt: aiConfigurationVersions.sealedAt,
          rubricVersionId: aiConfigurationVersions.rubricVersionId,
        })
        .from(aiConfigurationVersions)
        .where(
          eq(
            aiConfigurationVersions.id,
            configVersion.aiConfigurationVersionId,
          ),
        )
        .limit(1);

      if (!aiBundle || !aiBundle.sealedAt || !aiBundle.rubricVersionId) {
        return {
          kind: 'failure',
          failure: {
            status: 409,
            code: 'ACADEMIC_POLICY_REQUIRED',
            detail:
              'Sealed AI bundle and rubric version are required before starting a session',
          },
        };
      }

      const [rubric] = await tx
        .select({
          id: rubricVersions.id,
          sourceReference: rubricVersions.sourceReference,
          sealedAt: rubricVersions.sealedAt,
        })
        .from(rubricVersions)
        .where(eq(rubricVersions.id, aiBundle.rubricVersionId))
        .limit(1);

      if (!rubric || !rubric.sealedAt) {
        return {
          kind: 'failure',
          failure: {
            status: 409,
            code: 'ACADEMIC_POLICY_REQUIRED',
            detail: 'Pinned rubric version must be sealed',
          },
        };
      }

      // Serialize concurrent creation for this Student and logical Scenario so
      // two attempts cannot both consume the same unused candidates or race on
      // cycle bookkeeping.
      await tx.execute(
        sql`SELECT pg_advisory_xact_lock(hashtext(${params.studentId}), hashtext(${scenario.id}))`,
      );

      let selected: Array<{ id: string }>;
      let prerequisiteConversationSessionId: string | null = null;

      if (configVersion.questionBankMode === 'categorized') {
        const conversation = await findQualifyingConversation(tx, {
          studentId: params.studentId,
          scenarioVersionId: scenarioVersion.id,
        });
        if (!conversation) {
          return {
            kind: 'failure',
            failure: {
              status: 409,
              code: 'CONVERSATION_PREREQUISITE_REQUIRED',
              detail:
                'Complete Meet the Guest for this scenario before starting Catch the Point',
            },
          };
        }
        prerequisiteConversationSessionId = conversation.sessionId;

        const pool = await loadQuestionPool(tx, configVersion.id);
        const selection = await selectCategorizedQuestionPackage(tx, {
          studentId: params.studentId,
          scenarioId: scenario.id,
          pool,
          prerequisiteConversationSessionId: conversation.sessionId,
          configurationVersionId: configVersion.id,
          scenarioSlug: scenario.slug,
        });
        if (!selection.ok) {
          return { kind: 'failure', failure: selection.failure };
        }
        selected = selection.slots.map((slot) => ({ id: slot.questionId }));
      } else {
        const eligibleCandidates = await tx
          .select({
            id: activityQuestions.id,
            questionKey: activityQuestions.questionKey,
          })
          .from(activityQuestions)
          .innerJoin(
            learningAssets,
            eq(learningAssets.id, activityQuestions.audioAssetId),
          )
          .where(
            and(
              eq(activityQuestions.configurationVersionId, configVersion.id),
              eq(activityQuestions.eligible, true),
              isNotNull(activityQuestions.audioAssetId),
              eq(learningAssets.state, 'ready'),
              isNotNull(learningAssets.reviewedAt),
            ),
          );
        selected = selectFiveDistinctQuestions(eligibleCandidates);
        if (selected.length !== 5) {
          return {
            kind: 'failure',
            failure: {
              status: 409,
              code: 'READINESS_FAILED',
              detail:
                'Catch the Point requires at least five distinct eligible questions with reviewed audio',
            },
          };
        }
      }

      const now = new Date();
      const sessionSlug = createSessionSlug();
      const [created] = await tx
        .insert(practiceSessions)
        .values({
          studentId: params.studentId,
          slug: sessionSlug,
          unitVersionId: unitVersion.id,
          scenarioVersionId: scenarioVersion.id,
          activityConfigurationVersionId: configVersion.id,
          activityType: 'activity',
          aiConfigurationVersionId: aiBundle.id,
          creationKey,
          interactionStatus: 'created',
          stateRevision: 0,
          synthetic: false,
        })
        .returning({ id: practiceSessions.id, slug: practiceSessions.slug });

      await tx.insert(activitySessions).values({
        sessionId: created.id,
        configurationVersionId: configVersion.id,
        prerequisiteConversationSessionId,
        selectionCompletedAt: now,
      });

      await tx.insert(activitySessionQuestions).values(
        selected.map((question, idx) => ({
          sessionId: created.id,
          configurationVersionId: configVersion.id,
          questionId: question.id,
          position: idx + 1,
        })),
      );

      return { kind: 'created', sessionSlug: created.slug };
    },
  );

  if (txOutcome.kind === 'failure') {
    return { ok: false, failure: txOutcome.failure };
  }

  return loadActivitySessionDetail(db, {
    studentId: params.studentId,
    sessionSlug: txOutcome.sessionSlug,
  });
}

export async function authorizeQuestionAudioPlayback(
  db: AppDb,
  params: {
    studentId: string;
    sessionSlug: string;
    position: number;
    ifMatchHeader: string | null;
  },
): Promise<AuthorizeAudioResult> {
  const precondition = requireIfMatch(params.ifMatchHeader);
  if (!precondition.ok) {
    return { ok: false, failure: precondition.failure };
  }

  const txOutcome = await db.transaction(
    async (
      tx,
    ): Promise<
      | {
          ok: true;
          assetId: string;
          objectKey: string;
          contentType: string;
          stateRevision: number;
          etag: string;
        }
      | { ok: false; failure: DomainFailure }
    > => {
      const rows = await tx.execute<{
        id: string;
        activity_type: string;
        interaction_status: string;
        state_revision: number | string;
        activity_configuration_version_id: string;
        last_activity_at: Date | null;
        started_at: Date | null;
        created_at: Date;
      }>(sql`
        SELECT id, activity_type, interaction_status, state_revision,
               activity_configuration_version_id, last_activity_at,
               started_at, created_at
          FROM app.practice_sessions
         WHERE slug = ${params.sessionSlug}
           AND student_id = ${params.studentId}
         FOR UPDATE
      `);

      const current = rows[0];
      if (!current) {
        return {
          ok: false,
          failure: {
            status: 404,
            code: 'RESOURCE_NOT_FOUND',
            detail: 'Practice session was not found',
          },
        };
      }
      if (current.activity_type !== 'activity') {
        return {
          ok: false,
          failure: {
            status: 409,
            code: 'INVALID_TRANSITION',
            detail: 'Question audio playback is valid only for Catch the Point',
          },
        };
      }

      const currentRevision = Number(current.state_revision);
      const currentEtag = sessionEtag(current.id, currentRevision);
      if (currentEtag !== precondition.etag) {
        return {
          ok: false,
          failure: {
            status: 412,
            code: 'STALE_VERSION',
            detail:
              'Session state revision changed; refresh status before retrying',
          },
        };
      }

      if (!['created', 'active'].includes(current.interaction_status)) {
        return {
          ok: false,
          failure: {
            status: 409,
            code: 'INVALID_TRANSITION',
            detail: 'Cannot play audio for a terminal session',
          },
        };
      }
      if (
        isActivitySessionInactive(
          current.last_activity_at,
          current.started_at,
          current.created_at,
        )
      ) {
        await tx
          .update(practiceSessions)
          .set({
            interactionStatus: 'finished',
            endReason: 'inactivity',
            endedAt: new Date(),
            stateRevision: currentRevision + 1,
          })
          .where(eq(practiceSessions.id, current.id));
        return {
          ok: false,
          failure: {
            status: 409,
            code: 'INVALID_TRANSITION',
            detail:
              'Catch the Point session expired due to inactivity; please start a new session',
          },
        };
      }

      const [spokenConfig] = await tx
        .select({
          replayLimit: spokenActivityConfigurations.replayLimit,
        })
        .from(spokenActivityConfigurations)
        .where(
          eq(
            spokenActivityConfigurations.configurationVersionId,
            current.activity_configuration_version_id,
          ),
        )
        .limit(1);

      const [slot] = await tx
        .select({
          slotId: activitySessionQuestions.id,
          playedCount: activitySessionQuestions.playedCount,
          audioAssetId: activityQuestions.audioAssetId,
        })
        .from(activitySessionQuestions)
        .innerJoin(
          activityQuestions,
          eq(activityQuestions.id, activitySessionQuestions.questionId),
        )
        .where(
          and(
            eq(activitySessionQuestions.sessionId, current.id),
            eq(activitySessionQuestions.position, params.position),
          ),
        )
        .limit(1);

      if (!slot || !slot.audioAssetId) {
        return {
          ok: false,
          failure: {
            status: 404,
            code: 'RESOURCE_NOT_FOUND',
            detail: 'Selected question slot or audio asset was not found',
          },
        };
      }

      const replayLimit =
        process.env.NODE_ENV === 'development'
          ? null
          : (spokenConfig?.replayLimit ?? null);
      if (replayLimit !== null && slot.playedCount >= replayLimit + 1) {
        return {
          ok: false,
          failure: {
            status: 409,
            code: 'RETRY_NOT_ALLOWED',
            detail: 'Question audio replay limit reached',
          },
        };
      }

      const [asset] = await tx
        .select({
          id: learningAssets.id,
          objectKey: learningAssets.objectKey,
          contentType: learningAssets.contentType,
          state: learningAssets.state,
        })
        .from(learningAssets)
        .where(eq(learningAssets.id, slot.audioAssetId))
        .limit(1);

      if (!asset || asset.state !== 'ready') {
        return {
          ok: false,
          failure: {
            status: 409,
            code: 'CONTENT_NOT_AVAILABLE',
            detail: 'Question audio asset is not ready',
          },
        };
      }

      await tx
        .update(activitySessionQuestions)
        .set({
          playedCount: sql`${activitySessionQuestions.playedCount} + 1`,
          firstPlayedAt: sql`COALESCE(${activitySessionQuestions.firstPlayedAt}, now())`,
        })
        .where(eq(activitySessionQuestions.id, slot.slotId));

      const nextRevision = Number(current.state_revision) + 1;
      await tx
        .update(practiceSessions)
        .set({
          interactionStatus: 'active',
          startedAt: sql`COALESCE(${practiceSessions.startedAt}, now())`,
          lastActivityAt: sql`now()`,
          stateRevision: nextRevision,
        })
        .where(eq(practiceSessions.id, current.id));

      return {
        ok: true,
        assetId: asset.id,
        objectKey: asset.objectKey,
        contentType: asset.contentType,
        stateRevision: nextRevision,
        etag: sessionEtag(current.id, nextRevision),
      };
    },
  );

  if (!txOutcome.ok) return txOutcome;
  const policyScope = `activity:${params.sessionSlug}:${params.position}`;
  const signed = await scopedAudioUrlResolver.resolve(
    buildSignedReadUrlKey({
      policyVersion: SCOPED_AUDIO_URL_POLICY_VERSION,
      scope: policyScope,
      studentId: params.studentId,
      assetId: txOutcome.assetId,
      objectKey: txOutcome.objectKey,
      contentType: txOutcome.contentType,
    }),
    async () => {
      const result = await getAssetStorage().createAccessUrl({
        assetId: txOutcome.assetId,
        objectKey: txOutcome.objectKey,
        contentType: txOutcome.contentType,
      });
      let accessUrl = result.url;
      if (
        accessUrl.includes(`/api/v1/assets/${txOutcome.assetId}/mock-content`)
      ) {
        const parsed = new URL(accessUrl);
        const expiresMs = result.expiresAt.getTime();
        parsed.searchParams.set('expires', String(expiresMs));
        parsed.searchParams.set('scope', policyScope);
        parsed.searchParams.set(
          'sig',
          signScopedAudioAccessToken({
            assetId: txOutcome.assetId,
            studentId: params.studentId,
            expiresMs,
            policyScope,
          }),
        );
        accessUrl = parsed.toString();
      }
      return { ...result, url: accessUrl };
    },
  );
  return {
    ok: true,
    access: audioAccessSchema.parse({
      url: signed.url,
      expiresAt: signed.expiresAt.toISOString(),
      contentType: signed.contentType,
      stateRevision: String(txOutcome.stateRevision),
    }),
    etag: txOutcome.etag,
  };
}
export async function submitActivityAnswer(
  db: AppDb,
  params: {
    studentId: string;
    sessionSlug: string;
    position: number;
    ifMatchHeader: string | null;
    idempotencyKey: string | null;
    audioFile: File | null;
    booleanAnswer: boolean | null;
    evidenceStore: TemporaryEvidenceStore;
  },
): Promise<SubmitAnswerResult> {
  if (
    params.idempotencyKey === null ||
    params.idempotencyKey.length < 16 ||
    params.idempotencyKey.length > 200
  ) {
    return {
      ok: false,
      failure: {
        status: 422,
        code: 'VALIDATION_FAILED',
        detail: 'Idempotency-Key header must be between 16 and 200 characters',
      },
    };
  }

  const precondition = requireIfMatch(params.ifMatchHeader);
  if (!precondition.ok) {
    return { ok: false, failure: precondition.failure };
  }

  if (params.audioFile === null && params.booleanAnswer === null) {
    return {
      ok: false,
      failure: {
        status: 422,
        code: 'VALIDATION_FAILED',
        detail:
          'A boolean JSON answer or a non-empty multipart audio file field "audio" is required',
      },
    };
  }
  if (params.audioFile !== null && params.booleanAnswer !== null) {
    return {
      ok: false,
      failure: {
        status: 422,
        code: 'VALIDATION_FAILED',
        detail: 'Submit either a boolean answer or audio, not both',
      },
    };
  }

  const submissionKey = params.idempotencyKey;

  const txOutcome = await db.transaction(
    async (
      tx,
    ): Promise<
      | {
          ok: true;
          sessionId: string;
          answerId: string;
          submission: AnswerSubmission;
          etag: string;
          replayed: boolean;
        }
      | { ok: false; failure: DomainFailure }
    > => {
      const rows = await tx.execute<{
        id: string;
        activity_type: string;
        interaction_status: string;
        state_revision: number | string;
        activity_configuration_version_id: string;
        last_activity_at: Date | null;
        started_at: Date | null;
        created_at: Date;
      }>(sql`
        SELECT id, activity_type, interaction_status, state_revision,
               activity_configuration_version_id, last_activity_at,
               started_at, created_at
          FROM app.practice_sessions
         WHERE slug = ${params.sessionSlug}
           AND student_id = ${params.studentId}
         FOR UPDATE
      `);

      const current = rows[0];
      if (!current) {
        return {
          ok: false,
          failure: {
            status: 404,
            code: 'RESOURCE_NOT_FOUND',
            detail: 'Practice session was not found',
          },
        };
      }
      const currentRevision = Number(current.state_revision);
      if (current.activity_type !== 'activity') {
        return {
          ok: false,
          failure: {
            status: 409,
            code: 'INVALID_TRANSITION',
            detail: 'Answer submission is valid only for Catch the Point',
          },
        };
      }

      const [slot] = await tx
        .select({
          id: activitySessionQuestions.id,
          questionType: activityQuestions.questionType,
        })
        .from(activitySessionQuestions)
        .innerJoin(
          activityQuestions,
          eq(activityQuestions.id, activitySessionQuestions.questionId),
        )
        .where(
          and(
            eq(activitySessionQuestions.sessionId, current.id),
            eq(activitySessionQuestions.position, params.position),
          ),
        )
        .limit(1);

      if (!slot) {
        return {
          ok: false,
          failure: {
            status: 404,
            code: 'RESOURCE_NOT_FOUND',
            detail: 'Question slot was not found',
          },
        };
      }

      // The pinned question decides the modality; the client cannot claim one.
      const isBooleanSlot = slot.questionType === 'true_false';
      if (isBooleanSlot && params.booleanAnswer === null) {
        return {
          ok: false,
          failure: {
            status: 415,
            code: 'MEDIA_NOT_SUPPORTED',
            detail:
              'True/False slots require a JSON boolean answer; audio is not accepted',
          },
        };
      }
      if (!isBooleanSlot && params.booleanAnswer !== null) {
        return {
          ok: false,
          failure: {
            status: 415,
            code: 'MEDIA_NOT_SUPPORTED',
            detail:
              'Spoken slots require audio; a boolean answer is not accepted',
          },
        };
      }

      let audioBytes: Uint8Array | null = null;
      let normalizedMime: string | null = null;
      let verifiedAudio: VerifiedPcmWav | null = null;
      let audioSha256: string | null = null;
      if (!isBooleanSlot) {
        const file = params.audioFile;
        if (!file || file.size <= 0) {
          return {
            ok: false,
            failure: {
              status: 422,
              code: 'VALIDATION_FAILED',
              detail:
                'Non-empty multipart audio file field "audio" is required for spoken slots',
            },
          };
        }
        if (file.size > MAX_AUDIO_BYTES) {
          return {
            ok: false,
            failure: {
              status: 413,
              code: 'PAYLOAD_TOO_LARGE',
              detail: 'Audio upload exceeds maximum allowed byte size',
            },
          };
        }
        normalizedMime = (file.type || 'application/octet-stream')
          .split(';', 1)[0]
          .trim()
          .toLowerCase();
        if (!isWavMimeType(normalizedMime)) {
          return {
            ok: false,
            failure: {
              status: 415,
              code: 'MEDIA_NOT_SUPPORTED',
              detail: `Unsupported audio media type: ${normalizedMime}; PCM WAV is required`,
            },
          };
        }
        audioBytes = new Uint8Array(await file.arrayBuffer());
        const parsedWav = parsePcmWavBytes(audioBytes);
        if (!parsedWav.ok) {
          return {
            ok: false,
            failure: {
              status: 415,
              code: 'MEDIA_NOT_SUPPORTED',
              detail: `Invalid PCM WAV audio: ${parsedWav.reason}`,
            },
          };
        }
        verifiedAudio = parsedWav;
        audioSha256 = computeAudioSha256Hex(audioBytes);
      }
      const [existingByKey] = await tx
        .select()
        .from(activityAnswers)
        .where(
          and(
            eq(activityAnswers.sessionQuestionId, slot.id),
            eq(activityAnswers.submissionKey, submissionKey),
          ),
        )
        .limit(1);

      if (existingByKey) {
        if (isBooleanSlot) {
          if (
            existingByKey.answerType !== 'boolean' ||
            existingByKey.booleanValue !== params.booleanAnswer
          ) {
            return {
              ok: false,
              failure: {
                status: 409,
                code: 'IDEMPOTENCY_CONFLICT',
                detail:
                  'Idempotency-Key was already used with a different answer value',
              },
            };
          }
        } else {
          const [evidenceRef] = await tx
            .select({
              byteSize: temporaryEvidenceRefs.byteSize,
              contentType: temporaryEvidenceRefs.contentType,
            })
            .from(temporaryEvidenceRefs)
            .where(eq(temporaryEvidenceRefs.activityAnswerId, existingByKey.id))
            .limit(1);
          const verified = verifiedAudio;
          const digestDiffers =
            existingByKey.audioSha256 !== null
              ? existingByKey.audioSha256 !== audioSha256
              : false;
          const legacyMetadataDiffers =
            existingByKey.audioSha256 === null &&
            (existingByKey.durationMs !== verified?.durationMs ||
              !evidenceRef ||
              evidenceRef.byteSize !== audioBytes!.byteLength ||
              evidenceRef.contentType !== normalizedMime);
          const differs =
            verified === null ||
            existingByKey.answerType !== 'audio' ||
            digestDiffers ||
            legacyMetadataDiffers;
          if (differs) {
            return {
              ok: false,
              failure: {
                status: 409,
                code: 'IDEMPOTENCY_CONFLICT',
                detail:
                  'Idempotency-Key was already used with a different audio payload',
              },
            };
          }
        }
        return {
          ok: true,
          sessionId: current.id,
          answerId: existingByKey.id,
          submission: toAnswerSubmissionDto(
            existingByKey,
            params.position,
            currentRevision,
          ),
          etag: sessionEtag(current.id, currentRevision),
          replayed: true,
        };
      }

      const currentEtag = sessionEtag(current.id, currentRevision);
      if (currentEtag !== precondition.etag) {
        return {
          ok: false,
          failure: {
            status: 412,
            code: 'STALE_VERSION',
            detail:
              'Session state revision changed; refresh status before retrying',
          },
        };
      }

      if (!['created', 'active'].includes(current.interaction_status)) {
        return {
          ok: false,
          failure: {
            status: 409,
            code: 'INVALID_TRANSITION',
            detail: 'Cannot submit answers to a terminal session',
          },
        };
      }
      if (
        isActivitySessionInactive(
          current.last_activity_at,
          current.started_at,
          current.created_at,
        )
      ) {
        await tx
          .update(practiceSessions)
          .set({
            interactionStatus: 'finished',
            endReason: 'inactivity',
            endedAt: new Date(),
            stateRevision: currentRevision + 1,
          })
          .where(eq(practiceSessions.id, current.id));
        return {
          ok: false,
          failure: {
            status: 409,
            code: 'INVALID_TRANSITION',
            detail:
              'Catch the Point session expired due to inactivity; please start a new session',
          },
        };
      }

      const [spokenConfig] = await tx
        .select({
          maxAnswerSubmissions:
            spokenActivityConfigurations.maxAnswerSubmissions,
          maxAnswerDurationMs: spokenActivityConfigurations.maxAnswerDurationMs,
        })
        .from(spokenActivityConfigurations)
        .where(
          eq(
            spokenActivityConfigurations.configurationVersionId,
            current.activity_configuration_version_id,
          ),
        )
        .limit(1);

      if (verifiedAudio) {
        const maxDuration = spokenConfig?.maxAnswerDurationMs ?? null;
        if (maxDuration !== null && verifiedAudio.durationMs > maxDuration) {
          return {
            ok: false,
            failure: {
              status: 422,
              code: 'VALIDATION_FAILED',
              detail: `Answer duration exceeds the configured ${maxDuration}ms limit`,
            },
          };
        }
      }

      const priorAnswers = await tx
        .select({
          id: activityAnswers.id,
          submissionNo: activityAnswers.submissionNo,
          status: activityAnswers.status,
        })
        .from(activityAnswers)
        .where(eq(activityAnswers.sessionQuestionId, slot.id));

      const maxSubs = spokenConfig?.maxAnswerSubmissions ?? null;
      if (maxSubs !== null && priorAnswers.length >= maxSubs) {
        return {
          ok: false,
          failure: {
            status: 409,
            code: 'RETRY_NOT_ALLOWED',
            detail: 'Maximum answer submission limit reached for this question',
          },
        };
      }

      const nextSubmissionNo =
        priorAnswers.reduce((max, row) => Math.max(max, row.submissionNo), 0) +
        1;

      await tx
        .update(activityAnswers)
        .set({ status: 'superseded' })
        .where(
          and(
            eq(activityAnswers.sessionQuestionId, slot.id),
            eq(activityAnswers.status, 'accepted'),
          ),
        );

      const now = new Date();
      const [inserted] = await tx
        .insert(activityAnswers)
        .values({
          sessionQuestionId: slot.id,
          submissionKey,
          submissionNo: nextSubmissionNo,
          answerType: isBooleanSlot ? 'boolean' : 'audio',
          booleanValue: isBooleanSlot ? params.booleanAnswer : null,
          status: 'accepted',
          submittedAt: now,
          acceptedAt: now,
          durationMs: verifiedAudio ? verifiedAudio.durationMs : null,
          audioSha256,
        })
        .returning();

      if (
        audioBytes !== null &&
        normalizedMime !== null &&
        verifiedAudio !== null
      ) {
        const stored = await params.evidenceStore.appendStudentAudio(
          current.id,
          params.position,
          audioBytes,
          {
            startMs: 0,
            endMs: verifiedAudio.durationMs,
            sampleRateHz: verifiedAudio.sampleRateHz,
            channels: verifiedAudio.channels,
            ttlMs: EVIDENCE_TTL_MS,
          },
        );

        await upsertTemporaryEvidenceRef(tx, {
          sessionId: current.id,
          activityAnswerId: inserted.id,
          kind: 'student_audio',
          locator: `${stored.locator}#slot-${params.position}-sub-${nextSubmissionNo}`,
          byteSize: audioBytes.byteLength,
          contentType: normalizedMime,
          expiresAt: stored.expiresAt,
        });
      }

      const nextRevision = currentRevision + 1;
      await tx
        .update(practiceSessions)
        .set({
          interactionStatus: 'active',
          startedAt: sql`COALESCE(${practiceSessions.startedAt}, now())`,
          lastActivityAt: sql`now()`,
          stateRevision: nextRevision,
        })
        .where(eq(practiceSessions.id, current.id));

      return {
        ok: true,
        sessionId: current.id,
        answerId: inserted.id,
        submission: toAnswerSubmissionDto(
          inserted,
          params.position,
          nextRevision,
        ),
        etag: sessionEtag(current.id, nextRevision),
        replayed: false,
      };
    },
  );

  if (!txOutcome.ok) return txOutcome;

  return {
    ok: true,
    submission: txOutcome.submission,
    etag: txOutcome.etag,
    replayed: txOutcome.replayed,
  };
}

export async function getActivityAnswer(
  db: AppDb,
  params: {
    studentId: string;
    sessionSlug: string;
    position: number;
    submissionNo: number;
  },
): Promise<GetAnswerResult> {
  const [row] = await db
    .select({
      answer: activityAnswers,
      stateRevision: practiceSessions.stateRevision,
    })
    .from(activityAnswers)
    .innerJoin(
      activitySessionQuestions,
      eq(activitySessionQuestions.id, activityAnswers.sessionQuestionId),
    )
    .innerJoin(
      practiceSessions,
      eq(practiceSessions.id, activitySessionQuestions.sessionId),
    )
    .where(
      and(
        eq(practiceSessions.slug, params.sessionSlug),
        eq(practiceSessions.studentId, params.studentId),
        eq(practiceSessions.activityType, 'activity'),
        eq(activitySessionQuestions.position, params.position),
        eq(activityAnswers.submissionNo, params.submissionNo),
      ),
    )
    .limit(1);

  if (!row) {
    return {
      ok: false,
      failure: {
        status: 404,
        code: 'RESOURCE_NOT_FOUND',
        detail: 'Answer submission was not found',
      },
    };
  }

  return {
    ok: true,
    submission: toAnswerSubmissionDto(
      row.answer,
      params.position,
      row.stateRevision,
    ),
  };
}

export async function lookupActivityAnswer(
  db: AppDb,
  params: {
    studentId: string;
    sessionSlug: string;
    position: number;
    idempotencyKey: string | null;
  },
): Promise<GetAnswerResult> {
  if (
    params.idempotencyKey === null ||
    params.idempotencyKey.length < 16 ||
    params.idempotencyKey.length > 200
  ) {
    return {
      ok: false,
      failure: {
        status: 422,
        code: 'VALIDATION_FAILED',
        detail: 'Idempotency-Key header must be between 16 and 200 characters',
      },
    };
  }

  const [row] = await db
    .select({
      answer: activityAnswers,
      stateRevision: practiceSessions.stateRevision,
    })
    .from(activityAnswers)
    .innerJoin(
      activitySessionQuestions,
      eq(activitySessionQuestions.id, activityAnswers.sessionQuestionId),
    )
    .innerJoin(
      practiceSessions,
      eq(practiceSessions.id, activitySessionQuestions.sessionId),
    )
    .where(
      and(
        eq(practiceSessions.slug, params.sessionSlug),
        eq(practiceSessions.studentId, params.studentId),
        eq(practiceSessions.activityType, 'activity'),
        eq(activitySessionQuestions.position, params.position),
        eq(activityAnswers.submissionKey, params.idempotencyKey),
      ),
    )
    .limit(1);

  if (!row) {
    return {
      ok: false,
      failure: {
        status: 404,
        code: 'RESOURCE_NOT_FOUND',
        detail: 'No answer submission found for the supplied Idempotency-Key',
      },
    };
  }

  return {
    ok: true,
    submission: toAnswerSubmissionDto(
      row.answer,
      params.position,
      row.stateRevision,
    ),
  };
}

export async function finishActivitySession(
  db: AppDb,
  params: {
    studentId: string;
    sessionSlug: string;
    ifMatchHeader: string | null;
    onFinished?: (sessionId: string) => Promise<void>;
  },
): Promise<FinishActivityResult> {
  const precondition = requireIfMatch(params.ifMatchHeader);
  if (!precondition.ok) {
    return { ok: false, failure: precondition.failure };
  }

  const txOutcome = await db.transaction(
    async (
      tx,
    ): Promise<
      | {
          kind: 'ok';
          sessionId: string;
          newlyFinished: boolean;
          status: SessionStatus;
          etag: string;
        }
      | { kind: 'failure'; failure: DomainFailure }
    > => {
      const rows = await tx.execute<{
        id: string;
        slug: string;
        activity_type: string;
        interaction_status: string;
        end_reason: string | null;
        state_revision: number | string;
        ai_configuration_version_id: string;
        last_activity_at: Date | null;
        started_at: Date | null;
        ended_at: Date | null;
        created_at: Date;
        updated_at: Date;
      }>(sql`
        SELECT id, slug, activity_type, interaction_status, end_reason,
               state_revision, ai_configuration_version_id, last_activity_at,
               started_at, ended_at, created_at, updated_at
          FROM app.practice_sessions
         WHERE slug = ${params.sessionSlug}
           AND student_id = ${params.studentId}
         FOR UPDATE
      `);

      const current = rows[0];
      if (!current) {
        return {
          kind: 'failure',
          failure: {
            status: 404,
            code: 'RESOURCE_NOT_FOUND',
            detail: 'Practice session was not found',
          },
        };
      }
      if (current.activity_type !== 'activity') {
        return {
          kind: 'failure',
          failure: {
            status: 409,
            code: 'INVALID_TRANSITION',
            detail: 'Session is not a Catch the Point session',
          },
        };
      }

      const currentRevision = Number(current.state_revision);
      const currentEtag = sessionEtag(current.id, currentRevision);
      if (currentEtag !== precondition.etag) {
        return {
          kind: 'failure',
          failure: {
            status: 412,
            code: 'STALE_VERSION',
            detail:
              'Session state revision changed; refresh status before retrying',
          },
        };
      }

      if (current.interaction_status === 'finished') {
        const [assessment] = await tx
          .select({
            status: assessmentResults.status,
            feedbackStatus: assessmentResults.feedbackStatus,
          })
          .from(assessmentResults)
          .where(eq(assessmentResults.sessionId, current.id))
          .limit(1);

        return {
          kind: 'ok',
          sessionId: current.id,
          newlyFinished: false,
          status: buildSessionStatus({
            slug: current.slug,
            activityType: current.activity_type,
            interactionStatus: current.interaction_status,
            endReason: current.end_reason,
            stateRevision: currentRevision,
            startedAt: current.started_at,
            endedAt: current.ended_at,
            createdAt: current.created_at,
            updatedAt: current.updated_at,
            assessmentStatus: assessment?.status ?? null,
            feedbackStatus: assessment?.feedbackStatus ?? null,
          }),
          etag: currentEtag,
        };
      }

      if (
        current.interaction_status === 'cancelled' ||
        current.interaction_status === 'failed'
      ) {
        return {
          kind: 'failure',
          failure: {
            status: 409,
            code: 'INVALID_TRANSITION',
            detail: 'Cannot finish a cancelled or failed session',
          },
        };
      }
      if (
        RESUMABLE_STATUS_SET.has(current.interaction_status) &&
        isActivitySessionInactive(
          current.last_activity_at,
          current.started_at,
          current.created_at,
        )
      ) {
        await tx
          .update(practiceSessions)
          .set({
            interactionStatus: 'finished',
            endReason: 'inactivity',
            endedAt: new Date(),
            stateRevision: currentRevision + 1,
          })
          .where(eq(practiceSessions.id, current.id));
        return {
          kind: 'failure',
          failure: {
            status: 409,
            code: 'INVALID_TRANSITION',
            detail:
              'Catch the Point session expired due to inactivity; please start a new session',
          },
        };
      }

      const acceptedRows = await tx
        .select({ id: activityAnswers.id })
        .from(activityAnswers)
        .innerJoin(
          activitySessionQuestions,
          eq(activitySessionQuestions.id, activityAnswers.sessionQuestionId),
        )
        .where(
          and(
            eq(activitySessionQuestions.sessionId, current.id),
            eq(activityAnswers.status, 'accepted'),
          ),
        );

      if (acceptedRows.length !== 5) {
        return {
          kind: 'failure',
          failure: {
            status: 409,
            code: 'INVALID_TRANSITION',
            detail:
              'Catch the Point requires accepted responses for all five questions before finishing',
          },
        };
      }

      const [aiBundle] = await tx
        .select({ rubricVersionId: aiConfigurationVersions.rubricVersionId })
        .from(aiConfigurationVersions)
        .where(
          eq(aiConfigurationVersions.id, current.ai_configuration_version_id),
        )
        .limit(1);

      if (!aiBundle?.rubricVersionId) {
        return {
          kind: 'failure',
          failure: {
            status: 409,
            code: 'ACADEMIC_POLICY_REQUIRED',
            detail: 'Session lacks a pinned rubric version',
          },
        };
      }

      const [updated] = await tx
        .update(practiceSessions)
        .set({
          interactionStatus: 'finished',
          endReason: 'all_answers',
          startedAt: sql`COALESCE(${practiceSessions.startedAt}, now())`,
          endedAt: sql`now()`,
          lastActivityAt: sql`now()`,
          stateRevision: currentRevision + 1,
        })
        .where(eq(practiceSessions.id, current.id))
        .returning();

      await tx
        .insert(assessmentResults)
        .values({
          sessionId: current.id,
          rubricVersionId: aiBundle.rubricVersionId,
          aiConfigurationVersionId: current.ai_configuration_version_id,
          status: 'pending',
          feedbackStatus: 'pending',
        })
        .onConflictDoNothing({ target: assessmentResults.sessionId });

      return {
        kind: 'ok',
        sessionId: current.id,
        newlyFinished: true,
        status: buildSessionStatus({
          slug: updated.slug,
          activityType: updated.activityType,
          interactionStatus: updated.interactionStatus,
          endReason: updated.endReason,
          stateRevision: updated.stateRevision,
          startedAt: updated.startedAt,
          endedAt: updated.endedAt,
          createdAt: updated.createdAt,
          updatedAt: updated.updatedAt,
          assessmentStatus: 'pending',
          feedbackStatus: 'pending',
        }),
        etag: sessionEtag(updated.id, updated.stateRevision),
      };
    },
  );

  if (txOutcome.kind === 'failure') {
    return { ok: false, failure: txOutcome.failure };
  }

  if (txOutcome.newlyFinished && params.onFinished) {
    await params.onFinished(txOutcome.sessionId);
  }

  return {
    ok: true,
    status: txOutcome.status,
    etag: txOutcome.etag,
  };
}
