import { randomInt } from 'node:crypto';
import { and, desc, eq } from '../../infrastructure/database/client';
import type { DatabaseClient } from '../../infrastructure/database/client';
import {
  activitySelectionCycleQuestions,
  activitySelectionCycles,
} from '../../infrastructure/database/schema';
import {
  QUESTION_CATEGORY_QUORUM,
  type QuestionType,
} from '../../contracts/dto';
import type { DomainFailure } from '../conversation/policy-gate';
import {
  CATEGORY_ORDER,
  isSelectableCandidate,
  type QuestionPoolRow,
} from '../learning-content/question-eligibility';
import {
  contextualInsufficientCategoryFailure,
  filterCandidatesByContextualEligibility,
  isContextualEligibilityEnabled,
} from '../learning-content/contextual-eligibility';

type Tx = Pick<
  DatabaseClient['db'],
  'select' | 'insert' | 'update' | 'delete' | 'execute'
>;

export interface SelectedQuestionSlot {
  position: number;
  questionId: string;
  questionKey: string;
  questionType: QuestionType;
}

export type SelectQuestionPackageResult =
  | { ok: true; slots: SelectedQuestionSlot[] }
  | { ok: false; failure: DomainFailure };

export type RandomIndex = (maxExclusive: number) => number;

const defaultRandom: RandomIndex = (maxExclusive) => randomInt(0, maxExclusive);

interface ActiveCycle {
  id: string;
  cycleNo: number;
}

interface CategorySelectionPlan {
  questionType: QuestionType;
  activeCycle: ActiveCycle | null;
  renewal: boolean;
  /** Keys consumed from the open cycle (or the new cycle 1 when none exists). */
  currentCycleKeys: string[];
  /** Keys written into the renewed cycle when the open cycle is exhausted. */
  renewalCycleKeys: string[];
  picked: QuestionPoolRow[];
}

function shuffle<T>(items: readonly T[], random: RandomIndex): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = random(i + 1);
    const tmp = copy[i];
    copy[i] = copy[j];
    copy[j] = tmp;
  }
  return copy;
}

/** One candidate per stable question key; the pool is version-scoped. */
function candidatesByKey(
  pool: QuestionPoolRow[],
  questionType: QuestionType,
): QuestionPoolRow[] {
  const byKey = new Map<string, QuestionPoolRow>();
  for (const row of pool) {
    if (!isSelectableCandidate(row, questionType)) continue;
    if (!byKey.has(row.questionKey)) byKey.set(row.questionKey, row);
  }
  return [...byKey.values()];
}

async function loadActiveCycle(
  tx: Tx,
  scope: { studentId: string; scenarioId: string; questionType: QuestionType },
): Promise<ActiveCycle | null> {
  const [active] = await tx
    .select({
      id: activitySelectionCycles.id,
      cycleNo: activitySelectionCycles.cycleNo,
    })
    .from(activitySelectionCycles)
    .where(
      and(
        eq(activitySelectionCycles.studentId, scope.studentId),
        eq(activitySelectionCycles.scenarioId, scope.scenarioId),
        eq(activitySelectionCycles.questionType, scope.questionType),
      ),
    )
    .orderBy(desc(activitySelectionCycles.cycleNo))
    .limit(1)
    .for('update');
  return active ?? null;
}

async function loadUsedKeys(tx: Tx, cycleId: string): Promise<Set<string>> {
  const rows = await tx
    .select({ questionKey: activitySelectionCycleQuestions.questionKey })
    .from(activitySelectionCycleQuestions)
    .where(eq(activitySelectionCycleQuestions.cycleId, cycleId));
  return new Set(rows.map((row) => row.questionKey));
}

function insufficientCategoryFailure(
  questionType: QuestionType,
  requiredCount: number,
  availableCount: number,
): { ok: false; failure: DomainFailure } {
  return {
    ok: false,
    failure: {
      status: 409,
      code: 'READINESS_FAILED',
      detail: `Category ${questionType} requires ${requiredCount} eligible question(s) with reviewed audio (found ${availableCount})`,
      issues: [
        {
          path: 'questions',
          code: 'INSUFFICIENT_QUESTION_CATEGORIES',
          message: `Category ${questionType} requires ${requiredCount} selectable question(s)`,
        },
      ],
    },
  };
}

/**
 * Read-only planning pass: validates every category, loads cycle history and
 * computes the complete five-slot package before any write happens.
 */
async function planCategorizedQuestionPackage(
  tx: Tx,
  params: {
    studentId: string;
    scenarioId: string;
    pool: QuestionPoolRow[];
    random: RandomIndex;
    contextual?: boolean;
  },
): Promise<
  | { ok: true; slots: SelectedQuestionSlot[]; plans: CategorySelectionPlan[] }
  | { ok: false; failure: DomainFailure }
