import { z } from 'zod';
import {
  and,
  asc,
  desc,
  eq,
  sql,
  activityConfigurationVersions,
  activityConfigurations,
  aiConfigurationVersions,
  aiUsageRecords,
  assessmentResults,
  learningAssets,
  learningUnitVersions,
  learningUnits,
  practiceSessions,
  rubricVersions,
  scenarioVersions,
  scenarios,
  speechAssessments,
  vocabConfigurations,
  vocabItemAttempts,
  vocabReferences,
  vocabSessionItems,
  vocabSessions,
  type DatabaseClient,
} from '../../infrastructure/database/client';
import {
  audioAccessSchema,
  sessionCreateSchema,
  speechMetricsSchema,
  vocabAttemptSchema,
  vocabSessionSchema,
  wordMetricSchema,
  type AudioAccess,
  type SessionStatus,
  type SpeechMetrics,
  type VocabAttempt,
  type VocabSession,
} from '../../contracts/dto';
import { getSharedSpeechAssessmentAdapter } from '../../infrastructure/ai/runtime';
import type { SpeechAssessmentAdapter } from '../../infrastructure/ai/speech/types';
import { getAssetStorage } from '../../infrastructure/storage';
import {
  computeAudioSha256Hex,
  isWavMimeType,
  parsePcmWavBytes,
} from '../activity/audio-validation';
import {
  expectedVocabAudioSourceDigest,
  loadSelectableVocabPool,
} from '../learning-content/vocab-eligibility';
import { isReusableAudioForItem } from '../learning-content/audio-reuse-validation';
import { selectVocabReferences } from './vocab-selection';
import {
  assertVocabScoringAllowed,
  classifyVocabItemOutcome,
  decideVocabAssessment,
  formatVocabDecimal,
  validateVocabAssessmentPolicy,
} from './vocab-scoring';
import {
  assertConversationCreationAllowed,
  type DomainFailure,
} from '../conversation/policy-gate';
import { resolveSyntheticProvenance } from '../conversation/synthetic-provenance';
import { requireActiveResearchConsent } from '../privacy/research-consent';
import {
  effectiveCapabilityProvider,
  recordedProvider,
} from '../../infrastructure/ai/provider-identity';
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

type AppDb = DatabaseClient['db'];

const MAX_AUDIO_BYTES = 10 * 1024 * 1024;
const wordsArraySchema = z.array(wordMetricSchema);

export type CreateVocabSessionResult =
  | { ok: true; session: VocabSession; etag: string }
  | { ok: false; failure: DomainFailure };

export type AuthorizeVocabAudioResult =
  | { ok: true; access: AudioAccess; etag: string }
  | { ok: false; failure: DomainFailure };

export type SubmitVocabAttemptResult =
  | { ok: true; attempt: VocabAttempt; etag: string; replayed: boolean }
  | { ok: false; failure: DomainFailure };

export type GetVocabAttemptResult =
  { ok: true; attempt: VocabAttempt } | { ok: false; failure: DomainFailure };

export type FinishVocabResult =
  | { ok: true; status: SessionStatus; etag: string }
  | { ok: false; failure: DomainFailure };

// Decimal formatting uses exact string normalization in vocab-scoring.ts.

export function extractWordsFromMetricsDetails(
  metricsDetails: unknown,
): SpeechMetrics['words'] {
  if (!metricsDetails || typeof metricsDetails !== 'object') return [];
  const wordsRaw = (metricsDetails as { words?: unknown }).words;
  const parsed = wordsArraySchema.safeParse(wordsRaw);
  return parsed.success ? parsed.data : [];
}

function buildRuleBasedVocabFeedback(params: {
  referenceText: string;
  itemScore: string;
  minimumScore: number;
  meetsThreshold: boolean;
  accuracyScore: string | null;
  fluencyScore: string | null;
  completenessScore: string | null;
}): string {
  const parts: string[] = [
    params.meetsThreshold
      ? `Passed "${params.referenceText}" with score ${params.itemScore} (minimum ${formatVocabDecimal(params.minimumScore)}).`
      : `Score ${params.itemScore} is below the minimum ${formatVocabDecimal(params.minimumScore)} for "${params.referenceText}".`,
  ];
  const metricNotes: string[] = [];
  if (params.accuracyScore !== null) {
    metricNotes.push(`accuracy ${params.accuracyScore}`);
  }
  if (params.fluencyScore !== null) {
    metricNotes.push(`fluency ${params.fluencyScore}`);
  }
  if (params.completenessScore !== null) {
    metricNotes.push(`completeness ${params.completenessScore}`);
  }
  if (metricNotes.length > 0) {
    parts.push(`Measured ${metricNotes.join(', ')}.`);
  }
  return parts.join(' ');
}

function toVocabAttemptDto(
  row: typeof vocabItemAttempts.$inferSelect,
  speechRow: typeof speechAssessments.$inferSelect | null,
  position: number,
  stateRevision: number,
): VocabAttempt {
  const isPending = row.status === 'pending' || row.status === 'processing';
  const metrics =
    speechRow && speechRow.status !== 'technical_failed'
      ? speechMetricsSchema.parse({
          accuracyScore: speechRow.accuracyScore,
          fluencyScore: speechRow.fluencyScore,
          completenessScore: speechRow.completenessScore,
          prosodyScore: speechRow.prosodyScore,
          pronunciationScore: speechRow.pronunciationScore,
          words: extractWordsFromMetricsDetails(speechRow.metricsDetails),
        })
      : null;

  const normalizedScore =
    row.itemScore !== null ? formatVocabDecimal(Number(row.itemScore)) : null;

  return vocabAttemptSchema.parse({
    position,
    submissionNo: row.submissionNo,
    academicAttemptNo: row.academicAttemptNo,
    status: row.status,
    itemScore: row.status === 'assessed' ? normalizedScore : null,
    meetsThreshold: row.status === 'assessed' ? row.meetsThreshold : null,
    feedback: row.feedback,
    metrics,
    stateRevision: String(stateRevision),
    assessedAt: isPending
      ? null
      : (row.assessedAt ?? row.updatedAt ?? row.submittedAt).toISOString(),
  });
}

