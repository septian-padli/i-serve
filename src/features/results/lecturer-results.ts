import {
  and,
  asc,
  desc,
  eq,
  gte,
  ilike,
  lt,
  or,
  sql,
  activityConfigurationVersions,
  aiConfigurationVersions,
  assessmentResults,
  learningUnitVersions,
  learningUnits,
  practiceSessions,
  scenarioVersions,
  scenarios,
  rubricVersions,
  userProfiles,
  users,
  type DatabaseClient,
} from '../../infrastructure/database/client';
import {
  activityTypeSchema,
  assessmentStatusSchema,
  interactionStatusSchema,
  lecturerResultDetailSchema,
  resultPageSchema,
  slugSchema,
  userSlugSchema,
  type LecturerResultDetail,
  type ResultPage,
} from '../../contracts/dto';
import type { DomainFailure } from '../conversation/policy-gate';
import { getOwnResult } from '../conversation/result-projection';
import { buildSessionStatus } from '../conversation/session-read';
import { reportingEligibilitySql } from '../policy/reporting-eligibility';
import { createExportPseudonymizer } from './export-pseudonym';

type AppDb = DatabaseClient['db'];

const SORT_FIELDS = new Set([
  'createdAt',
  'updatedAt',
  'studentName',
  'activityType',
]);
const DIRECTIONS = new Set(['asc', 'desc']);
const MAX_CSV_ROWS = 5000;
export const SYNTHETIC_EXPORT_COLUMNS = [
  'record_id',
  'participant_ref',
  'unit_slug',
  'unit_version',
  'scenario_slug',
  'scenario_version',
  'configuration_version',
  'activity_type',
  'interaction_status',
  'end_reason',
  'assessment_status',
  'final_score',
  'rubric_key',
  'rubric_version',
  'formula_key',
  'score_min',
  'score_max',
  'synthetic',
  'created_at',
  'assessed_at',
] as const;

export interface ParsedResultFilters {
  page: number;
  pageSize: number;
  sort: 'createdAt' | 'updatedAt' | 'studentName' | 'activityType';
  direction: 'asc' | 'desc';
  unitSlug: string | null;
  scenarioSlug: string | null;
  activityType: 'conversation' | 'activity' | 'vocab_focus' | null;
  from: Date | null;
  to: Date | null;
  interactionStatus:
    | 'created'
    | 'active'
    | 'interrupted'
    | 'finished'
    | 'failed'
    | 'cancelled'
    | null;
  assessmentStatus:
    | 'pending'
    | 'processing'
    | 'completed'
    | 'withheld'
    | 'failed'
    | 'not_applicable'
    | null;
  studentSlug: string | null;
  search: string | null;
}

function escapeIlikePattern(raw: string): string {
  return raw
    .replaceAll('\\', '\\\\')
    .replaceAll('%', '\\%')
    .replaceAll('_', '\\_');
}

function parseOptionalSlug(
  raw: string | null,
  field: string,
): { ok: true; value: string | null } | { ok: false; failure: DomainFailure } {
  if (raw === null || raw === '') return { ok: true, value: null };
  const parsed = slugSchema.safeParse(raw);
  if (!parsed.success) {
    return {
      ok: false,
      failure: {
        status: 422,
        code: 'VALIDATION_FAILED',
        detail: `Invalid ${field} query parameter`,
      },
    };
  }
  return { ok: true, value: parsed.data };
}

function parseOptionalDateTime(
  raw: string | null,
  field: string,
): { ok: true; value: Date | null } | { ok: false; failure: DomainFailure } {
  if (raw === null || raw === '') return { ok: true, value: null };
  const ms = Date.parse(raw);
  if (Number.isNaN(ms)) {
    return {
      ok: false,
      failure: {
        status: 422,
        code: 'VALIDATION_FAILED',
        detail: `Invalid ISO date-time for ${field}`,
      },
    };
  }
  return { ok: true, value: new Date(ms) };
}