> {
  const selectedKeys = new Set<string>();
  const slots: SelectedQuestionSlot[] = [];
  const plans: CategorySelectionPlan[] = [];

  for (const questionType of CATEGORY_ORDER) {
    const requiredCount = QUESTION_CATEGORY_QUORUM[questionType];
    const candidates = candidatesByKey(params.pool, questionType).filter(
      (row) => !selectedKeys.has(row.questionKey),
    );
    if (candidates.length < requiredCount) {
      return params.contextual
        ? contextualInsufficientCategoryFailure(
            questionType,
            requiredCount,
            candidates.length,
          )
        : insufficientCategoryFailure(
            questionType,
            requiredCount,
            candidates.length,
          );
    }

    const activeCycle = await loadActiveCycle(tx, {
      studentId: params.studentId,
      scenarioId: params.scenarioId,
      questionType,
    });
    const used = activeCycle
      ? await loadUsedKeys(tx, activeCycle.id)
      : new Set<string>();
    const unused = shuffle(
      candidates.filter((row) => !used.has(row.questionKey)),
      params.random,
    );
    const picked = unused.slice(0, requiredCount);
    const renewal = picked.length < requiredCount;
    const remainingPool = candidates.filter(
      (row) => !picked.some((chosen) => chosen.questionKey === row.questionKey),
    );
    const renewalPicks = renewal
      ? shuffle(remainingPool, params.random).slice(
          0,
          requiredCount - picked.length,
        )
      : [];
    if (picked.length + renewalPicks.length !== requiredCount) {
      return {
        ok: false,
        failure: {
          status: 409,
          code: 'READINESS_FAILED',
          detail: `Category ${questionType} could not fill ${requiredCount} distinct question(s)`,
        },
      };
    }

    const fullPicked = [...picked, ...renewalPicks];
    plans.push({
      questionType,
      activeCycle,
      renewal,
      currentCycleKeys: picked.map((row) => row.questionKey),
      renewalCycleKeys: renewalPicks.map((row) => row.questionKey),
      picked: fullPicked,
    });
    for (const row of fullPicked) {
      selectedKeys.add(row.questionKey);
      slots.push({
        position: slots.length + 1,
        questionId: row.id,
        questionKey: row.questionKey,
        questionType,
      });
    }
  }

  return { ok: true, slots, plans };
}

async function createCycle(
  tx: Tx,
  scope: {
    studentId: string;
    scenarioId: string;
    questionType: QuestionType;
    cycleNo: number;
    createdAt?: Date;
    updatedAt?: Date;
  },
): Promise<ActiveCycle> {
  const [created] = await tx
    .insert(activitySelectionCycles)
    .values(scope)
    .returning({
      id: activitySelectionCycles.id,
      cycleNo: activitySelectionCycles.cycleNo,
    });
  return created;
}

async function recordCycleKeys(
  tx: Tx,
  cycleId: string,
  keys: string[],
  createdAt?: Date,
): Promise<void> {
  if (keys.length === 0) return;
  await tx
    .insert(activitySelectionCycleQuestions)
    .values(keys.map((questionKey) => ({ cycleId, questionKey, createdAt })))
    .onConflictDoNothing();
}

/**
 * Persists a fully validated selection plan. Any database error thrown here is
 * intentionally propagated so the caller's transaction rolls back all writes.
 */
async function applySelectionPlan(
  tx: Tx,
  scope: {
    studentId: string;
    scenarioId: string;
    createdAt?: Date;
    updatedAt?: Date;
  },
  plans: CategorySelectionPlan[],
): Promise<void> {
  for (const plan of plans) {
    let currentCycle = plan.activeCycle;
    if (currentCycle === null) {
      currentCycle = await createCycle(tx, {
        ...scope,
        questionType: plan.questionType,
        cycleNo: 1,
      });
    }
    await recordCycleKeys(
      tx,
      currentCycle.id,
      plan.currentCycleKeys,
      scope.createdAt,
    );
    if (plan.renewal) {
      const nextCycle = await createCycle(tx, {
        ...scope,
        questionType: plan.questionType,
        cycleNo: currentCycle.cycleNo + 1,
      });
      await recordCycleKeys(
        tx,
        nextCycle.id,
        plan.renewalCycleKeys,
        scope.createdAt,
      );
    }
  }
}

/**
 * Selects one compliant five-question package for a categorized bank.
 *
 * Per category: consume unused pool questions first, then start a fresh cycle
 * for that category only and fill the remaining slots from the renewed pool.
 * Usage is keyed by the version-independent `questionKey`, scoped to the
 * Student and logical Scenario, and persisted in the same transaction as the
 * session slots. Every category is validated before the first write; any
 * write failure throws so the caller's transaction rolls back completely.
 */
export async function selectCategorizedQuestionPackage(
  tx: Tx,
  params: {
    studentId: string;
    scenarioId: string;
    pool: QuestionPoolRow[];
    random?: RandomIndex;
    selectedAt?: Date;
    prerequisiteConversationSessionId?: string;
    configurationVersionId?: string;
    scenarioSlug?: string;
  },
): Promise<SelectQuestionPackageResult> {
  let pool = params.pool;
  let contextual = false;
  if (
    isContextualEligibilityEnabled() &&
    params.prerequisiteConversationSessionId &&
    params.configurationVersionId &&
    params.scenarioSlug
  ) {
    const filtered = await filterCandidatesByContextualEligibility(tx, {
      pool,
      prerequisiteConversationSessionId:
        params.prerequisiteConversationSessionId,
      configurationVersionId: params.configurationVersionId,
      scenarioSlug: params.scenarioSlug,
    });
    if (!filtered.ok) return filtered;
    pool = filtered.pool;
    contextual = filtered.status === 'active';
  }
  const random = params.random ?? defaultRandom;
  const planned = await planCategorizedQuestionPackage(tx, {
    studentId: params.studentId,
    scenarioId: params.scenarioId,
    pool,
    random,
    contextual,
  });
  if (!planned.ok) return planned;

  await applySelectionPlan(
    tx,
    {
      studentId: params.studentId,
      scenarioId: params.scenarioId,
      createdAt: params.selectedAt,
      updatedAt: params.selectedAt,
    },
    planned.plans,
  );
  return { ok: true, slots: planned.slots };
}