export async function loadVocabSessionDetail(
  db: AppDb,
  params: { studentId: string; sessionSlug: string },
): Promise<CreateVocabSessionResult> {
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
      targetItemCount: vocabSessions.targetItemCount,
      referenceAudioEnabled: vocabConfigurations.referenceAudioEnabled,
      referenceAudioReplayLimit: vocabConfigurations.referenceAudioReplayLimit,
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
    .innerJoin(vocabSessions, eq(vocabSessions.sessionId, practiceSessions.id))
    .innerJoin(
      vocabConfigurations,
      eq(
        vocabConfigurations.configurationVersionId,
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

  if (row.activityType !== 'vocab_focus') {
    return {
      ok: false,
      failure: {
        status: 409,
        code: 'INVALID_TRANSITION',
        detail: 'Session is not a Language Boost session',
      },
    };
  }

  const slotRows = await db
    .select({
      itemId: vocabSessionItems.id,
      position: vocabSessionItems.position,
      status: vocabSessionItems.status,
      audioPlayedCount: vocabSessionItems.audioPlayedCount,
      referenceText: vocabReferences.referenceText,
      textKind: vocabReferences.textKind,
      audioAssetId: vocabReferences.audioAssetId,
      assetKind: learningAssets.kind,
      assetState: learningAssets.state,
      assetReviewedAt: learningAssets.reviewedAt,
      assetSourceDigest: learningAssets.sourceDigest,
      assetMetadata: learningAssets.generationMetadata,
    })
    .from(vocabSessionItems)
    .innerJoin(
      vocabReferences,
      eq(vocabReferences.id, vocabSessionItems.referenceId),
    )
    .leftJoin(
      learningAssets,
      eq(learningAssets.id, vocabReferences.audioAssetId),
    )
    .where(eq(vocabSessionItems.sessionId, row.id))
    .orderBy(asc(vocabSessionItems.position));

  const attemptCounts = await db
    .select({
      itemId: vocabItemAttempts.itemId,
      count: sql<number | string>`count(*)`,
    })
    .from(vocabItemAttempts)
    .innerJoin(
      vocabSessionItems,
      eq(vocabSessionItems.id, vocabItemAttempts.itemId),
    )
    .where(
      and(
        eq(vocabSessionItems.sessionId, row.id),
        sql`${vocabItemAttempts.academicAttemptNo} IS NOT NULL`,
      ),
    )
    .groupBy(vocabItemAttempts.itemId);

  const countByItem = new Map<string, number>();
  for (const entry of attemptCounts) {
    countByItem.set(entry.itemId, Number(entry.count));
  }

  const allowAudio = row.referenceAudioEnabled === true;
  const items = slotRows.map((slot) => ({
    position: slot.position,
    referenceText: slot.referenceText,
    textKind: slot.textKind,
    status: slot.status,
    academicAttempts: countByItem.get(slot.itemId) ?? 0,
    audioAvailable:
      allowAudio &&
      slot.audioAssetId !== null &&
      slot.assetState === 'ready' &&
      slot.assetReviewedAt !== null &&
      ((slot.assetKind === 'vocab_example_audio' &&
        slot.assetSourceDigest ===
          expectedVocabAudioSourceDigest(slot.referenceText)) ||
        isReusableAudioForItem({
          metadata: slot.assetMetadata,
          unitSlug: row.unitSlug,
          text: slot.referenceText,
        })),
    playedCount: slot.audioPlayedCount,
  }));

  const currentSlot = items.find(
    (item) => item.status === 'pending' || item.status === 'in_progress',
  );

  const attemptRows = await db
    .select({
      attempt: vocabItemAttempts,
      position: vocabSessionItems.position,
    })
    .from(vocabItemAttempts)
    .innerJoin(
      vocabSessionItems,
      eq(vocabSessionItems.id, vocabItemAttempts.itemId),
    )
    .where(eq(vocabSessionItems.sessionId, row.id))
    .orderBy(
      asc(vocabSessionItems.position),
      asc(vocabItemAttempts.submissionNo),
    );
  const speechRows = await db
    .select({ speech: speechAssessments })
    .from(speechAssessments)
    .innerJoin(
      vocabItemAttempts,
      eq(vocabItemAttempts.id, speechAssessments.vocabAttemptId),
    )
    .innerJoin(
      vocabSessionItems,
      eq(vocabSessionItems.id, vocabItemAttempts.itemId),
    )
    .where(eq(vocabSessionItems.sessionId, row.id));
  const speechByAttempt = new Map<
    string,
    typeof speechAssessments.$inferSelect
  >();
  for (const r of speechRows) {
    if (
      r.speech.vocabAttemptId &&
      !speechByAttempt.has(r.speech.vocabAttemptId)
    ) {
      speechByAttempt.set(r.speech.vocabAttemptId, r.speech);
    }
  }
  const attempts = attemptRows.map(({ attempt, position }) =>
    toVocabAttemptDto(
      attempt,
      speechByAttempt.get(attempt.id) ?? null,
      position,
      row.stateRevision,
    ),
  );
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

  const session = vocabSessionSchema.parse({
    activityType: 'vocab_focus',
    summary: {
      status,
      unitSlug: row.unitSlug,
      scenarioSlug: row.scenarioSlug,
      unitTitle: row.unitTitle,
      scenarioTitle: row.scenarioTitle,
      finalScore:
        row.assessmentStatus === 'completed' && row.finalScore !== null
          ? formatVocabDecimal(Number(row.finalScore))
          : null,
    },
    versions: {
      unitVersion: row.unitVersion,
      scenarioVersion: row.scenarioVersion,
      configurationVersion: row.configurationVersion,
      aiConfigurationVersionId: row.aiConfigurationVersionId,
      rubricVersionId: row.rubricVersionId,
    },
    progress: {
      targetItemCount: row.targetItemCount,
      items,
      currentPosition: currentSlot ? currentSlot.position : null,
      audioReplayLimit: row.referenceAudioReplayLimit,
    },
    attempts,
  });

  return {
    ok: true,
    session,
    etag: sessionEtag(row.id, row.stateRevision),
  };
}

export async function createVocabSession(
  db: AppDb,
  params: {
    studentId: string;
    creationKey: string | null;
    rawBody: unknown;
  },
): Promise<CreateVocabSessionResult> {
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
  if (!parsed.success || parsed.data.activityType !== 'vocab_focus') {
    return {
      ok: false,
      failure: {
        status: 422,
        code: 'VALIDATION_FAILED',
        detail: 'Invalid Language Boost session creation request',
      },
    };
  }

  const input = parsed.data;
  const creationKey = params.creationKey;

  const txOutcome = await db.transaction(
    async (
      tx,
    ): Promise<
      | { kind: 'created' | 'replay'; sessionSlug: string }
      | { kind: 'failure'; failure: DomainFailure }
    > => {
      await tx.execute(
        sql`SELECT pg_advisory_xact_lock(hashtext(${params.studentId}), hashtext(${`vocab-create:${creationKey}`}))`,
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
                'Idempotency-Key already used for a different session payload',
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

      if (!unit || !unit.publishedVersionId) {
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
            code: 'READINESS_FAILED',
            detail: 'Learning unit version is not sealed',
          },
        };
      }

      const [scenario] = await tx
        .select({
          id: scenarios.id,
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

      if (!scenario || !scenario.publishedVersionId) {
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
            code: 'READINESS_FAILED',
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
            eq(activityConfigurations.activityType, 'vocab_focus'),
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
            detail: 'Language Boost is not published or enabled',
          },
        };
      }

      const [configVersion] = await tx
        .select({
          id: activityConfigurationVersions.id,
          sealedAt: activityConfigurationVersions.sealedAt,
          aiConfigurationVersionId:
            activityConfigurationVersions.aiConfigurationVersionId,
          itemCount: vocabConfigurations.itemCount,
          minimumScore: vocabConfigurations.minimumScore,
          maxAcademicAttempts: vocabConfigurations.maxAcademicAttempts,
          selectionPolicy: vocabConfigurations.selectionPolicy,
          progressionPolicy: vocabConfigurations.progressionPolicy,
          referenceAudioEnabled: vocabConfigurations.referenceAudioEnabled,
          referenceAudioReplayLimit:
            vocabConfigurations.referenceAudioReplayLimit,
        })
        .from(activityConfigurationVersions)
        .innerJoin(
          vocabConfigurations,
          eq(
            vocabConfigurations.configurationVersionId,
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
            detail: 'Language Boost configuration is not sealed with AI bundle',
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
          approvedAt: rubricVersions.approvedAt,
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

      const provenance = await resolveSyntheticProvenance(tx, {
        activityType: 'vocab_focus',
        unitVersionId: unitVersion.id,
        scenarioVersionId: scenarioVersion.id,
        configurationVersionId: configVersion.id,
        aiConfigurationVersionId: aiBundle.id,
        rubricVersionId: rubric.id,
      });
      const policyCheck = assertConversationCreationAllowed({
        provenance,
        rubricApprovedAt: rubric.approvedAt,
      });
      if (!policyCheck.ok) {
        return { kind: 'failure', failure: policyCheck.failure };
      }
      // Real-participant processing additionally requires a recorded, current
      // research consent; synthetic fixtures remain governed by provenance.
      if (!policyCheck.synthetic) {
        const consentCheck = await requireActiveResearchConsent(tx, {
          subjectProfileId: params.studentId,
        });
        if (!consentCheck.ok) {
          return { kind: 'failure', failure: consentCheck.failure };
        }
      }
      // A09 scoring policy is a separate approval from privacy and rubric
      // approval. Real-participant sessions fail closed before any provider
      // call or attempt is created while the policy is unavailable.
      const scoringGate = assertVocabScoringAllowed({
        synthetic: policyCheck.synthetic,
      });
      if (!scoringGate.ok) {
        return { kind: 'failure', failure: scoringGate.failure };
      }
      const policyValidation = validateVocabAssessmentPolicy(configVersion);
      if (!policyValidation.ok) {
        return { kind: 'failure', failure: policyValidation.failure };
      }

      if (configVersion.itemCount === null) {
        return {
          kind: 'failure',
          failure: {
            status: 409,
            code: policyCheck.synthetic
              ? 'READINESS_FAILED'
              : 'ACADEMIC_POLICY_REQUIRED',
            detail: policyCheck.synthetic
              ? 'Language Boost itemCount must be configured before session start'
              : 'Approved Language Boost item_count is required before non-synthetic session creation',
          },
        };
      }
      if (
        !policyCheck.synthetic &&
        (configVersion.minimumScore === null ||
          configVersion.maxAcademicAttempts === null)
      ) {
        return {
          kind: 'failure',
          failure: {
            status: 409,
            code: 'ACADEMIC_POLICY_REQUIRED',
            detail:
              'Approved Language Boost minimumScore and maxAcademicAttempts are required before non-synthetic session creation',
          },
        };
      }
      if (configVersion.referenceAudioEnabled !== true) {
        return {
          kind: 'failure',
          failure: {
            status: 409,
            code: 'READINESS_FAILED',
            detail:
              'Language Boost requires reviewed reference audio to be enabled before session start',
          },
        };
      }
      const targetItemCount = configVersion.itemCount;
      const pool = await loadSelectableVocabPool(tx, configVersion.id);
      const selection = await selectVocabReferences(tx, {
        studentId: params.studentId,
        scenarioId: scenario.id,
        pool,
        targetCount: targetItemCount,
      });
      if (!selection.ok) {
        return { kind: 'failure', failure: selection.failure };
      }
      const selected = selection.picked;

      const sessionSlug = createSessionSlug();
      const [created] = await tx
        .insert(practiceSessions)
        .values({
          studentId: params.studentId,
          slug: sessionSlug,
          unitVersionId: unitVersion.id,
          scenarioVersionId: scenarioVersion.id,
          activityConfigurationVersionId: configVersion.id,
          activityType: 'vocab_focus',
          aiConfigurationVersionId: aiBundle.id,
          creationKey,
          interactionStatus: 'created',
          stateRevision: 0,
          synthetic: policyCheck.synthetic,
        })
        .returning({ id: practiceSessions.id, slug: practiceSessions.slug });

      await tx.insert(vocabSessions).values({
        sessionId: created.id,
        configurationVersionId: configVersion.id,
        targetItemCount,
      });

      await tx.insert(vocabSessionItems).values(
        selected.map((ref, idx) => ({
          sessionId: created.id,
          configurationVersionId: configVersion.id,
          referenceId: ref.id,
          position: idx + 1,
          status: 'pending',
        })),
      );

      return { kind: 'created', sessionSlug: created.slug };
    },
  );

  if (txOutcome.kind === 'failure') {
    return { ok: false, failure: txOutcome.failure };
  }

  return loadVocabSessionDetail(db, {
    studentId: params.studentId,
    sessionSlug: txOutcome.sessionSlug,
  });
}

export async function authorizeReferenceAudioPlayback(
  db: AppDb,
  params: {
    studentId: string;
    sessionSlug: string;
    position: number;
    ifMatchHeader: string | null;
  },
): Promise<AuthorizeVocabAudioResult> {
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
      }>(sql`
        SELECT id, activity_type, interaction_status, state_revision, activity_configuration_version_id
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
      if (current.activity_type !== 'vocab_focus') {
        return {
          ok: false,
          failure: {
            status: 409,
            code: 'INVALID_TRANSITION',
            detail: 'Reference audio playback is valid only for Language Boost',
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
            detail: 'Cannot play reference audio on a non-active session',
          },
        };
      }

      const [vocabConfig] = await tx
        .select({
          itemCount: vocabConfigurations.itemCount,
          minimumScore: vocabConfigurations.minimumScore,
          maxAcademicAttempts: vocabConfigurations.maxAcademicAttempts,
          selectionPolicy: vocabConfigurations.selectionPolicy,
          progressionPolicy: vocabConfigurations.progressionPolicy,
          referenceAudioEnabled: vocabConfigurations.referenceAudioEnabled,
          referenceAudioReplayLimit:
            vocabConfigurations.referenceAudioReplayLimit,
        })
        .from(vocabConfigurations)
        .where(
          eq(
            vocabConfigurations.configurationVersionId,
            current.activity_configuration_version_id,
          ),
        )
        .limit(1);
      const policyValidation = validateVocabAssessmentPolicy(vocabConfig);
      if (!policyValidation.ok) {
        return { ok: false, failure: policyValidation.failure };
      }
      if (vocabConfig?.referenceAudioEnabled !== true) {
        return {
          ok: false,
          failure: {
            status: 409,
            code: 'CONTENT_NOT_AVAILABLE',
            detail: 'Reference audio is not enabled for this configuration',
          },
        };
      }

      const [slot] = await tx
        .select({
          itemId: vocabSessionItems.id,
          audioPlayedCount: vocabSessionItems.audioPlayedCount,
          referenceText: vocabReferences.referenceText,
          audioAssetId: vocabReferences.audioAssetId,
        })
        .from(vocabSessionItems)
        .innerJoin(
          vocabReferences,
          eq(vocabReferences.id, vocabSessionItems.referenceId),
        )
        .where(
          and(
            eq(vocabSessionItems.sessionId, current.id),
            eq(vocabSessionItems.position, params.position),
          ),
        )
        .limit(1);

      if (!slot || !slot.audioAssetId) {
        return {
          ok: false,
          failure: {
            status: 404,
            code: 'RESOURCE_NOT_FOUND',
            detail: 'Reference audio was not found for this item',
          },
        };
      }

      const [asset] = await tx
        .select()
        .from(learningAssets)
        .where(eq(learningAssets.id, slot.audioAssetId))
        .limit(1);
      const sharedAsset =
        asset !== undefined &&
        isReusableAudioForItem({
          metadata: asset.generationMetadata,
          unitSlug: current.unitSlug,
          text: slot.referenceText,
        });
      if (
        !asset ||
        asset.state !== 'ready' ||
        !asset.reviewedAt ||
        (!sharedAsset &&
          (asset.kind !== 'vocab_example_audio' ||
            asset.sourceDigest !==
              expectedVocabAudioSourceDigest(slot.referenceText)))
      ) {
        return {
          ok: false,
          failure: {
            status: 409,
            code: 'ASSET_NOT_READY',
            detail:
              'Reference audio asset is not ready, reviewed, and source-matching',
          },
        };
      }
      const replayLimit = vocabConfig.referenceAudioReplayLimit;
      if (replayLimit !== null && slot.audioPlayedCount >= replayLimit + 1) {
        return {
          ok: false,
          failure: {
            status: 409,
            code: 'RETRY_NOT_ALLOWED',
            detail: `Reference audio replay limit (${replayLimit}) reached for this item`,
          },
        };
      }

      const nextRevision = currentRevision + 1;
      await tx
        .update(vocabSessionItems)
        .set({
          audioPlayedCount: sql`${vocabSessionItems.audioPlayedCount} + 1`,
        })
        .where(eq(vocabSessionItems.id, slot.itemId));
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
  const policyScope = `vocab:${params.sessionSlug}:${params.position}`;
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
export async function submitVocabAttempt(
  db: AppDb,
  params: {
    studentId: string;
    sessionSlug: string;
    position: number;
    ifMatchHeader: string | null;
    idempotencyKey: string | null;
    audioFile: File | null;
    speechAdapter?: SpeechAssessmentAdapter;
  },
): Promise<SubmitVocabAttemptResult> {
  const precondition = requireIfMatch(params.ifMatchHeader);
  if (!precondition.ok) {
    return { ok: false, failure: precondition.failure };
  }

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

  const file = params.audioFile;
  if (!file) {
    return {
      ok: false,
      failure: {
        status: 400,
        code: 'VALIDATION_FAILED',
        detail: 'Missing audio file part in multipart request',
      },
    };
  }
  if (file.size <= 0) {
    return {
      ok: false,
      failure: {
        status: 400,
        code: 'VALIDATION_FAILED',
        detail: 'Audio upload must not be empty',
      },
    };
  }
  if (file.size > MAX_AUDIO_BYTES) {
    return {
      ok: false,
      failure: {
        status: 413,
        code: 'PAYLOAD_TOO_LARGE',
        detail: `Audio upload exceeds maximum ${MAX_AUDIO_BYTES} bytes`,
      },
    };
  }
  const normalizedMime = (file.type || 'application/octet-stream')
    .split(';', 1)[0]
    .trim()
    .toLowerCase();
  if (
    !normalizedMime.startsWith('audio/') &&
    normalizedMime !== 'application/octet-stream'
  ) {
    return {
      ok: false,
      failure: {
        status: 415,
        code: 'MEDIA_NOT_SUPPORTED',
        detail: `Unsupported audio media type: ${normalizedMime}`,
      },
    };
  }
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

  const audioBytes = new Uint8Array(await file.arrayBuffer());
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
  const audioSha256 = computeAudioSha256Hex(audioBytes);
  const submissionKey = params.idempotencyKey;
  const speechAdapter =
    params.speechAdapter ?? getSharedSpeechAssessmentAdapter();

  const txOutcome = await db.transaction(
    async (
      tx,
    ): Promise<
      | {
          ok: true;
          attempt: VocabAttempt;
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
        ai_configuration_version_id: string;
        synthetic: boolean;
      }>(sql`
        SELECT id, activity_type, interaction_status, state_revision,
               activity_configuration_version_id, ai_configuration_version_id,
               synthetic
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
      if (current.activity_type !== 'vocab_focus') {
        return {
          ok: false,
          failure: {
            status: 409,
            code: 'INVALID_TRANSITION',
            detail: 'Vocab attempt submission is valid only for Language Boost',
          },
        };
      }

      const [slot] = await tx
        .select({
          itemId: vocabSessionItems.id,
          itemStatus: vocabSessionItems.status,
          referenceText: vocabReferences.referenceText,
        })
        .from(vocabSessionItems)
        .innerJoin(
          vocabReferences,
          eq(vocabReferences.id, vocabSessionItems.referenceId),
        )
        .where(
          and(
            eq(vocabSessionItems.sessionId, current.id),
            eq(vocabSessionItems.position, params.position),
          ),
        )
        .limit(1);

      if (!slot) {
        return {
          ok: false,
          failure: {
            status: 404,
            code: 'RESOURCE_NOT_FOUND',
            detail: 'Vocab item slot was not found',
          },
        };
      }

      const currentRevision = Number(current.state_revision);

      const [existingByKey] = await tx
        .select()
        .from(vocabItemAttempts)
        .where(
          and(
            eq(vocabItemAttempts.itemId, slot.itemId),
            eq(vocabItemAttempts.submissionKey, submissionKey),
          ),
        )
        .limit(1);

      if (existingByKey) {
        const digestDiffers =
          existingByKey.audioSha256 !== null
            ? existingByKey.audioSha256 !== audioSha256
            : existingByKey.durationMs !== parsedWav.durationMs;
        if (digestDiffers) {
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
        const [existingSpeech] = await tx
          .select()
          .from(speechAssessments)
          .where(eq(speechAssessments.vocabAttemptId, existingByKey.id))
          .limit(1);
        return {
          ok: true,
          attempt: toVocabAttemptDto(
            existingByKey,
            existingSpeech ?? null,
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
            detail: 'Cannot submit attempts to a terminal session',
          },
        };
      }

      if (
        ['passed', 'exhausted', 'failed', 'skipped'].includes(slot.itemStatus)
      ) {
        return {
          ok: false,
          failure: {
            status: 409,
            code: 'RETRY_NOT_ALLOWED',
            detail: 'This vocabulary item has already reached a final outcome',
          },
        };
      }

      // Recheck the scoring policy at submission time so a direct API call or
      // stale session cannot invoke the mock provider for a real participant.
      const scoringGate = assertVocabScoringAllowed({
        synthetic: current.synthetic === true,
      });
      if (!scoringGate.ok) {
        return { ok: false, failure: scoringGate.failure };
      }
      const [vocabConfig] = await tx
        .select({
          itemCount: vocabConfigurations.itemCount,
          minimumScore: vocabConfigurations.minimumScore,
          maxAcademicAttempts: vocabConfigurations.maxAcademicAttempts,
          selectionPolicy: vocabConfigurations.selectionPolicy,
          progressionPolicy: vocabConfigurations.progressionPolicy,
        })
        .from(vocabConfigurations)
        .where(
          eq(
            vocabConfigurations.configurationVersionId,
            current.activity_configuration_version_id,
          ),
        )
        .limit(1);
      if (
        !vocabConfig ||
        vocabConfig.minimumScore === null ||
        vocabConfig.maxAcademicAttempts === null
      ) {
        return {
          ok: false,
          failure: {
            status: 409,
            code: 'ACADEMIC_POLICY_REQUIRED',
            detail:
              'Language Boost requires configured minimumScore and maxAcademicAttempts before assessment',
          },
        };
      }
      const policyValidation = validateVocabAssessmentPolicy(vocabConfig);
      if (!policyValidation.ok) {
        return { ok: false, failure: policyValidation.failure };
      }
      const policy = policyValidation.policy;

      const minimumScore = Number(vocabConfig.minimumScore);
      // Without an explicit synthetic policy, retries follow the configured
      // attempt cap (existing behavior).
      const retryThreshold = policy ? Number(policy.retryThreshold) : -1;
      const maxAcademicAttempts = vocabConfig.maxAcademicAttempts;
      await tx.execute<{ locked: number }>(
        sql`SELECT 1 AS locked FROM app.vocab_session_items WHERE id = ${slot.itemId}::uuid FOR UPDATE`,
      );

      const priorAttempts = await tx
        .select({
          id: vocabItemAttempts.id,
          submissionNo: vocabItemAttempts.submissionNo,
          academicAttemptNo: vocabItemAttempts.academicAttemptNo,
          itemScore: vocabItemAttempts.itemScore,
        })
        .from(vocabItemAttempts)
        .where(eq(vocabItemAttempts.itemId, slot.itemId))
        .orderBy(desc(vocabItemAttempts.submissionNo));

      const nextSubmissionNo =
        priorAttempts.length > 0 ? priorAttempts[0].submissionNo + 1 : 1;
      const priorAcademicCount = priorAttempts.filter(
        (attempt) => attempt.academicAttemptNo !== null,
      ).length;

      if (priorAcademicCount >= maxAcademicAttempts) {
        return {
          ok: false,
          failure: {
            status: 409,
            code: 'RETRY_NOT_ALLOWED',
            detail: `Maximum academic attempts (${maxAcademicAttempts}) reached for this item`,
          },
        };
      }

      const submittedAt = new Date();
      const [inserted] = await tx
        .insert(vocabItemAttempts)
        .values({
          itemId: slot.itemId,
          submissionKey,
          submissionNo: nextSubmissionNo,
          status: 'processing',
          submittedAt,
          durationMs: parsedWav.durationMs,
          audioSha256,
        })
        .returning();

      let speechRow: typeof speechAssessments.$inferSelect | null = null;
      let finalRow: typeof vocabItemAttempts.$inferSelect = inserted;
      const callStartedAt = new Date();

      try {
        const speechResult = await speechAdapter.assessSegment({
          sessionId: current.id,
          aiConfigurationVersionId: current.ai_configuration_version_id,
          source: { kind: 'vocab_attempt', vocabAttemptId: inserted.id },
          segmentNo: 1,
          startMs: 0,
          endMs: parsedWav.durationMs,
          sampleRateHz: parsedWav.sampleRateHz,
          channels: parsedWav.channels,
          pcmBytes: audioBytes,
          referenceText: slot.referenceText,
          assessmentMode: 'scripted',
        });

        const evidence = speechResult.evidence;
        const decision = decideVocabAssessment(evidence);
        const feedbackPrefix =
          speechResult.providerKind === 'mock'
            ? 'Synthetic development assessment. '
            : '';
        const assessedAt = new Date(
          Math.max(Date.now(), inserted.submittedAt.getTime()),
        );

        const [savedSpeech] = await tx
          .insert(speechAssessments)
          .values({
            vocabAttemptId: inserted.id,
            aiConfigurationVersionId: current.ai_configuration_version_id,
            segmentNo: 1,
            requestKey: `vocab:${inserted.id}:1`,
            status: evidence.status,
            provider: 'azure',
            actualModel: speechResult.actualModel,
            locale: evidence.locale,
            assessmentMode: evidence.assessmentMode,
            accuracyScore:
              evidence.status === 'technical_failed'
                ? null
                : (evidence.metrics?.accuracyScore ?? null),
            fluencyScore:
              evidence.status === 'technical_failed'
                ? null
                : (evidence.metrics?.fluencyScore ?? null),
            completenessScore:
              evidence.status === 'technical_failed'
                ? null
                : (evidence.metrics?.completenessScore ?? null),
            prosodyScore:
              evidence.status === 'technical_failed'
                ? null
                : (evidence.metrics?.prosodyScore ?? null),
            pronunciationScore:
              evidence.status === 'technical_failed'
                ? null
                : (evidence.metrics?.pronunciationScore ?? null),
            audioDurationMs: evidence.audioDurationMs
              ? Number(evidence.audioDurationMs)
              : null,
            metricsDetails:
              evidence.status === 'technical_failed'
                ? null
                : { words: evidence.metrics?.words ?? [] },
            failureCode:
              evidence.status === 'valid'
                ? null
                : (evidence.failureCode ?? 'SPEECH_ASSESSMENT_FAILED'),
            assessedAt,
          })
          .returning();
        speechRow = savedSpeech;

        await tx.insert(aiUsageRecords).values({
          sessionId: current.id,
          aiConfigurationVersionId: current.ai_configuration_version_id,
          operationKey: `usage:vocab:${inserted.id}:1`,
          capability: 'speech_assessment',
          provider: recordedProvider('azure', speechResult.providerKind),
          actualModel: speechResult.actualModel,
          providerRequestId: speechResult.providerRequestId,
          status:
            evidence.status === 'technical_failed' ? 'failed' : 'succeeded',
          startedAt: callStartedAt,
          endedAt: assessedAt,
          usageMetrics: {
            ...speechResult.usageMetrics,
            providerKind: speechResult.providerKind,
            syntheticSession: scoringGate.provisional,
            scoringPolicyId: scoringGate.policyId,
          },
          failureCode:
            evidence.status === 'technical_failed'
              ? (evidence.failureCode ?? 'SPEECH_PROVIDER_ERROR')
              : null,
        });

        if (decision.kind === 'technical_failed') {
          const [updatedAttempt] = await tx
            .update(vocabItemAttempts)
            .set({
              status: 'technical_failed',
              academicAttemptNo: null,
              itemScore: null,
              meetsThreshold: null,
              feedback:
                'Pronunciation assessment encountered a temporary technical failure. Your practice retry was preserved.',
              assessedAt: null,
              failureCode: decision.failureCode,
            })
            .where(eq(vocabItemAttempts.id, inserted.id))
            .returning();
          finalRow = updatedAttempt;
        } else {
          if (decision.kind === 'insufficient') {
            const [updatedAttempt] = await tx
              .update(vocabItemAttempts)
              .set({
                status: 'insufficient',
                academicAttemptNo: null,
                itemScore: null,
                meetsThreshold: null,
                feedback:
                  decision.failureCode === 'PRONUNCIATION_METRIC_UNAVAILABLE'
                    ? 'Pronunciation score was not returned by the speech assessment. Please try again.'
                    : 'Audio did not contain enough clear speech to evaluate pronunciation. Please try again.',
                assessedAt,
                failureCode: decision.failureCode,
              })
              .where(eq(vocabItemAttempts.id, inserted.id))
              .returning();
            finalRow = updatedAttempt;
          } else {
            const numericScore = decision.score;
            const nextAcademicNo = priorAcademicCount + 1;
            const formattedScore = formatVocabDecimal(numericScore);
            const meetsThreshold = numericScore >= minimumScore;
            const feedback =
              feedbackPrefix +
              buildRuleBasedVocabFeedback({
                referenceText: slot.referenceText,
                itemScore: formattedScore,
                minimumScore,
                meetsThreshold,
                accuracyScore: evidence.metrics?.accuracyScore ?? null,
                fluencyScore: evidence.metrics?.fluencyScore ?? null,
                completenessScore: evidence.metrics?.completenessScore ?? null,
              });

            const [updatedAttempt] = await tx
              .update(vocabItemAttempts)
              .set({
                status: 'assessed',
                academicAttemptNo: nextAcademicNo,
                itemScore: formattedScore,
                meetsThreshold,
                feedback,
                assessedAt,
                failureCode: null,
              })
              .where(eq(vocabItemAttempts.id, inserted.id))
              .returning();
            finalRow = updatedAttempt;
            const outcome = classifyVocabItemOutcome({
              score: numericScore,
              minimumScore,
              retryThreshold,
              nextAcademicNo,
              maxAcademicAttempts,
            });
            if (outcome === 'passed') {
              await tx
                .update(vocabSessionItems)
                .set({
                  status: 'passed',
                  selectedAttemptId: updatedAttempt.id,
                  resolvedAt: assessedAt,
                })
                .where(eq(vocabSessionItems.id, slot.itemId));
            } else if (outcome === 'exhausted') {
              await tx
                .update(vocabSessionItems)
                .set({
                  status: 'exhausted',
                  selectedAttemptId: updatedAttempt.id,
                  resolvedAt: assessedAt,
                })
                .where(eq(vocabSessionItems.id, slot.itemId));
            } else {
              await tx
                .update(vocabSessionItems)
                .set({ status: 'in_progress' })
                .where(eq(vocabSessionItems.id, slot.itemId));
            }
          }
        }
      } catch {
        const failedAt = new Date(
          Math.max(Date.now(), callStartedAt.getTime()),
        );
        await tx
          .insert(aiUsageRecords)
          .values({
            sessionId: current.id,
            aiConfigurationVersionId: current.ai_configuration_version_id,
            operationKey: `usage:vocab:${inserted.id}:1`,
            capability: 'speech_assessment',
            provider: effectiveCapabilityProvider('speech', 'azure'),
            status: 'failed',
            startedAt: callStartedAt,
            endedAt: failedAt,
            usageMetrics: {
              syntheticSession: scoringGate.provisional,
              scoringPolicyId: scoringGate.policyId,
            },
            failureCode: 'SPEECH_PROVIDER_UNAVAILABLE',
          })
          .onConflictDoNothing({ target: aiUsageRecords.operationKey });

        const [updatedAttempt] = await tx
          .update(vocabItemAttempts)
          .set({
            status: 'technical_failed',
            academicAttemptNo: null,
            itemScore: null,
            meetsThreshold: null,
            feedback:
              'Pronunciation service is temporarily unavailable. Your practice retry was preserved.',
            assessedAt: null,
            failureCode: 'SPEECH_PROVIDER_UNAVAILABLE',
          })
          .where(eq(vocabItemAttempts.id, inserted.id))
          .returning();
        finalRow = updatedAttempt;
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
        attempt: toVocabAttemptDto(
          finalRow,
          speechRow,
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
    attempt: txOutcome.attempt,
    etag: txOutcome.etag,
    replayed: txOutcome.replayed,
  };
}

export async function getVocabAttempt(
  db: AppDb,
  params: {
    studentId: string;
    sessionSlug: string;
    position: number;
    submissionNo: number;
  },
): Promise<GetVocabAttemptResult> {
  const [row] = await db
    .select({
      attempt: vocabItemAttempts,
      stateRevision: practiceSessions.stateRevision,
    })
    .from(vocabItemAttempts)
    .innerJoin(
      vocabSessionItems,
      eq(vocabSessionItems.id, vocabItemAttempts.itemId),
    )
    .innerJoin(
      practiceSessions,
      eq(practiceSessions.id, vocabSessionItems.sessionId),
    )
    .where(
      and(
        eq(practiceSessions.slug, params.sessionSlug),
        eq(practiceSessions.studentId, params.studentId),
        eq(practiceSessions.activityType, 'vocab_focus'),
        eq(vocabSessionItems.position, params.position),
        eq(vocabItemAttempts.submissionNo, params.submissionNo),
      ),
    )
    .limit(1);

  if (!row) {
    return {
      ok: false,
      failure: {
        status: 404,
        code: 'RESOURCE_NOT_FOUND',
        detail: 'Vocab attempt was not found',
      },
    };
  }

  const [speechRow] = await db
    .select()
    .from(speechAssessments)
    .where(eq(speechAssessments.vocabAttemptId, row.attempt.id))
    .limit(1);

  return {
    ok: true,
    attempt: toVocabAttemptDto(
      row.attempt,
      speechRow ?? null,
      params.position,
      row.stateRevision,
    ),
  };
}

export async function lookupVocabAttempt(
  db: AppDb,
  params: {
    studentId: string;
    sessionSlug: string;
    position: number;
    idempotencyKey: string | null;
  },
): Promise<GetVocabAttemptResult> {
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
      attempt: vocabItemAttempts,
      stateRevision: practiceSessions.stateRevision,
    })
    .from(vocabItemAttempts)
    .innerJoin(
      vocabSessionItems,
      eq(vocabSessionItems.id, vocabItemAttempts.itemId),
    )
    .innerJoin(
      practiceSessions,
      eq(practiceSessions.id, vocabSessionItems.sessionId),
    )
    .where(
      and(
        eq(practiceSessions.slug, params.sessionSlug),
        eq(practiceSessions.studentId, params.studentId),
        eq(practiceSessions.activityType, 'vocab_focus'),
        eq(vocabSessionItems.position, params.position),
        eq(vocabItemAttempts.submissionKey, params.idempotencyKey),
      ),
    )
    .limit(1);

  if (!row) {
    return {
      ok: false,
      failure: {
        status: 404,
        code: 'RESOURCE_NOT_FOUND',
        detail: 'No vocab attempt found for the supplied Idempotency-Key',
      },
    };
  }

  const [speechRow] = await db
    .select()
    .from(speechAssessments)
    .where(eq(speechAssessments.vocabAttemptId, row.attempt.id))
    .limit(1);

  return {
    ok: true,
    attempt: toVocabAttemptDto(
      row.attempt,
      speechRow ?? null,
      params.position,
      row.stateRevision,
    ),
  };
}

export async function finishVocabSession(
  db: AppDb,
  params: {
    studentId: string;
    sessionSlug: string;
    ifMatchHeader: string | null;
    onFinished?: (sessionId: string) => Promise<void>;
  },
): Promise<FinishVocabResult> {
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
        started_at: Date | null;
        ended_at: Date | null;
        created_at: Date;
        updated_at: Date;
      }>(sql`
        SELECT id, slug, activity_type, interaction_status, end_reason,
               state_revision, ai_configuration_version_id,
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
      if (current.activity_type !== 'vocab_focus') {
        return {
          kind: 'failure',
          failure: {
            status: 409,
            code: 'INVALID_TRANSITION',
            detail: 'Session is not a Language Boost session',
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

      const itemRows = await tx
        .select({
          id: vocabSessionItems.id,
          status: vocabSessionItems.status,
        })
        .from(vocabSessionItems)
        .where(eq(vocabSessionItems.sessionId, current.id));

      const unresolved = itemRows.filter(
        (item) =>
          !['passed', 'exhausted', 'failed', 'skipped'].includes(item.status),
      );
      if (itemRows.length === 0 || unresolved.length > 0) {
        return {
          kind: 'failure',
          failure: {
            status: 409,
            code: 'INVALID_TRANSITION',
            detail:
              'All Language Boost items must reach a resolved state before finishing',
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
          endReason: 'vocab_policy',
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