export function parseResultFilters(
  searchParams: URLSearchParams,
):
  | { ok: true; filters: ParsedResultFilters }
  | { ok: false; failure: DomainFailure } {
  const rawPage = searchParams.get('page');
  let page = 1;
  if (rawPage !== null && rawPage !== '') {
    if (!/^[1-9][0-9]*$/.test(rawPage)) {
      return {
        ok: false,
        failure: {
          status: 422,
          code: 'VALIDATION_FAILED',
          detail: 'page must be a positive integer',
        },
      };
    }
    page = Number(rawPage);
  }

  const rawPageSize = searchParams.get('pageSize');
  let pageSize = 20;
  if (rawPageSize !== null && rawPageSize !== '') {
    if (!/^[1-9][0-9]*$/.test(rawPageSize)) {
      return {
        ok: false,
        failure: {
          status: 422,
          code: 'VALIDATION_FAILED',
          detail: 'pageSize must be an integer between 1 and 100',
        },
      };
    }
    pageSize = Number(rawPageSize);
    if (pageSize < 1 || pageSize > 100) {
      return {
        ok: false,
        failure: {
          status: 422,
          code: 'VALIDATION_FAILED',
          detail: 'pageSize must be between 1 and 100',
        },
      };
    }
  }

  const rawSort = searchParams.get('sort') ?? 'createdAt';
  if (!SORT_FIELDS.has(rawSort)) {
    return {
      ok: false,
      failure: {
        status: 422,
        code: 'VALIDATION_FAILED',
        detail: `Unsupported sort field: ${rawSort}`,
      },
    };
  }
  const sort = rawSort as ParsedResultFilters['sort'];

  const rawDir = searchParams.get('direction') ?? 'desc';
  if (!DIRECTIONS.has(rawDir)) {
    return {
      ok: false,
      failure: {
        status: 422,
        code: 'VALIDATION_FAILED',
        detail: `Unsupported sort direction: ${rawDir}`,
      },
    };
  }
  const direction = rawDir as ParsedResultFilters['direction'];

  const unitParsed = parseOptionalSlug(
    searchParams.get('unitSlug'),
    'unitSlug',
  );
  if (!unitParsed.ok) return unitParsed;
  const scenarioParsed = parseOptionalSlug(
    searchParams.get('scenarioSlug'),
    'scenarioSlug',
  );
  if (!scenarioParsed.ok) return scenarioParsed;

  if (scenarioParsed.value && !unitParsed.value) {
    return {
      ok: false,
      failure: {
        status: 422,
        code: 'VALIDATION_FAILED',
        detail: 'scenarioSlug filter requires unitSlug to disambiguate',
      },
    };
  }

  const rawActivity = searchParams.get('activityType');
  let activityType: ParsedResultFilters['activityType'] = null;
  if (rawActivity !== null && rawActivity !== '') {
    const parsed = activityTypeSchema.safeParse(rawActivity);
    if (!parsed.success) {
      return {
        ok: false,
        failure: {
          status: 422,
          code: 'VALIDATION_FAILED',
          detail: 'Invalid activityType filter',
        },
      };
    }
    activityType = parsed.data;
  }

  const fromParsed = parseOptionalDateTime(searchParams.get('from'), 'from');
  if (!fromParsed.ok) return fromParsed;
  const toParsed = parseOptionalDateTime(searchParams.get('to'), 'to');
  if (!toParsed.ok) return toParsed;
  if (
    fromParsed.value &&
    toParsed.value &&
    fromParsed.value.getTime() >= toParsed.value.getTime()
  ) {
    return {
      ok: false,
      failure: {
        status: 422,
        code: 'VALIDATION_FAILED',
        detail: 'from timestamp must be strictly before to timestamp',
      },
    };
  }

  const rawInteraction = searchParams.get('interactionStatus');
  let interactionStatus: ParsedResultFilters['interactionStatus'] = null;
  if (rawInteraction !== null && rawInteraction !== '') {
    const parsed = interactionStatusSchema.safeParse(rawInteraction);
    if (!parsed.success) {
      return {
        ok: false,
        failure: {
          status: 422,
          code: 'VALIDATION_FAILED',
          detail: 'Invalid interactionStatus filter',
        },
      };
    }
    interactionStatus = parsed.data;
  }

  const rawAssessment = searchParams.get('assessmentStatus');
  let assessmentStatus: ParsedResultFilters['assessmentStatus'] = null;
  if (rawAssessment !== null && rawAssessment !== '') {
    const parsed = assessmentStatusSchema.safeParse(rawAssessment);
    if (!parsed.success) {
      return {
        ok: false,
        failure: {
          status: 422,
          code: 'VALIDATION_FAILED',
          detail: 'Invalid assessmentStatus filter',
        },
      };
    }
    assessmentStatus = parsed.data;
  }

  const rawStudentSlug = searchParams.get('studentSlug');
  let studentSlug: string | null = null;
  if (rawStudentSlug !== null && rawStudentSlug !== '') {
    const parsed = userSlugSchema.safeParse(rawStudentSlug);
    if (!parsed.success) {
      return {
        ok: false,
        failure: {
          status: 422,
          code: 'VALIDATION_FAILED',
          detail: 'Invalid studentSlug filter',
        },
      };
    }
    studentSlug = parsed.data;
  }

  const hasSearch = searchParams.has('search');
  const rawSearch = searchParams.get('search');
  if (hasSearch && (!rawSearch || rawSearch.trim().length === 0)) {
    return {
      ok: false,
      failure: {
        status: 422,
        code: 'VALIDATION_FAILED',
        detail: 'search query parameter must not be empty',
      },
    };
  }
  if (rawSearch && rawSearch.trim().length > 100) {
    return {
      ok: false,
      failure: {
        status: 422,
        code: 'VALIDATION_FAILED',
        detail: 'search query parameter must be 100 characters or fewer',
      },
    };
  }

  return {
    ok: true,
    filters: {
      page,
      pageSize,
      sort,
      direction,
      unitSlug: unitParsed.value,
      scenarioSlug: scenarioParsed.value,
      activityType,
      from: fromParsed.value,
      to: toParsed.value,
      interactionStatus,
      assessmentStatus,
      studentSlug,
      search: rawSearch ? rawSearch.trim() : null,
    },
  };
}

