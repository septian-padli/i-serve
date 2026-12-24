import {
  and,
  desc,
  eq,
  gte,
  ilike,
  lt,
  or,
  sql,
  type DatabaseClient,
  activityConfigurationVersions,
  aiConfigurationVersions,
  assessmentResults,
  conversationConfigurations,
  conversationSessions,
  learningUnitVersions,
  learningUnits,
  practiceSessions,
  scenarioVersions,
  scenarios,
} from '../../infrastructure/database/client';
import {
  conversationSessionSchema,
  historyPageSchema,
  sessionStatusSchema,
  slugSchema,
  type ConversationSession,
  type HistoryPage,
  type SessionStatus,
} from '../../contracts/dto';
import { z } from 'zod';
import {
  decodeHistoryCursor,
  encodeHistoryCursor,
  hashHistoryFilters,
} from './history-cursor';
import type { DomainFailure } from './policy-gate';
import { sessionEtag } from './session-etag';

export type AppDb = DatabaseClient['db'];

const POLL_AFTER_MS_DEFAULT = 1000;

export interface StatusSourceRow {
  slug: string;
  activityType: string;
  interactionStatus: string;
  endReason: string | null;
  stateRevision: number;
  startedAt: Date | null;
  endedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  assessmentStatus: string | null;
  feedbackStatus: string | null;
}

export function computePollAfterMs(
  interactionStatus: string,
  assessmentStatus: string | null,
  feedbackStatus: string | null,
): number | null {
  if (interactionStatus !== 'finished') return null;
  if (
    assessmentStatus === null ||
    assessmentStatus === 'pending' ||
    assessmentStatus === 'processing' ||
    feedbackStatus === 'pending' ||
    feedbackStatus === 'processing'
  ) {
    return POLL_AFTER_MS_DEFAULT;
  }
  return null;
}

export function buildSessionStatus(row: StatusSourceRow): SessionStatus {
  const assessmentStatus = row.assessmentStatus;
  const feedbackStatus = assessmentStatus === null ? null : row.feedbackStatus;

  return sessionStatusSchema.parse({
    sessionSlug: row.slug,
    activityType: row.activityType,
    interactionStatus: row.interactionStatus,
    endReason: row.endReason,
    assessmentStatus,
    feedbackStatus,
    stateRevision: String(row.stateRevision),
    startedAt: row.startedAt ? row.startedAt.toISOString() : null,
    endedAt: row.endedAt ? row.endedAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    pollAfterMs: computePollAfterMs(
      row.interactionStatus,
      assessmentStatus,
      feedbackStatus,
    ),
  });
}

const objectiveStatusSchema = z.enum(['pending', 'met', 'unknown']);

export function normalizeObjectiveProgress(
  objectiveOutcomes: unknown,
  objectiveRules: unknown,
): ConversationSession['progress']['objectiveProgress'] {
  if (
    objectiveOutcomes &&
    typeof objectiveOutcomes === 'object' &&
    !Array.isArray(objectiveOutcomes)
  ) {
    const record = objectiveOutcomes as Record<string, unknown>;
    if (Array.isArray(record.objectives)) {
      const items = record.objectives
        .map((item) => {
          if (!item || typeof item !== 'object') return null;
          const entry = item as Record<string, unknown>;
          const key = typeof entry.key === 'string' ? entry.key : null;
          const status = objectiveStatusSchema.safeParse(entry.status);
          if (!key || !status.success) return null;
          return { key, status: status.data };
        })
        .filter(
          (
            item,
          ): item is { key: string; status: 'pending' | 'met' | 'unknown' } =>
            item !== null,
        );
      return items;
    }

    const entries = Object.entries(record)
      .map(([key, rawStatus]) => {
        const status = objectiveStatusSchema.safeParse(rawStatus);
        if (!key || !status.success) return null;
        return { key, status: status.data };
      })
      .filter(
        (
          item,
        ): item is { key: string; status: 'pending' | 'met' | 'unknown' } =>
          item !== null,
      );
    if (entries.length > 0) return entries;
  }

  if (Array.isArray(objectiveRules) && objectiveRules.length > 0) {
    const fromRules = objectiveRules
      .map((item) => {
        if (!item || typeof item !== 'object') return null;
        const rule = item as Record<string, unknown>;
        const key =
          typeof rule.objectiveKey === 'string'
            ? rule.objectiveKey
            : typeof rule.key === 'string'
              ? rule.key
              : null;
        if (!key) return null;
        return { key, status: 'pending' as const };
      })
      .filter(
        (item): item is { key: string; status: 'pending' } => item !== null,
      );
    if (fromRules.length > 0) return fromRules;
  }

  return null;
}

