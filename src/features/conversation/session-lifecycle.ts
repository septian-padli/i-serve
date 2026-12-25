import {
  and,
  eq,
  sql,
  activityConfigurationVersions,
  activityConfigurations,
  aiConfigurationVersions,
  assessmentResults,
  conversationConfigurations,
  conversationSessions,
  learningUnitVersions,
  learningUnits,
  practiceSessions,
  rubricVersions,
  scenarioVersions,
  scenarios,
  temporaryEvidenceRefs,
} from '../../infrastructure/database/client';
import {
  sessionCreateSchema,
  sessionFinishSchema,
  type ConversationSession,
  type SessionCreate,
  type SessionStatus,
} from '../../contracts/dto';
import {
  assertConversationCreationAllowed,
  type DomainFailure,
} from './policy-gate';
import { resolveSyntheticProvenance } from './synthetic-provenance';
import { requireActiveResearchConsent } from '../privacy/research-consent';
import { createSessionSlug, requireIfMatch, sessionEtag } from './session-etag';
import { OBJECTIVE_STATE_SCHEMA_VERSION } from './objective-evaluator';
import {
  buildSessionStatus,
  loadConversationSessionDetail,
  type AppDb,
} from './session-read';
import type { TicketStore } from './ticket-service';

export type CreateSessionResult =
  | { ok: true; session: ConversationSession; etag: string }
  | { ok: false; failure: DomainFailure };

export type TransitionStatusResult =
  | { ok: true; status: SessionStatus; etag: string }
  | { ok: false; failure: DomainFailure };

export type ResumeSessionResult =
  | { ok: true; session: ConversationSession; etag: string }
  | { ok: false; failure: DomainFailure };