function buildFilterConditions(filters: ParsedResultFilters) {
  const conditions = [];
  if (filters.unitSlug) {
    conditions.push(eq(learningUnits.slug, filters.unitSlug));
  }
  if (filters.scenarioSlug) {
    conditions.push(eq(scenarios.slug, filters.scenarioSlug));
  }
  if (filters.activityType) {
    conditions.push(eq(practiceSessions.activityType, filters.activityType));
  }
  if (filters.from) {
    conditions.push(gte(practiceSessions.createdAt, filters.from));
  }
  if (filters.to) {
    conditions.push(lt(practiceSessions.createdAt, filters.to));
  }
  if (filters.interactionStatus) {
    conditions.push(
      eq(practiceSessions.interactionStatus, filters.interactionStatus),
    );
  }
  if (filters.assessmentStatus) {
    conditions.push(eq(assessmentResults.status, filters.assessmentStatus));
  }
  if (filters.studentSlug) {
    conditions.push(eq(userProfiles.slug, filters.studentSlug));
  }
  if (filters.search) {
    const pattern = `%${escapeIlikePattern(filters.search)}%`;
    const searchCondition = or(
      ilike(users.name, pattern),
      ilike(learningUnitVersions.title, pattern),
      ilike(scenarioVersions.title, pattern),
      ilike(practiceSessions.slug, pattern),
    );
    if (searchCondition) conditions.push(searchCondition);
  }
  return conditions.length > 0 ? and(...conditions) : undefined;
}

export async function listLecturerResults(
  db: AppDb,
  searchParams: URLSearchParams,
): Promise<
  { ok: true; page: ResultPage } | { ok: false; failure: DomainFailure }