export async function loadConversationSessionDetail(
  db: AppDb,
  params: { studentId: string; sessionSlug: string },
): Promise<
  | { ok: true; session: ConversationSession; etag: string; sessionId: string }
  | { ok: false; failure: DomainFailure }
> {
  const [row] = await db
    .select({
      sessionId: practiceSessions.id,
      slug: practiceSessions.slug,
      activityType: practiceSessions.activityType,
      interactionStatus: practiceSessions.interactionStatus,
      endReason: practiceSessions.endReason,
      stateRevision: practiceSessions.stateRevision,
      startedAt: practiceSessions.startedAt,
      endedAt: practiceSessions.endedAt,
      createdAt: practiceSessions.createdAt,
      updatedAt: practiceSessions.updatedAt,
      aiConfigurationVersionId: practiceSessions.aiConfigurationVersionId,
      unitVersion: learningUnitVersions.versionNo,
      unitSlug: learningUnits.slug,
      unitTitle: learningUnitVersions.title,
      scenarioVersion: scenarioVersions.versionNo,
      scenarioSlug: scenarios.slug,
      scenarioTitle: scenarioVersions.title,
      configurationVersion: activityConfigurationVersions.versionNo,
      rubricVersionId: aiConfigurationVersions.rubricVersionId,
      initiator: conversationConfigurations.initiator,
      objectiveRules: conversationConfigurations.objectiveRules,
      objectiveOutcomes: conversationSessions.objectiveOutcomes,
      studentTurnCount: conversationSessions.studentTurnCount,
      interruptionCount: conversationSessions.interruptionCount,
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
      aiConfigurationVersions,
      eq(aiConfigurationVersions.id, practiceSessions.aiConfigurationVersionId),
    )
    .innerJoin(
      conversationSessions,
      eq(conversationSessions.sessionId, practiceSessions.id),
    )
    .innerJoin(
      conversationConfigurations,
      eq(
        conversationConfigurations.configurationVersionId,
        practiceSessions.activityConfigurationVersionId,
      ),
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

  if (row.activityType !== 'conversation' || row.rubricVersionId === null) {
    return {
      ok: false,
      failure: {
        status: 409,
        code: 'INVALID_TRANSITION',
        detail: 'Session is not an initialized conversation session',
      },
    };
  }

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

  const detail = conversationSessionSchema.parse({
    activityType: 'conversation',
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
    progress: {
      initiator: row.initiator,
      studentTurnCount: row.studentTurnCount,
      interruptionCount: row.interruptionCount,
      objectiveProgress: normalizeObjectiveProgress(
        row.objectiveOutcomes,
        row.objectiveRules,
      ),
    },
  });

  return {
    ok: true,
    session: detail,
    etag: sessionEtag(row.sessionId, row.stateRevision),
    sessionId: row.sessionId,
  };
}

export async function getOwnSessionStatus(
  db: AppDb,
  params: { studentId: string; sessionSlug: string },
): Promise<
  | { ok: true; status: SessionStatus; etag: string }
  | { ok: false; failure: DomainFailure }
> {
  const [row] = await db
    .select({
      sessionId: practiceSessions.id,
      slug: practiceSessions.slug,
      activityType: practiceSessions.activityType,
      interactionStatus: practiceSessions.interactionStatus,
      endReason: practiceSessions.endReason,
      stateRevision: practiceSessions.stateRevision,
      startedAt: practiceSessions.startedAt,
      endedAt: practiceSessions.endedAt,
      createdAt: practiceSessions.createdAt,
      updatedAt: practiceSessions.updatedAt,
      assessmentStatus: assessmentResults.status,
      feedbackStatus: assessmentResults.feedbackStatus,
    })
    .from(practiceSessions)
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

  return {
    ok: true,
    status: buildSessionStatus({
      ...row,
      assessmentStatus: row.assessmentStatus ?? null,
      feedbackStatus: row.feedbackStatus ?? null,
    }),
    etag: sessionEtag(row.sessionId, row.stateRevision),
  };
}

function escapeHistoryIlikePattern(raw: string): string {
  return raw
    .replaceAll('\\', '\\\\')
    .replaceAll('%', '\\%')
    .replaceAll('_', '\\_');
}
const historyQuerySchema = z.strictObject({
  cursor: z.string().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  unitSlug: slugSchema.optional(),
  scenarioSlug: slugSchema.optional(),
  activityType: z.enum(['conversation', 'activity', 'vocab_focus']).optional(),
  search: z.string().trim().min(1).max(100).optional(),
  from: z.string().datetime({ offset: true }).optional(),
  to: z.string().datetime({ offset: true }).optional(),
  interactionStatus: z
    .enum([
      'created',
      'active',
      'interrupted',
      'finished',
      'failed',
      'cancelled',
    ])
    .optional(),
  assessmentStatus: z
    .enum([
      'pending',
      'processing',
      'completed',
      'withheld',
      'failed',
      'not_applicable',
    ])
    .optional(),
});

export async function listOwnHistory(
  db: AppDb,
  params: {
    studentId: string;
    searchParams: URLSearchParams;
    cursorSecret: string;
  },
): Promise<
  { ok: true; page: HistoryPage } | { ok: false; failure: DomainFailure }
> {
  const rawQuery: Record<string, string> = {};
  for (const [key, value] of params.searchParams.entries()) {
    rawQuery[key] = value;
  }

  const parsed = historyQuerySchema.safeParse(rawQuery);
  if (!parsed.success) {
    return {
      ok: false,
      failure: {
        status: 422,
        code: 'VALIDATION_FAILED',
        detail: 'Invalid history query parameters',
        issues: parsed.error.issues.map((issue) => ({
          path: `/${issue.path.join('/')}`,
          code: issue.code,
          message: issue.message,
        })),
      },
    };
  }

  const query = parsed.data;
  if (query.scenarioSlug && !query.unitSlug) {
    return {
      ok: false,
      failure: {
        status: 422,
        code: 'VALIDATION_FAILED',
        detail: 'scenarioSlug requires unitSlug to disambiguate',
      },
    };
  }

  const fromDate = query.from ? new Date(query.from) : undefined;
  const toDate = query.to ? new Date(query.to) : undefined;
  if (fromDate && toDate && fromDate.getTime() >= toDate.getTime()) {
    return {
      ok: false,
      failure: {
        status: 422,
        code: 'VALIDATION_FAILED',
        detail: 'from timestamp must be strictly before to timestamp',
      },
    };
  }

  const filterHash = hashHistoryFilters({
    unitSlug: query.unitSlug,
    scenarioSlug: query.scenarioSlug,
    activityType: query.activityType,
    search: query.search?.trim().toLowerCase(),
    from: query.from,
    to: query.to,
    interactionStatus: query.interactionStatus,
    assessmentStatus: query.assessmentStatus,
  });

  const cursorScope = { studentId: params.studentId, filterHash };
  let cursorPosition: { createdAt: Date; id: string } | null = null;
  if (query.cursor !== undefined) {
    cursorPosition = decodeHistoryCursor(
      query.cursor,
      cursorScope,
      params.cursorSecret,
    );
    if (!cursorPosition) {
      return {
        ok: false,
        failure: {
          status: 400,
          code: 'CURSOR_INVALID',
          detail: 'Pagination cursor is invalid or expired',
        },
      };
    }
  }

  const conditions = [eq(practiceSessions.studentId, params.studentId)];
  if (query.unitSlug) conditions.push(eq(learningUnits.slug, query.unitSlug));
  if (query.scenarioSlug) {
    conditions.push(eq(scenarios.slug, query.scenarioSlug));
  }
  if (query.activityType) {
    conditions.push(eq(practiceSessions.activityType, query.activityType));
  }
  if (fromDate) conditions.push(gte(practiceSessions.createdAt, fromDate));
  if (toDate) conditions.push(lt(practiceSessions.createdAt, toDate));
  if (query.interactionStatus) {
    conditions.push(
      eq(practiceSessions.interactionStatus, query.interactionStatus),
    );
  }
  if (query.assessmentStatus) {
    conditions.push(eq(assessmentResults.status, query.assessmentStatus));
  }
  if (query.search) {
    const pattern = `%${escapeHistoryIlikePattern(query.search.trim())}%`;
    const searchCondition = or(
      ilike(learningUnitVersions.title, pattern),
      ilike(scenarioVersions.title, pattern),
      ilike(practiceSessions.slug, pattern),
    );
    if (searchCondition) conditions.push(searchCondition);
  }
  const summaryConditions = [...conditions];
  if (cursorPosition) {
    const keysetCondition = or(
      lt(practiceSessions.createdAt, cursorPosition.createdAt),
      and(
        eq(practiceSessions.createdAt, cursorPosition.createdAt),
        lt(practiceSessions.id, cursorPosition.id),
      ),
    );
    if (keysetCondition) conditions.push(keysetCondition);
  }

  const rows = await db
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
      scenarioSlug: scenarios.slug,
      scenarioTitle: scenarioVersions.title,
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
    .leftJoin(
      assessmentResults,
      eq(assessmentResults.sessionId, practiceSessions.id),
    )
    .where(and(...conditions))
    .orderBy(desc(practiceSessions.createdAt), desc(practiceSessions.id))
    .limit(query.limit + 1);

  const hasMore = rows.length > query.limit;
  const pageRows = hasMore ? rows.slice(0, query.limit) : rows;
  const lastRow = pageRows.at(-1);

  const [summaryRow] = await db
    .select({
      total: sql<number | string>`count(*)`,
      scored: sql<
        number | string
      >`count(*) filter (where ${assessmentResults.status} = 'completed' and ${assessmentResults.finalScore} is not null)`,
      failedOrCancelled: sql<
        number | string
      >`count(*) filter (where not (${assessmentResults.status} = 'completed' and ${assessmentResults.finalScore} is not null) and (${practiceSessions.interactionStatus} in ('cancelled', 'failed') or ${assessmentResults.status} in ('failed', 'not_applicable')))`,
      pendingOrWithheld: sql<
        number | string
      >`count(*) filter (where not (${assessmentResults.status} = 'completed' and ${assessmentResults.finalScore} is not null) and not (${practiceSessions.interactionStatus} in ('cancelled', 'failed') or ${assessmentResults.status} in ('failed', 'not_applicable')) and (${assessmentResults.status} in ('pending', 'processing', 'withheld') or ${practiceSessions.interactionStatus} = 'finished'))`,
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
    .leftJoin(
      assessmentResults,
      eq(assessmentResults.sessionId, practiceSessions.id),
    )
    .where(and(...summaryConditions));

  const page = historyPageSchema.parse({
    items: pageRows.map((row) => ({
      status: buildSessionStatus({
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
      }),
      unitSlug: row.unitSlug,
      scenarioSlug: row.scenarioSlug,
      unitTitle: row.unitTitle,
      scenarioTitle: row.scenarioTitle,
      finalScore: row.assessmentStatus === 'completed' ? row.finalScore : null,
    })),
    pagination: {
      nextCursor:
        hasMore && lastRow
          ? encodeHistoryCursor(
              cursorScope,
              { createdAt: lastRow.createdAt, id: lastRow.id },
              params.cursorSecret,
            )
          : null,
      hasMore,
    },
    summary: {
      total: Number(summaryRow?.total ?? 0),
      scored: Number(summaryRow?.scored ?? 0),
      pendingOrWithheld: Number(summaryRow?.pendingOrWithheld ?? 0),
      failedOrCancelled: Number(summaryRow?.failedOrCancelled ?? 0),
    },
  });

  return { ok: true, page };
}