export async function createConversationSession(
  db: AppDb,
  params: {
    studentId: string;
    creationKey: string | null;
    rawBody: unknown;
  },
): Promise<CreateSessionResult> {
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
  if (input.activityType !== 'conversation') {
    return {
      ok: false,
      failure: {
        status: 503,
        code: 'TECHNICAL_FAILURE',
        detail:
          'Only conversation session creation is currently implemented on this endpoint',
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
      // Serialize first use of one creation key so concurrent duplicate-tab or
      // retried submissions replay the committed session instead of racing to
      // the unique constraint and surfacing a technical failure.
      await tx.execute(
        sql`SELECT pg_advisory_xact_lock(hashtext(${params.studentId}), hashtext(${creationKey}))`,
      );
      const [existing] = await tx
        .select({
          id: practiceSessions.id,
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
            eq(activityConfigurations.activityType, 'conversation'),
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
            detail: 'Conversation activity is not published or enabled',
          },
        };
      }

      const [configVersion] = await tx
        .select({
          id: activityConfigurationVersions.id,
          sealedAt: activityConfigurationVersions.sealedAt,
          aiConfigurationVersionId:
            activityConfigurationVersions.aiConfigurationVersionId,
        })
        .from(activityConfigurationVersions)
        .innerJoin(
          conversationConfigurations,
          eq(
            conversationConfigurations.configurationVersionId,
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
            detail: 'Conversation configuration is not sealed with AI bundle',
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
        activityType: 'conversation',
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
      const sessionSlug = createSessionSlug();
      const [created] = await tx
        .insert(practiceSessions)
        .values({
          studentId: params.studentId,
          slug: sessionSlug,
          unitVersionId: unitVersion.id,
          scenarioVersionId: scenarioVersion.id,
          activityConfigurationVersionId: configVersion.id,
          activityType: 'conversation',
          aiConfigurationVersionId: aiBundle.id,
          creationKey,
          interactionStatus: 'created',
          stateRevision: 0,
          synthetic: policyCheck.synthetic,
        })
        .returning({ id: practiceSessions.id, slug: practiceSessions.slug });

      await tx.insert(conversationSessions).values({
        sessionId: created.id,
      });

      return { kind: 'created', sessionSlug: created.slug };
    },
  );

  if (txOutcome.kind === 'failure') {
    return { ok: false, failure: txOutcome.failure };
  }

  const loaded = await loadConversationSessionDetail(db, {
    studentId: params.studentId,
    sessionSlug: txOutcome.sessionSlug,
  });
  if (!loaded.ok) return loaded;

  return { ok: true, session: loaded.session, etag: loaded.etag };
}

export type ConversationEndReason =
  'manual_finish' | 'objectives_met' | 'inactivity' | 'duration_limit';

export async function finishOwnSession(
  db: AppDb,
  params: {
    studentId: string;
    sessionSlug: string;
    ifMatchHeader: string | null;
    rawBody: unknown;
    endReason?: ConversationEndReason;
    onFinished?: (sessionId: string) => Promise<void>;
    ticketStore?: TicketStore;
  },
): Promise<TransitionStatusResult> {
  const precondition = requireIfMatch(params.ifMatchHeader);
  if (!precondition.ok) return precondition;

  const bodyCheck = sessionFinishSchema.safeParse(params.rawBody);
  if (!bodyCheck.success) {
    return {
      ok: false,
      failure: {
        status: 422,
        code: 'VALIDATION_FAILED',
        detail: 'Session finish payload must be an empty object',
        issues: bodyCheck.error.issues.map((issue) => ({
          path: `/${issue.path.join('/')}`,
          code: issue.code,
          message: issue.message,
        })),
      },
    };
  }

  const outcome = await db.transaction(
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
        state_revision: number;
        started_at: Date | null;
        ended_at: Date | null;
        created_at: Date;
        updated_at: Date;
        ai_configuration_version_id: string;
      }>(sql`
        SELECT id, slug, activity_type, interaction_status, end_reason,
               state_revision, started_at, ended_at, created_at, updated_at,
               ai_configuration_version_id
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

      const currentEtag = sessionEtag(current.id, current.state_revision);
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
            stateRevision: current.state_revision,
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
          endReason: params.endReason ?? 'manual_finish',
          startedAt: sql`COALESCE(${practiceSessions.startedAt}, now())`,
          endedAt: sql`now()`,
          lastActivityAt: sql`now()`,
          stateRevision: current.state_revision + 1,
        })
        .where(
          and(
            eq(practiceSessions.id, current.id),
            eq(practiceSessions.stateRevision, current.state_revision),
          ),
        )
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
          assessmentStatus: assessment?.status ?? 'pending',
          feedbackStatus: assessment?.feedbackStatus ?? 'pending',
        }),
        etag: sessionEtag(updated.id, updated.stateRevision),
      };
    },
  );

  if (outcome.kind === 'failure') {
    return { ok: false, failure: outcome.failure };
  }

  if (outcome.newlyFinished) {
    if (params.ticketStore) {
      await params.ticketStore.revokeBySession(outcome.sessionId);
    }
    if (params.onFinished) {
      try {
        await params.onFinished(outcome.sessionId);
      } catch {
        // Pending assessment_results row remains durable for worker reconciliation.
      }
    }
  }

  return { ok: true, status: outcome.status, etag: outcome.etag };
}

export async function cancelOwnSession(
  db: AppDb,
  params: {
    studentId: string;
    sessionSlug: string;
    ifMatchHeader: string | null;
    ticketStore?: TicketStore;
  },
): Promise<TransitionStatusResult> {
  const precondition = requireIfMatch(params.ifMatchHeader);
  if (!precondition.ok) return precondition;

  const outcome = await db.transaction(
    async (
      tx,
    ): Promise<
      | {
          kind: 'ok';
          sessionId: string;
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
        state_revision: number;
        started_at: Date | null;
        ended_at: Date | null;
        created_at: Date;
        updated_at: Date;
      }>(sql`
        SELECT id, slug, activity_type, interaction_status, end_reason,
               state_revision, started_at, ended_at, created_at, updated_at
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

      const currentEtag = sessionEtag(current.id, current.state_revision);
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

      if (current.interaction_status === 'cancelled') {
        return {
          kind: 'ok',
          sessionId: current.id,
          status: buildSessionStatus({
            slug: current.slug,
            activityType: current.activity_type,
            interactionStatus: current.interaction_status,
            endReason: current.end_reason,
            stateRevision: current.state_revision,
            startedAt: current.started_at,
            endedAt: current.ended_at,
            createdAt: current.created_at,
            updatedAt: current.updated_at,
            assessmentStatus: null,
            feedbackStatus: null,
          }),
          etag: currentEtag,
        };
      }

      if (
        current.interaction_status === 'finished' ||
        current.interaction_status === 'failed'
      ) {
        return {
          kind: 'failure',
          failure: {
            status: 409,
            code: 'INVALID_TRANSITION',
            detail: 'Cannot cancel a finished or failed session',
          },
        };
      }

      const [updated] = await tx
        .update(practiceSessions)
        .set({
          interactionStatus: 'cancelled',
          endReason: 'cancelled',
          endedAt: sql`now()`,
          lastActivityAt: sql`now()`,
          stateRevision: current.state_revision + 1,
        })
        .where(
          and(
            eq(practiceSessions.id, current.id),
            eq(practiceSessions.stateRevision, current.state_revision),
          ),
        )
        .returning();

      await tx
        .update(temporaryEvidenceRefs)
        .set({ state: 'deleting' })
        .where(eq(temporaryEvidenceRefs.sessionId, current.id));

      return {
        kind: 'ok',
        sessionId: current.id,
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
          assessmentStatus: null,
          feedbackStatus: null,
        }),
        etag: sessionEtag(updated.id, updated.stateRevision),
      };
    },
  );

  if (outcome.kind === 'failure') {
    return { ok: false, failure: outcome.failure };
  }

  if (params.ticketStore) {
    await params.ticketStore.revokeBySession(outcome.sessionId);
  }

  return { ok: true, status: outcome.status, etag: outcome.etag };
}

