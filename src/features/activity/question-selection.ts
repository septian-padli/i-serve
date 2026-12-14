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

async function loadOrCreateActiveCycle(
  tx: Tx,
  scope: { studentId: string; scenarioId: string; questionType: QuestionType },
) {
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
  if (active) return active;
  const [created] = await tx
    .insert(activitySelectionCycles)
    .values({ ...scope, cycleNo: 1 })
    .returning({
      id: activitySelectionCycles.id,
      cycleNo: activitySelectionCycles.cycleNo,
    });
  return created;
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
 * Selects one compliant five-question package for a categorized bank.
 *
 * Per category: consume unused pool questions first, then start a fresh cycle
 * for that category only and fill the remaining slots from the renewed pool.
 * Usage is keyed by the version-independent `questionKey`, scoped to the
 * Student and logical Scenario, and persisted in the same transaction as the
 * session slots. A failed transaction consumes nothing.
 */
export async function selectCategorizedQuestionPackage(
  tx: Tx,
  params: {
    studentId: string;
    scenarioId: string;
    pool: QuestionPoolRow[];
    random?: RandomIndex;
  },
): Promise<SelectQuestionPackageResult> {
  const random = params.random ?? defaultRandom;
  const selectedKeys = new Set<string>();
  const slots: SelectedQuestionSlot[] = [];

  for (const questionType of CATEGORY_ORDER) {
    const requiredCount = QUESTION_CATEGORY_QUORUM[questionType];
    const candidates = candidatesByKey(params.pool, questionType).filter(
      (row) => !selectedKeys.has(row.questionKey),
    );
    if (candidates.length < requiredCount) {
      return insufficientCategoryFailure(
        questionType,
        requiredCount,
        candidates.length,
      );
    }

    const active = await loadOrCreateActiveCycle(tx, {
      studentId: params.studentId,
      scenarioId: params.scenarioId,
      questionType,
    });
    const used = await loadUsedKeys(tx, active.id);
    const unused = shuffle(
      candidates.filter((row) => !used.has(row.questionKey)),
      random,
    );
    const picked = unused.slice(0, requiredCount);

    if (picked.length > 0) {
      // Keys taken from the still-open cycle were unused, so they join that
      // cycle's history before any renewal starts.
      await tx
        .insert(activitySelectionCycleQuestions)
        .values(
          picked.map((row) => ({
            cycleId: active.id,
            questionKey: row.questionKey,
          })),
        )
        .onConflictDoNothing();
    }

    if (picked.length < requiredCount) {
      const remainingPool = candidates.filter(
        (row) =>
          !picked.some((chosen) => chosen.questionKey === row.questionKey),
      );
      const [nextCycle] = await tx
        .insert(activitySelectionCycles)
        .values({
          studentId: params.studentId,
          scenarioId: params.scenarioId,
          questionType,
          cycleNo: active.cycleNo + 1,
        })
        .returning({
          id: activitySelectionCycles.id,
          cycleNo: activitySelectionCycles.cycleNo,
        });
      const refill = shuffle(remainingPool, random).slice(
        0,
        requiredCount - picked.length,
      );
      if (refill.length > 0) {
        await tx
          .insert(activitySelectionCycleQuestions)
          .values(
            refill.map((row) => ({
              cycleId: nextCycle.id,
              questionKey: row.questionKey,
            })),
          )
          .onConflictDoNothing();
      }
      picked.push(...refill);
    }

    if (picked.length !== requiredCount) {
      return {
        ok: false,
        failure: {
          status: 409,
          code: 'READINESS_FAILED',
          detail: `Category ${questionType} could not fill ${requiredCount} distinct question(s)`,
        },
      };
    }

    for (const row of picked) {
      selectedKeys.add(row.questionKey);
      slots.push({
        position: slots.length + 1,
        questionId: row.id,
        questionKey: row.questionKey,
        questionType,
      });
    }
  }

  return { ok: true, slots };
}
