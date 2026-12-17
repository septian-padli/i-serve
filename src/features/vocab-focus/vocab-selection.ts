import { randomInt } from 'node:crypto';
import {
  and,
  desc,
  eq,
  sql,
  type DatabaseClient,
} from '../../infrastructure/database/client';
import {
  vocabSelectionCycleReferences,
  vocabSelectionCycles,
} from '../../infrastructure/database/schema';
import type { DomainFailure } from '../conversation/policy-gate';
import {
  hasReviewedVocabAudio,
  type VocabPoolRow,
} from '../learning-content/vocab-eligibility';

type Tx = Pick<
  DatabaseClient['db'],
  'select' | 'insert' | 'update' | 'delete' | 'execute'
>;

export type RandomIndex = (maxExclusive: number) => number;
const defaultRandom: RandomIndex = (maxExclusive) => randomInt(0, maxExclusive);

export type VocabSelectionResult =
  | { ok: true; picked: VocabPoolRow[]; cycleCount: number }
  | { ok: false; failure: DomainFailure };

interface ActiveCycle {
  id: string;
  cycleNo: number;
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

async function loadActiveCycle(
  tx: Tx,
  scope: { studentId: string; scenarioId: string },
): Promise<ActiveCycle | null> {
  const [cycle] = await tx
    .select({
      id: vocabSelectionCycles.id,
      cycleNo: vocabSelectionCycles.cycleNo,
    })
    .from(vocabSelectionCycles)
    .where(
      and(
        eq(vocabSelectionCycles.studentId, scope.studentId),
        eq(vocabSelectionCycles.scenarioId, scope.scenarioId),
      ),
    )
    .orderBy(desc(vocabSelectionCycles.cycleNo))
    .limit(1);
  return cycle ?? null;
}

async function loadUsedReferenceKeys(
  tx: Tx,
  cycleId: string,
): Promise<Set<string>> {
  const rows = await tx
    .select({ referenceKey: vocabSelectionCycleReferences.referenceKey })
    .from(vocabSelectionCycleReferences)
    .where(eq(vocabSelectionCycleReferences.cycleId, cycleId));
  return new Set(rows.map((row) => row.referenceKey));
}

async function createCycle(
  tx: Tx,
  scope: { studentId: string; scenarioId: string },
  cycleNo: number,
  createdAt?: Date,
): Promise<string> {
  const [created] = await tx
    .insert(vocabSelectionCycles)
    .values({
      id: Bun.randomUUIDv7(),
      studentId: scope.studentId,
      scenarioId: scope.scenarioId,
      cycleNo,
      createdAt,
      updatedAt: createdAt,
    })
    .returning({ id: vocabSelectionCycles.id });
  return created.id;
}

async function recordCycleKeys(
  tx: Tx,
  cycleId: string,
  keys: string[],
  createdAt?: Date,
): Promise<void> {
  if (keys.length === 0) return;
  await tx
    .insert(vocabSelectionCycleReferences)
    .values(
      keys.map((referenceKey) => ({
        cycleId,
        referenceKey,
        createdAt,
      })),
    )
    .onConflictDoNothing();
}

/**
 * Randomized unused-first Vocab selection with atomic cycle renewal.
 *
 * Scope is Student + logical Scenario + stable `referenceKey`. The complete
 * plan (pool validation and non-duplication) is computed before any cycle write;
 * database writes throw so the caller's session transaction rolls back fully.
 */
export async function selectVocabReferences(
  tx: Tx,
  params: {
    studentId: string;
    scenarioId: string;
    pool: VocabPoolRow[];
    targetCount: number;
    random?: RandomIndex;
    selectedAt?: Date;
  },
): Promise<VocabSelectionResult> {
  const random = params.random ?? defaultRandom;
  if (!Number.isInteger(params.targetCount) || params.targetCount < 1) {
    return {
      ok: false,
      failure: {
        status: 409,
        code: 'READINESS_FAILED',
        detail: 'Language Boost requires a positive item count',
      },
    };
  }
  const byKey = new Map<string, VocabPoolRow>();
  for (const row of params.pool) {
    if (!hasReviewedVocabAudio(row)) continue;
    if (!byKey.has(row.referenceKey)) byKey.set(row.referenceKey, row);
  }
  const available = [...byKey.values()];
  if (available.length < params.targetCount) {
    return {
      ok: false,
      failure: {
        status: 409,
        code: 'READINESS_FAILED',
        detail: `Language Boost requires at least ${params.targetCount} distinct eligible references with reviewed audio (found ${available.length})`,
      },
    };
  }

  await tx.execute(
    sql`SELECT pg_advisory_xact_lock(hashtext('vocab-select'), hashtext(${`${params.studentId}:${params.scenarioId}`}))`,
  );
  const active = await loadActiveCycle(tx, {
    studentId: params.studentId,
    scenarioId: params.scenarioId,
  });
  const usedKeys = active
    ? await loadUsedReferenceKeys(tx, active.id)
    : new Set<string>();
  const shuffledPool = shuffle(available, random);
  const unused = shuffledPool.filter((row) => !usedKeys.has(row.referenceKey));

  let picked: VocabPoolRow[];
  let currentCycleKeys: string[];
  let renewalKeys: string[] = [];
  let renews = false;

  if (unused.length >= params.targetCount) {
    picked = unused.slice(0, params.targetCount);
    currentCycleKeys = picked.map((row) => row.referenceKey);
  } else {
    picked = [...unused];
    currentCycleKeys = unused.map((row) => row.referenceKey);
    const pickedKeys = new Set(picked.map((row) => row.referenceKey));
    const remainingNeeded = params.targetCount - picked.length;
    const renewedCandidates = shuffle(
      available.filter((row) => !pickedKeys.has(row.referenceKey)),
      random,
    );
    if (renewedCandidates.length < remainingNeeded) {
      return {
        ok: false,
        failure: {
          status: 409,
          code: 'READINESS_FAILED',
          detail: `Language Boost requires at least ${params.targetCount} distinct eligible references with reviewed audio`,
        },
      };
    }
    const renewed = renewedCandidates.slice(0, remainingNeeded);
    picked = [...picked, ...renewed];
    renewalKeys = renewed.map((row) => row.referenceKey);
    renews = true;
  }

  if (picked.length !== params.targetCount) {
    return {
      ok: false,
      failure: {
        status: 409,
        code: 'READINESS_FAILED',
        detail: `Language Boost could not select ${params.targetCount} distinct references`,
      },
    };
  }

  let cycleCount = active?.cycleNo ?? 0;
  let currentCycleId = active?.id ?? null;
  if (currentCycleId === null) {
    cycleCount = 1;
    currentCycleId = await createCycle(
      tx,
      { studentId: params.studentId, scenarioId: params.scenarioId },
      1,
      params.selectedAt,
    );
  }
  await recordCycleKeys(
    tx,
    currentCycleId,
    currentCycleKeys,
    params.selectedAt,
  );
  if (renews) {
    cycleCount += 1;
    const renewedCycleId = await createCycle(
      tx,
      { studentId: params.studentId, scenarioId: params.scenarioId },
      cycleCount,
      params.selectedAt,
    );
    await recordCycleKeys(tx, renewedCycleId, renewalKeys, params.selectedAt);
  }

  return { ok: true, picked, cycleCount };
}