> {
  const parsed = parseResultFilters(searchParams);
  if (!parsed.ok) return parsed;
  const { filters } = parsed;
  const filterWhere = buildFilterConditions(filters);
  const eligibility = reportingEligibilitySql();
  const whereClause = filterWhere ? and(eligibility, filterWhere) : eligibility;
  const sortCol = (() => {
    switch (filters.sort) {
      case 'updatedAt':
        return practiceSessions.updatedAt;
      case 'studentName':
        return users.name;
      case 'activityType':
        return practiceSessions.activityType;
      case 'createdAt':
      default:
        return practiceSessions.createdAt;
    }
  })();
  const dirFn = filters.direction === 'asc' ? asc : desc;
  const offset = (filters.page - 1) * filters.pageSize;

  const rows = await db
    .select({
      studentSlug: userProfiles.slug,
      studentName: users.name,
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
      totalCount: sql<number | string>`count(*) over()`,
    })
    .from(practiceSessions)
    .innerJoin(userProfiles, eq(userProfiles.id, practiceSessions.studentId))
    .innerJoin(users, eq(users.id, userProfiles.authUserId))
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
    .where(whereClause)
    .orderBy(dirFn(sortCol), dirFn(practiceSessions.id))
    .limit(filters.pageSize)
    .offset(offset);
  let totalCount = Number(rows[0]?.totalCount ?? 0);
  if (rows.length === 0 && offset > 0) {
    const [countRow] = await db
      .select({ total: sql<number | string>`count(*)` })
      .from(practiceSessions)
      .innerJoin(userProfiles, eq(userProfiles.id, practiceSessions.studentId))
      .innerJoin(users, eq(users.id, userProfiles.authUserId))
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
      .leftJoin(
        assessmentResults,
        eq(assessmentResults.sessionId, practiceSessions.id),
      )
      .where(whereClause);
    totalCount = Number(countRow?.total ?? 0);
  }
  const items = rows.map((row) => ({
    studentSlug: row.studentSlug,
    studentName: row.studentName,
    session: {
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
    },
  }));

  const page = resultPageSchema.parse({
    items,
    pagination: {
      page: filters.page,
      pageSize: filters.pageSize,
      total: String(totalCount),
    },
  });

  return { ok: true, page };
}

export async function getLecturerResultDetail(
  db: AppDb,
  params: { sessionSlug: string },
): Promise<
  | { ok: true; detail: LecturerResultDetail }
  | { ok: false; failure: DomainFailure }
> {
  const [owner] = await db
    .select({
      studentId: practiceSessions.studentId,
      studentSlug: userProfiles.slug,
      studentName: users.name,
    })
    .from(practiceSessions)
    .innerJoin(userProfiles, eq(userProfiles.id, practiceSessions.studentId))
    .innerJoin(users, eq(users.id, userProfiles.authUserId))
    .where(
      and(
        eq(practiceSessions.slug, params.sessionSlug),
        reportingEligibilitySql(),
      ),
    )
    .limit(1);

  if (!owner) {
    return {
      ok: false,
      failure: {
        status: 404,
        code: 'RESOURCE_NOT_FOUND',
        detail: 'Practice session was not found',
      },
    };
  }

  const outcome = await getOwnResult(db, {
    studentId: owner.studentId,
    sessionSlug: params.sessionSlug,
  });
  if (!outcome.ok) return outcome;

  const detail = lecturerResultDetailSchema.parse({
    studentSlug: owner.studentSlug,
    studentName: owner.studentName,
    result: outcome.result,
  });

  return { ok: true, detail };
}

export function escapeCsvCell(
  value: string | number | null | undefined,
): string {
  const raw = value === null || value === undefined ? '' : String(value);
  const safe =
    /^[\s\u0000-\u001f\u007f-\u009f\ufeff]/.test(raw) || /^[=+\-@]/.test(raw)
      ? `'${raw}`
      : raw;
  const escaped = safe.replaceAll('"', '""');
  return `"${escaped}"`;
}

export async function exportLecturerResultsCsv(
  db: AppDb,
  searchParams: URLSearchParams,
): Promise<
  | { ok: true; csv: string; filename: string; rowCount: number }
  | { ok: false; failure: DomainFailure }