export async function resumeOwnSession(
  db: AppDb,
  params: {
    studentId: string;
    sessionSlug: string;
    ifMatchHeader: string | null;
  },
): Promise<ResumeSessionResult> {
  const precondition = requireIfMatch(params.ifMatchHeader);
  if (!precondition.ok) return precondition;

  const outcome = await db.transaction(
    async (
      tx,
    ): Promise<
      { kind: 'ok' } | { kind: 'failure'; failure: DomainFailure }
    > => {
      const rows = await tx.execute<{
        id: string;
        interaction_status: string;
        state_revision: number;
      }>(sql`
        SELECT id, interaction_status, state_revision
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

      const currentEtag = sessionEtag(current.id, current.state_revision);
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

      if (current.interaction_status !== 'interrupted') {
        return {
          kind: 'failure',
          failure: {
            status: 409,
            code: 'INVALID_TRANSITION',
            detail: 'Only interrupted sessions can be resumed',
          },
        };
      }

      const evidenceRows = await tx
        .select({
          state: temporaryEvidenceRefs.state,
          expiresAt: temporaryEvidenceRefs.expiresAt,
        })
        .from(temporaryEvidenceRefs)
        .where(eq(temporaryEvidenceRefs.sessionId, current.id));

      const nowMs = Date.now();
      const hasExpired = evidenceRows.some(
        (row) => row.state === 'deleting' || row.expiresAt.getTime() <= nowMs,
      );
      if (hasExpired) {
        return {
          kind: 'failure',
          failure: {
            status: 409,
            code: 'EVIDENCE_EXPIRED',
            detail: 'Session temporary evidence has expired',
          },
        };
      }

      await tx
        .update(practiceSessions)
        .set({
          interactionStatus: 'active',
          lastActivityAt: sql`now()`,
          stateRevision: current.state_revision + 1,
        })
        .where(
          and(
            eq(practiceSessions.id, current.id),
            eq(practiceSessions.stateRevision, current.state_revision),
          ),
        );

      await tx
        .update(conversationSessions)
        .set({
          resumeCount: sql`${conversationSessions.resumeCount} + 1`,
        })
        .where(eq(conversationSessions.sessionId, current.id));

      return { kind: 'ok' };
    },
  );

  if (outcome.kind === 'failure') {
    return { ok: false, failure: outcome.failure };
  }

  const loaded = await loadConversationSessionDetail(db, {
    studentId: params.studentId,
    sessionSlug: params.sessionSlug,
  });
  if (!loaded.ok) return loaded;

  return { ok: true, session: loaded.session, etag: loaded.etag };
}

export interface ActivatedConversationContext {
  sessionId: string;
  sessionSlug: string;
  stateRevision: number;
  resumed: boolean;
  status: SessionStatus;
  scenarioTitle: string;
  scenarioContext: Record<string, unknown>;
  config: {
    initiator: 'student' | 'ai';
    studentRole: string;
    meaning: string | null;
    guestProfile: Record<string, unknown>;
    referenceDialogues: Array<{ speaker: string; text: string }>;
    rules: Array<{ key: string; text: string }>;
    simulationFacts: Record<string, unknown>;
    simulationEvents: Array<{
      key: string;
      trigger: string;
      requiresEventKeys?: string[];
      requiresFactKeys?: string[];
      outcomes: Array<{
        key: string;
        description: string;
        factKeys: string[];
        invalidatesFactKeys?: string[];
        requiresEventKeys?: string[];
        requiresFactKeys?: string[];
      }>;
    }>;
    adaptivePrompts: Array<{
      triggerKey: string;
      utterance: string;
      competence: string;
    }>;
    objectiveRules: Array<{
      objectiveKey?: string;
      key?: string;
      rule?: string;
      required?: boolean;
      closing?: boolean;
      verifiedFactKeys?: string[];
    }>;
    inactivityLimitMs: number | null;
    maxDurationMs: number | null;
  };
  objectiveOutcomes: Record<string, unknown> | null;
  objectiveSchemaVersion: number;
}

export async function activateConversationSession(
  db: AppDb,
  params: { sessionId: string; studentId: string },
): Promise<
  | { ok: true; context: ActivatedConversationContext }
  | { ok: false; failure: DomainFailure }
> {
  return db.transaction(async (tx) => {
    const rows = await tx.execute<{
      id: string;
      slug: string;
      activity_type: string;
      interaction_status: string;
      end_reason: string | null;
      state_revision: number;
      started_at: Date | null;
      ended_at: Date | null;
      created_at: Date;
      updated_at: Date;
      scenario_version_id: string;
      activity_configuration_version_id: string;
    }>(sql`
      SELECT id, slug, activity_type, interaction_status, end_reason,
             state_revision, started_at, ended_at, created_at, updated_at,
             scenario_version_id, activity_configuration_version_id
        FROM app.practice_sessions
       WHERE id = ${params.sessionId}
         AND student_id = ${params.studentId}
       FOR UPDATE
    `);

    const current = rows[0];
    if (!current) {
      return {
        ok: false as const,
        failure: {
          status: 404 as const,
          code: 'RESOURCE_NOT_FOUND' as const,
          detail: 'Practice session was not found',
        },
      };
    }

    if (current.activity_type !== 'conversation') {
      return {
        ok: false as const,
        failure: {
          status: 409 as const,
          code: 'INVALID_TRANSITION' as const,
          detail: 'Session is not a conversation session',
        },
      };
    }

    if (
      !['created', 'active', 'interrupted'].includes(current.interaction_status)
    ) {
      return {
        ok: false as const,
        failure: {
          status: 409 as const,
          code: 'INVALID_TRANSITION' as const,
          detail: 'Cannot activate a terminal session',
        },
      };
    }

    let resumed = false;
    let nextRevision = current.state_revision;
    let nextStartedAt = current.started_at;
    let nextUpdatedAt = current.updated_at;

    if (current.interaction_status === 'interrupted') {
      const evidenceRows = await tx
        .select({
          state: temporaryEvidenceRefs.state,
          expiresAt: temporaryEvidenceRefs.expiresAt,
        })
        .from(temporaryEvidenceRefs)
        .where(eq(temporaryEvidenceRefs.sessionId, current.id));

      const nowMs = Date.now();
      if (
        evidenceRows.some(
          (row) => row.state === 'deleting' || row.expiresAt.getTime() <= nowMs,
        )
      ) {
        return {
          ok: false as const,
          failure: {
            status: 409 as const,
            code: 'EVIDENCE_EXPIRED' as const,
            detail: 'Session temporary evidence has expired',
          },
        };
      }

      resumed = true;
      const [updated] = await tx
        .update(practiceSessions)
        .set({
          interactionStatus: 'active',
          lastActivityAt: sql`now()`,
          stateRevision: current.state_revision + 1,
        })
        .where(eq(practiceSessions.id, current.id))
        .returning();

      await tx
        .update(conversationSessions)
        .set({
          resumeCount: sql`${conversationSessions.resumeCount} + 1`,
        })
        .where(eq(conversationSessions.sessionId, current.id));

      nextRevision = updated.stateRevision;
      nextStartedAt = updated.startedAt;
      nextUpdatedAt = updated.updatedAt;
    } else if (current.interaction_status === 'created') {
      const [updated] = await tx
        .update(practiceSessions)
        .set({
          interactionStatus: 'active',
          startedAt: sql`COALESCE(${practiceSessions.startedAt}, now())`,
          lastActivityAt: sql`now()`,
          stateRevision: current.state_revision + 1,
        })
        .where(eq(practiceSessions.id, current.id))
        .returning();

      nextRevision = updated.stateRevision;
      nextStartedAt = updated.startedAt;
      nextUpdatedAt = updated.updatedAt;
    } else {
      // Already active (e.g. REST /resume preceded WS connect or epoch takeover)
      resumed = true;
      await tx
        .update(practiceSessions)
        .set({ lastActivityAt: sql`now()` })
        .where(eq(practiceSessions.id, current.id));
    }

    const [scenarioVersion] = await tx
      .select({
        title: scenarioVersions.title,
        context: scenarioVersions.context,
      })
      .from(scenarioVersions)
      .where(eq(scenarioVersions.id, current.scenario_version_id))
      .limit(1);

    const [convConfig] = await tx
      .select()
      .from(conversationConfigurations)
      .where(
        eq(
          conversationConfigurations.configurationVersionId,
          current.activity_configuration_version_id,
        ),
      )
      .limit(1);

    const [convSession] = await tx
      .select({
        objectiveOutcomes: conversationSessions.objectiveOutcomes,
        objectiveSchemaVersion: conversationSessions.objectiveSchemaVersion,
      })
      .from(conversationSessions)
      .where(eq(conversationSessions.sessionId, current.id))
      .limit(1);

    if (!scenarioVersion || !convConfig || !convSession) {
      return {
        ok: false as const,
        failure: {
          status: 409 as const,
          code: 'READINESS_FAILED' as const,
          detail: 'Pinned conversation configuration could not be resolved',
        },
      };
    }

    const status = buildSessionStatus({
      slug: current.slug,
      activityType: current.activity_type,
      interactionStatus: 'active',
      endReason: null,
      stateRevision: nextRevision,
      startedAt: nextStartedAt,
      endedAt: null,
      createdAt: current.created_at,
      updatedAt: nextUpdatedAt,
      assessmentStatus: null,
      feedbackStatus: null,
    });

    return {
      ok: true as const,
      context: {
        sessionId: current.id,
        sessionSlug: current.slug,
        stateRevision: nextRevision,
        resumed,
        status,
        scenarioTitle: scenarioVersion.title,
        scenarioContext: (scenarioVersion.context ?? {}) as Record<
          string,
          unknown
        >,
        config: {
          initiator: convConfig.initiator as 'student' | 'ai',
          studentRole: convConfig.studentRole,
          meaning: convConfig.meaning,
          guestProfile: (convConfig.guestProfile ?? {}) as Record<
            string,
            unknown
          >,
          referenceDialogues: (convConfig.referenceDialogues ?? []) as Array<{
            speaker: string;
            text: string;
          }>,
          rules: (convConfig.rules ?? []) as Array<{
            key: string;
            text: string;
          }>,
          simulationFacts: (convConfig.simulationFacts ?? {}) as Record<
            string,
            unknown
          >,
          simulationEvents: (convConfig.simulationEvents ?? []) as Array<{
            key: string;
            trigger: string;
            requiresEventKeys?: string[];
            requiresFactKeys?: string[];
            outcomes: Array<{
              key: string;
              description: string;
              factKeys: string[];
              invalidatesFactKeys?: string[];
              requiresEventKeys?: string[];
              requiresFactKeys?: string[];
            }>;
          }>,
          adaptivePrompts: (convConfig.adaptivePrompts ?? []) as Array<{
            triggerKey: string;
            utterance: string;
            competence: string;
          }>,
          objectiveRules: (convConfig.objectiveRules ?? []) as Array<{
            objectiveKey?: string;
            key?: string;
            rule?: string;
            required?: boolean;
            closing?: boolean;
            verifiedFactKeys?: string[];
          }>,
          inactivityLimitMs: convConfig.inactivityLimitMs,
          maxDurationMs: convConfig.maxDurationMs,
        },
        objectiveOutcomes: (convSession.objectiveOutcomes ?? null) as Record<
          string,
          unknown
        > | null,
        objectiveSchemaVersion: convSession.objectiveSchemaVersion ?? 1,
      },
    };
  });
}

export async function interruptConversationSession(
  db: AppDb,
  params: { sessionId: string },
): Promise<boolean> {
  return db.transaction(async (tx) => {
    const rows = await tx.execute<{
      id: string;
      interaction_status: string;
      state_revision: number;
    }>(sql`
      SELECT id, interaction_status, state_revision
        FROM app.practice_sessions
       WHERE id = ${params.sessionId}
       FOR UPDATE
    `);
    const current = rows[0];
    if (!current || current.interaction_status !== 'active') {
      return false;
    }

    await tx
      .update(practiceSessions)
      .set({
        interactionStatus: 'interrupted',
        lastActivityAt: sql`now()`,
        stateRevision: current.state_revision + 1,
      })
      .where(
        and(
          eq(practiceSessions.id, current.id),
          eq(practiceSessions.stateRevision, current.state_revision),
        ),
      );
    return true;
  });
}

export async function failConversationSession(
  db: AppDb,
  params: { sessionId: string },
): Promise<SessionStatus | null> {
  return db.transaction(async (tx) => {
    const rows = await tx.execute<{
      id: string;
      slug: string;
      activity_type: string;
      interaction_status: string;
      state_revision: number;
      started_at: Date | null;
      created_at: Date;
    }>(sql`
      SELECT id, slug, activity_type, interaction_status, state_revision,
             started_at, created_at
        FROM app.practice_sessions
       WHERE id = ${params.sessionId}
       FOR UPDATE
    `);
    const current = rows[0];
    if (
      !current ||
      ['finished', 'failed', 'cancelled'].includes(current.interaction_status)
    ) {
      return null;
    }

    const [updated] = await tx
      .update(practiceSessions)
      .set({
        interactionStatus: 'failed',
        endReason: 'technical_failure',
        endedAt: sql`now()`,
        lastActivityAt: sql`COALESCE(${practiceSessions.lastActivityAt}, now())`,
        stateRevision: current.state_revision + 1,
      })
      .where(eq(practiceSessions.id, current.id))
      .returning();

    await tx
      .update(temporaryEvidenceRefs)
      .set({ state: 'deleting' })
      .where(eq(temporaryEvidenceRefs.sessionId, current.id));

    return buildSessionStatus({
      slug: updated.slug,
      activityType: updated.activityType,
      interactionStatus: updated.interactionStatus,
      endReason: updated.endReason,
      stateRevision: updated.stateRevision,
      startedAt: updated.startedAt,
      endedAt: updated.endedAt,
      createdAt: updated.createdAt,
      updatedAt: updated.updatedAt,
      assessmentStatus: null,
      feedbackStatus: null,
    });
  });
}

export type ObjectiveStatePersistResult = 'updated' | 'conflict' | 'inactive';
export interface LoadedConversationObjectiveState {
  interactionStatus: string;
  objectiveOutcomes: Record<string, unknown> | null;
  objectiveSchemaVersion: number;
}

export async function loadConversationObjectiveState(
  db: AppDb,
  sessionId: string,
): Promise<LoadedConversationObjectiveState | null> {
  const [row] = await db.execute<{
    interaction_status: string;
    objective_outcomes: unknown;
    objective_schema_version: number;
  }>(sql`
    SELECT ps.interaction_status, cs.objective_outcomes,
           cs.objective_schema_version
      FROM app.practice_sessions ps
      JOIN app.conversation_sessions cs ON cs.session_id = ps.id
     WHERE ps.id = ${sessionId}
     LIMIT 1
  `);
  if (!row) return null;
  const raw = row.objective_outcomes;
  return {
    interactionStatus: row.interaction_status,
    objectiveOutcomes:
      raw && typeof raw === 'object' && !Array.isArray(raw)
        ? (raw as Record<string, unknown>)
        : null,
    objectiveSchemaVersion: Number(row.objective_schema_version ?? 1),
  };
}
/**
 * Persists validated objective state with compare-and-set semantics so a stale
 * or superseded runtime can never overwrite newer durable state. Inactive or
 * terminal sessions are rejected atomically in the same statement.
 */
export async function persistConversationObjectiveState(
  db: AppDb,
  params: {
    sessionId: string;
    expected: unknown;
    next: Record<string, unknown>;
  },
): Promise<ObjectiveStatePersistResult> {
  const expectedJson =
    params.expected === null || params.expected === undefined
      ? null
      : JSON.stringify(params.expected);
  const nextJson = JSON.stringify(params.next);
  const expectedCondition =
    expectedJson === null
      ? sql`cs.objective_outcomes IS NULL`
      : sql`cs.objective_outcomes = (${expectedJson}::text)::jsonb`;
  const updated = await db.execute<{ session_id: string }>(sql`
    UPDATE app.conversation_sessions cs
       SET objective_outcomes = (${nextJson}::text)::jsonb,
           objective_schema_version = ${OBJECTIVE_STATE_SCHEMA_VERSION}
      FROM app.practice_sessions ps
     WHERE cs.session_id = ${params.sessionId}
       AND ps.id = cs.session_id
       AND ps.interaction_status = 'active'
       AND ${expectedCondition}
    RETURNING cs.session_id
  `);
  if (updated.length > 0) return 'updated';
  const [statusRow] = await db.execute<{ interaction_status: string }>(sql`
    SELECT interaction_status
      FROM app.practice_sessions
     WHERE id = ${params.sessionId}
     LIMIT 1
  `);
  if (statusRow && statusRow.interaction_status === 'active') {
    return 'conflict';
  }
  return 'inactive';
}

export async function updateConversationRuntime(
  db: AppDb,
  params: {
    sessionId: string;
    studentTurnDelta?: number;
    interruptionDelta?: number;
  },
): Promise<void> {
  const turnDelta = params.studentTurnDelta ?? 0;
  const intDelta = params.interruptionDelta ?? 0;
  if (turnDelta === 0 && intDelta === 0) {
    return;
  }

  await db
    .update(conversationSessions)
    .set({
      ...(turnDelta !== 0
        ? {
            studentTurnCount: sql`${conversationSessions.studentTurnCount} + ${turnDelta}`,
          }
        : {}),
      ...(intDelta !== 0
        ? {
            interruptionCount: sql`${conversationSessions.interruptionCount} + ${intDelta}`,
          }
        : {}),
    })
    .where(eq(conversationSessions.sessionId, params.sessionId));
}