> {
  if (process.env.ENABLE_SYNTHETIC_CSV_EXPORT !== 'true') {
    return {
      ok: false,
      failure: {
        status: 503,
        code: 'EXPORT_POLICY_REQUIRED',
        detail:
          'Research CSV export requires O-07 privacy and O-08 dataset column approval before enabling in production',
      },
    };
  }

  const parsed = parseResultFilters(searchParams);
  if (!parsed.ok) return parsed;
  const filterWhere = buildFilterConditions(parsed.filters);
  // The QA preview CSV remains synthetic-only: participant rows can never
  // enter even with permissive filters. Synthetic rows satisfy the eligibility
  // predicate through its synthetic branch, which is exempt from participant
  // consent, while contradictory provenance tuples are still excluded.
  const syntheticOnly = and(
    eq(practiceSessions.synthetic, true),
    reportingEligibilitySql(),
  );
  const whereClause = filterWhere
    ? and(syntheticOnly, filterWhere)
    : syntheticOnly;

  // One REPEATABLE READ transaction gives the allowlist projection and the
  // 5000-row cap a single consistent snapshot, so concurrent inserts or
  // assessment updates cannot tear rows, mix excluded rows or bypass the cap.
  const rows = await db.transaction(
    (tx) =>
      tx
        .select({
          sessionId: practiceSessions.id,
          studentId: practiceSessions.studentId,
          unitSlug: learningUnits.slug,
          unitVersion: learningUnitVersions.versionNo,
          scenarioSlug: scenarios.slug,
          scenarioVersion: scenarioVersions.versionNo,
          configurationVersion: activityConfigurationVersions.versionNo,
          activityType: practiceSessions.activityType,
          interactionStatus: practiceSessions.interactionStatus,
          endReason: practiceSessions.endReason,
          assessmentStatus: assessmentResults.status,
          finalScore: assessmentResults.finalScore,
          rubricKey: rubricVersions.rubricKey,
          rubricVersion: rubricVersions.versionNo,
          formulaKey: rubricVersions.formulaKey,
          scoreMin: rubricVersions.scoreMin,
          scoreMax: rubricVersions.scoreMax,
          synthetic: practiceSessions.synthetic,
          createdAt: practiceSessions.createdAt,
          assessedAt: assessmentResults.assessedAt,
        })
        .from(practiceSessions)
        .innerJoin(
          userProfiles,
          eq(userProfiles.id, practiceSessions.studentId),
        )
        .innerJoin(users, eq(users.id, userProfiles.authUserId))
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
        .innerJoin(
          activityConfigurationVersions,
          eq(
            activityConfigurationVersions.id,
            practiceSessions.activityConfigurationVersionId,
          ),
        )
        .leftJoin(
          assessmentResults,
          eq(assessmentResults.sessionId, practiceSessions.id),
        )
        .leftJoin(
          aiConfigurationVersions,
          eq(
            aiConfigurationVersions.id,
            practiceSessions.aiConfigurationVersionId,
          ),
        )
        .leftJoin(
          rubricVersions,
          eq(rubricVersions.id, aiConfigurationVersions.rubricVersionId),
        )
        .where(whereClause)
        .orderBy(desc(practiceSessions.createdAt), desc(practiceSessions.id))
        .limit(MAX_CSV_ROWS + 1),
    { isolationLevel: 'repeatable read' },
  );

  if (rows.length > MAX_CSV_ROWS) {
    return {
      ok: false,
      failure: {
        status: 413,
        code: 'PAYLOAD_TOO_LARGE',
        detail: `Filtered synthetic export exceeds the ${MAX_CSV_ROWS}-row limit; narrow filters`,
      },
    };
  }

  const pseudonymizer = createExportPseudonymizer();
  const header = SYNTHETIC_EXPORT_COLUMNS.map(escapeCsvCell).join(',');

  const lines = rows.map((row) =>
    [
      pseudonymizer.recordReference(row.sessionId),
      pseudonymizer.participantReference(row.studentId),
      row.unitSlug,
      row.unitVersion,
      row.scenarioSlug,
      row.scenarioVersion,
      row.configurationVersion,
      row.activityType,
      row.interactionStatus,
      row.endReason,
      row.assessmentStatus,
      row.assessmentStatus === 'completed' ? row.finalScore : null,
      row.rubricKey,
      row.rubricVersion,
      row.formulaKey,
      row.scoreMin,
      row.scoreMax,
      row.synthetic === true ? 'true' : 'false',
      row.createdAt.toISOString(),
      row.assessedAt ? row.assessedAt.toISOString() : null,
    ]
      .map(escapeCsvCell)
      .join(','),
  );

  return {
    ok: true,
    csv: [header, ...lines].join('\r\n'),
    filename: 'i-serve-synthetic-results.csv',
    rowCount: rows.length,
  };
}
