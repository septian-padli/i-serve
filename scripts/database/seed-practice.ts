import { and, asc, eq, inArray, like } from 'drizzle-orm';
import type { DatabaseClient } from '../../src/infrastructure/database/client';
import {
  activityAnswers,
  activityConfigurations,
  activityConfigurationVersions,
  activitySessionQuestions,
  activitySessions,
  conversationSessions,
  learningUnits,
  learningUnitVersions,
  practiceSessions,
  scenarios,
  scenarioVersions,
  spokenActivityConfigurations,
  userProfiles,
  users,
  vocabConfigurations,
  vocabItemAttempts,
  vocabSessionItems,
  vocabSessions,
} from '../../src/infrastructure/database/schema';
import type { TemporaryEvidenceStore } from '../../src/infrastructure/evidence/types';
import { getSharedEvidenceStore } from '../../src/infrastructure/evidence/local-file-evidence-store';
import { upsertTemporaryEvidenceRef } from '../../src/infrastructure/evidence/evidence-refs';
import { purgeSessionEvidence } from '../../src/worker/handlers/cleanup-evidence';
import { createSessionSlug } from '../../src/features/conversation/session-etag';
import { loadQuestionPool } from '../../src/features/learning-content/question-eligibility';
import { selectCategorizedQuestionPackage } from '../../src/features/activity/question-selection';
import { loadSelectableVocabPool } from '../../src/features/learning-content/vocab-eligibility';
import { selectVocabReferences } from '../../src/features/vocab-focus/vocab-selection';
import {
  assertPracticeFixtureCompatibility,
  buildPracticeFixtures,
  FIXTURE_START_DELAY_MS,
  FIXTURE_TERMINAL_DURATION_MS,
  PRACTICE_ACTIVITIES,
  SEED_FIXTURE_KEY_PREFIX,
  type PracticeFixture,
  type SeedActivityType,
} from './fixtures/practice-sessions';
import {
  decideSyntheticVocabAssessment,
  formatDecimalScore,
  generateSyntheticPcmWav,
  syntheticSpeechMetrics,
  type SyntheticPcmWavResult,
} from './fixtures/synthetic-student-evidence';
import { resolveSeedDatasetAnchor } from './seed-anchor';
import { SEED_UNITS } from './seed-content';

type Db = DatabaseClient['db'];
type DbExecutor = Pick<
  DatabaseClient['db'],
  'select' | 'insert' | 'update' | 'delete' | 'execute'
>;

const EVIDENCE_TTL_MS = 15 * 60 * 1000;
const QUALIFYING_CONVERSATION_END_REASONS = [
  'objectives_met',
  'manual_finish',
] as const;

interface SpokenConfigSnapshot {
  questionBankMode: string;
  maxAnswerDurationMs: number | null;
  maxAnswerSubmissions: number | null;
}

interface VocabConfigSnapshot {
  itemCount: number;
  minimumScore: number;
  maxAcademicAttempts: number;
  referenceAudioEnabled: boolean;
}

interface TargetRow {
  scenarioId: string;
  scenarioSlug: string;
  scenarioVersionId: string;
  objectives: unknown;
  unitVersionId: string;
  configVersionId: string;
  aiConfigVersionId: string | null;
  spokenConfig?: SpokenConfigSnapshot;
  vocabConfig?: VocabConfigSnapshot;
}

interface ExistingPracticeRow {
  id: string;
  creationKey: string;
  studentId: string;
  activityType: string;
  interactionStatus: string;
  endReason: string | null;
  scenarioVersionId: string;
  activityConfigurationVersionId: string;
  aiConfigurationVersionId: string;
  synthetic: boolean;
  createdAt: Date;
  endedAt: Date | null;
}

interface ConversationOffer {
  sessionId: string;
  endedAt: Date;
}

export interface PracticeSeedReport {
  created: number;
  existing: number;
  evidenceCleaned: number;
}

function fixtureEmails(): string[] {
  return Array.from({ length: 18 }, (_, index) =>
    index === 0 ? 'mahasiswa@example.com' : `mahasiswa${index + 1}@example.com`,
  );
}

function expectedInteractionStatus(
  fixture: PracticeFixture,
): 'finished' | 'failed' | 'cancelled' | 'active' {
  if (fixture.outcome === 'failed') return 'failed';
  if (fixture.outcome === 'cancelled') return 'cancelled';
  if (fixture.outcome === 'in_progress') return 'active';
  return 'finished';
}

function endReasonFor(
  fixture: PracticeFixture,
):
  | 'objectives_met'
  | 'manual_finish'
  | 'technical_failure'
  | 'cancelled'
  | 'vocab_policy'
  | null {
  if (fixture.outcome === 'failed') return 'technical_failure';
  if (fixture.outcome === 'cancelled') return 'cancelled';
  if (fixture.outcome === 'in_progress') return null;
  if (fixture.activityType === 'vocab_focus') return 'vocab_policy';
  if (
    fixture.activityType === 'conversation' &&
    fixture.outcome === 'completed_scored'
  ) {
    return 'objectives_met';
  }
  return 'manual_finish';
}

function objectiveKeysFrom(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const keys: string[] = [];
  for (const item of value) {
    if (!item || typeof item !== 'object') continue;
    const key = (item as { key?: unknown }).key;
    if (typeof key === 'string' && key.length > 0) keys.push(key);
  }
  return keys;
}

function deterministicRandom(
  seedKey: string,
): (maxExclusive: number) => number {
  let state = 2_166_136_261;
  for (let index = 0; index < seedKey.length; index += 1) {
    state ^= seedKey.charCodeAt(index);
    state = Math.imul(state, 16_777_619);
  }
  state >>>= 0;
  return (maxExclusive: number) => {
    if (maxExclusive <= 1) return 0;
    state = (Math.imul(state, 1_664_525) + 1_013_904_223) >>> 0;
    return state % maxExclusive;
  };
}

async function loadStudentIds(db: Db): Promise<string[]> {
  const emails = fixtureEmails();
  const rows = await db
    .select({
      id: userProfiles.id,
      email: users.email,
      status: userProfiles.status,
      emailVerified: users.emailVerified,
    })
    .from(userProfiles)
    .innerJoin(users, eq(users.id, userProfiles.authUserId))
    .where(and(eq(userProfiles.role, 'student'), inArray(users.email, emails)));
  const byEmail = new Map(rows.map((row) => [row.email, row]));
  if (
    emails.some((email) => {
      const row = byEmail.get(email);
      return !row || row.status !== 'active' || !row.emailVerified;
    })
  ) {
    throw new Error(
      'Seed the 18 active, verified fixture Students before practice history',
    );
  }
  return emails.map((email) => byEmail.get(email)!.id);
}

async function loadTargets(
  db: Db,
  activityType: SeedActivityType,
): Promise<TargetRow[]> {
  const rows = await db
    .select({
      scenarioId: scenarios.id,
      scenarioSlug: scenarios.slug,
      scenarioVersionId: scenarioVersions.id,
      objectives: scenarioVersions.objectives,
      unitVersionId: learningUnitVersions.id,
      configVersionId: activityConfigurationVersions.id,
      aiConfigVersionId: activityConfigurationVersions.aiConfigurationVersionId,
    })
    .from(scenarios)
    .innerJoin(
      scenarioVersions,
      eq(scenarioVersions.id, scenarios.publishedVersionId),
    )
    .innerJoin(learningUnits, eq(learningUnits.id, scenarios.unitId))
    .innerJoin(
      learningUnitVersions,
      eq(learningUnitVersions.id, learningUnits.publishedVersionId),
    )
    .innerJoin(
      activityConfigurations,
      eq(activityConfigurations.scenarioId, scenarios.id),
    )
    .innerJoin(
      activityConfigurationVersions,
      eq(
        activityConfigurationVersions.id,
        activityConfigurations.publishedVersionId,
      ),
    )
    .where(
      and(
        eq(activityConfigurations.activityType, activityType),
        eq(activityConfigurations.enabled, true),
        inArray(
          scenarios.slug,
          SEED_UNITS.flatMap((unit) =>
            unit.scenarios.map((scenario) => scenario.slug),
          ),
        ),
      ),
    )
    .orderBy(asc(scenarios.slug));
  if (rows.length !== 4 || rows.some((row) => !row.aiConfigVersionId)) {
    throw new Error(
      `Four published ${activityType} fixture configurations are required before practice history`,
    );
  }
  const targets: TargetRow[] = rows.map((row) => ({
    ...row,
    aiConfigVersionId: row.aiConfigVersionId!,
  }));

  if (activityType === 'activity') {
    for (const target of targets) {
      const [spoken] = await db
        .select({
          questionBankMode: spokenActivityConfigurations.questionBankMode,
          maxAnswerDurationMs: spokenActivityConfigurations.maxAnswerDurationMs,
          maxAnswerSubmissions:
            spokenActivityConfigurations.maxAnswerSubmissions,
        })
        .from(spokenActivityConfigurations)
        .where(
          eq(
            spokenActivityConfigurations.configurationVersionId,
            target.configVersionId,
          ),
        )
        .limit(1);
      if (!spoken || spoken.questionBankMode !== 'categorized') {
        throw new Error(
          `Categorized Catch the Point configuration is required for ${target.scenarioSlug}`,
        );
      }
      target.spokenConfig = spoken;
    }
  } else if (activityType === 'vocab_focus') {
    for (const target of targets) {
      const [vocab] = await db
        .select({
          itemCount: vocabConfigurations.itemCount,
          minimumScore: vocabConfigurations.minimumScore,
          maxAcademicAttempts: vocabConfigurations.maxAcademicAttempts,
          referenceAudioEnabled: vocabConfigurations.referenceAudioEnabled,
        })
        .from(vocabConfigurations)
        .where(
          eq(
            vocabConfigurations.configurationVersionId,
            target.configVersionId,
          ),
        )
        .limit(1);
      const minimumScore =
        vocab?.minimumScore === null || vocab?.minimumScore === undefined
          ? null
          : Number(vocab.minimumScore);
      if (
        !vocab ||
        vocab.itemCount === null ||
        vocab.itemCount <= 0 ||
        minimumScore === null ||
        !Number.isFinite(minimumScore) ||
        minimumScore <= 0 ||
        minimumScore > 100 ||
        vocab.maxAcademicAttempts === null ||
        vocab.maxAcademicAttempts <= 0 ||
        vocab.referenceAudioEnabled !== true
      ) {
        throw new Error(
          `Language Boost fixture configuration is incomplete for ${target.scenarioSlug}`,
        );
      }
      target.vocabConfig = {
        itemCount: vocab.itemCount,
        minimumScore,
        maxAcademicAttempts: vocab.maxAcademicAttempts,
        referenceAudioEnabled: vocab.referenceAudioEnabled,
      };
    }
  }
  return targets;
}

async function loadExistingPracticeRows(
  db: Db,
): Promise<ExistingPracticeRow[]> {
  const rows = await db
    .select({
      id: practiceSessions.id,
      creationKey: practiceSessions.creationKey,
      studentId: practiceSessions.studentId,
      activityType: practiceSessions.activityType,
      interactionStatus: practiceSessions.interactionStatus,
      endReason: practiceSessions.endReason,
      scenarioVersionId: practiceSessions.scenarioVersionId,
      activityConfigurationVersionId:
        practiceSessions.activityConfigurationVersionId,
      aiConfigurationVersionId: practiceSessions.aiConfigurationVersionId,
      synthetic: practiceSessions.synthetic,
      createdAt: practiceSessions.createdAt,
      endedAt: practiceSessions.endedAt,
    })
    .from(practiceSessions)
    .where(like(practiceSessions.creationKey, `${SEED_FIXTURE_KEY_PREFIX}%`));
  return rows as ExistingPracticeRow[];
}

function vocabAttemptAudioSeed(
  fixtureIndex: number,
  position: number,
  attemptNo: number,
): number {
  return fixtureIndex * 1_000 + position * 100 + attemptNo;
}

function syntheticPronunciationScore(input: {
  seed: number;
  minimumScore: number;
  shouldPass: boolean;
}): number {
  const threshold = Math.ceil(input.minimumScore);
  if (input.shouldPass) {
    const span = Math.max(1, 100 - threshold + 1);
    return Math.min(100, threshold + (input.seed % span));
  }
  const maxFail = Math.max(0, threshold - 1);
  return input.seed % Math.max(1, maxFail + 1);
}

function vocabAttemptFeedback(input: {
  referenceText: string;
  itemScore: string;
  minimumScore: number;
  meetsThreshold: boolean;
  metrics: ReturnType<typeof syntheticSpeechMetrics>;
}): string {
  const summary = input.meetsThreshold
    ? `Passed "${input.referenceText}" with score ${input.itemScore} (minimum ${formatDecimalScore(input.minimumScore)}).`
    : `Score ${input.itemScore} is below the minimum ${formatDecimalScore(input.minimumScore)} for "${input.referenceText}".`;
  return `[SYNTHETIC] Synthetic development assessment. ${summary} Measured accuracy ${input.metrics.accuracyScore}, fluency ${input.metrics.fluencyScore}, completeness ${input.metrics.completenessScore}.`;
}

interface PlannedVocabAttempt {
  id: string;
  submissionKey: string;
  submissionNo: number;
  academicAttemptNo: number | null;
  status: 'assessed' | 'technical_failed';
  itemScore: string | null;
  meetsThreshold: boolean | null;
  feedback: string;
  submittedAt: Date;
  assessedAt: Date | null;
  durationMs: number;
  audioSha256: string;
  failureCode: string | null;
  updatedAt: Date;
}

interface PlannedVocabItem {
  id: string;
  referenceId: string;
  position: number;
  status: 'pending' | 'in_progress' | 'passed' | 'exhausted' | 'skipped';
  audioPlayedCount: number;
  selectedAttemptId: string | null;
  resolvedAt: Date | null;
  updatedAt: Date;
  attempts: PlannedVocabAttempt[];
}

function planVocabItem(input: {
  fixture: PracticeFixture;
  reference: { id: string; referenceText: string };
  position: number;
  config: VocabConfigSnapshot;
  startedAt: Date;
  endedAt: Date | null;
  outcome: PracticeFixture['outcome'];
  cursorRef: { ms: number };
}): PlannedVocabItem {
  const { fixture, reference, position, config, startedAt, endedAt, outcome } =
    input;
  const itemId = Bun.randomUUIDv7();
  const attempts: PlannedVocabAttempt[] = [];
  const maxAttempts = config.maxAcademicAttempts;

  const pushAttempt = (
    attemptNo: number,
    kind: 'pass' | 'fail' | 'technical_failed',
  ) => {
    const seed = vocabAttemptAudioSeed(fixture.index, position, attemptNo);
    const durationMs =
      420 + ((fixture.index * 17 + position * 23 + attemptNo * 31) % 220);
    const wav: SyntheticPcmWavResult = generateSyntheticPcmWav({
      durationMs,
      seed,
    });
    const submittedAt = new Date(input.cursorRef.ms);
    if (kind === 'technical_failed') {
      input.cursorRef.ms += 5_000;
      const decision = decideSyntheticVocabAssessment({
        status: 'technical_failed',
        metrics: null,
        failureCode: 'SPEECH_PROVIDER_TIMEOUT',
      });
      if (decision.kind !== 'technical_failed') {
        throw new Error('Unexpected synthetic technical failure decision');
      }
      attempts.push({
        id: Bun.randomUUIDv7(),
        submissionKey: `${fixture.creationKey}:item-${position}:attempt-${attemptNo}`,
        submissionNo: attemptNo,
        academicAttemptNo: null,
        status: 'technical_failed',
        itemScore: null,
        meetsThreshold: null,
        feedback:
          '[SYNTHETIC] Synthetic development assessment. Pronunciation service is temporarily unavailable. Your practice retry was preserved.',
        submittedAt,
        assessedAt: null,
        durationMs: wav.durationMs,
        audioSha256: wav.sha256,
        failureCode: decision.failureCode,
        updatedAt: submittedAt,
      });
      return;
    }
    const assessedAt = new Date(input.cursorRef.ms + 3_000);
    input.cursorRef.ms += 5_000;
    if (endedAt && assessedAt.getTime() > endedAt.getTime()) {
      throw new Error(
        `Vocab attempt chronology exceeds session end for ${fixture.creationKey}`,
      );
    }
    const pronunciationScore = syntheticPronunciationScore({
      seed,
      minimumScore: config.minimumScore,
      shouldPass: kind === 'pass',
    });
    const metrics = syntheticSpeechMetrics({
      seed,
      pronunciationScore,
      referenceText: reference.referenceText,
    });
    const decision = decideSyntheticVocabAssessment({ metrics });
    if (decision.kind !== 'assessed') {
      throw new Error(
        `Synthetic vocab decision was ${decision.kind} for ${fixture.creationKey}`,
      );
    }
    const itemScore = formatDecimalScore(decision.score);
    const meetsThreshold = decision.score >= config.minimumScore;
    if (meetsThreshold !== (kind === 'pass')) {
      throw new Error(
        `Synthetic vocab score did not match planned threshold for ${fixture.creationKey}`,
      );
    }
    attempts.push({
      id: Bun.randomUUIDv7(),
      submissionKey: `${fixture.creationKey}:item-${position}:attempt-${attemptNo}`,
      submissionNo: attemptNo,
      academicAttemptNo: attemptNo,
      status: 'assessed',
      itemScore,
      meetsThreshold,
      feedback: vocabAttemptFeedback({
        referenceText: reference.referenceText,
        itemScore,
        minimumScore: config.minimumScore,
        meetsThreshold,
        metrics,
      }),
      submittedAt,
      assessedAt,
      durationMs: wav.durationMs,
      audioSha256: wav.sha256,
      failureCode: null,
      updatedAt: assessedAt,
    });
  };

  if (outcome === 'completed_scored' || outcome === 'assessment_pending') {
    const selector = (fixture.index * 7 + position * 13) % 10;
    const plan: Array<'pass' | 'fail'> = [];
    if (selector <= 4) {
      plan.push('pass');
    } else if (selector <= 6) {
      if (maxAttempts >= 2) plan.push('fail', 'pass');
      else plan.push('fail');
    } else if (selector === 7 && maxAttempts >= 3) {
      plan.push('fail', 'fail', 'pass');
    } else {
      plan.push(...Array.from({ length: maxAttempts }, () => 'fail' as const));
    }
    for (const [index, kind] of plan.entries()) {
      pushAttempt(index + 1, kind);
    }
  } else if (outcome === 'failed' && position === 1) {
    pushAttempt(1, 'technical_failed');
  } else if (outcome === 'in_progress') {
    if (position === 1) pushAttempt(1, 'pass');
    else if (position === 2 && maxAttempts > 1) pushAttempt(1, 'fail');
  }

  const passing = attempts.find((attempt) => attempt.meetsThreshold === true);
  let status: PlannedVocabItem['status'] = 'pending';
  let selectedAttemptId: string | null = null;
  let resolvedAt: Date | null = null;
  if (outcome === 'completed_withheld') {
    status = 'skipped';
    resolvedAt = endedAt;
  } else if (passing) {
    status = 'passed';
    selectedAttemptId = passing.id;
    resolvedAt = passing.assessedAt;
  } else if (
    attempts.length > 0 &&
    attempts.every((attempt) => attempt.status === 'assessed') &&
    attempts.length >= maxAttempts
  ) {
    const last = attempts[attempts.length - 1]!;
    status = 'exhausted';
    selectedAttemptId = last.id;
    resolvedAt = last.assessedAt;
  } else if (attempts.length > 0) {
    status = 'in_progress';
  }

  if (
    ['completed_scored', 'assessment_pending'].includes(outcome) &&
    status !== 'passed' &&
    status !== 'exhausted'
  ) {
    throw new Error(
      `Finished synthetic vocab item did not resolve for ${fixture.creationKey}:${position}`,
    );
  }

  const latestAttempt = attempts[attempts.length - 1];
  return {
    id: itemId,
    referenceId: reference.id,
    position,
    status,
    audioPlayedCount: attempts.length > 0 || status === 'skipped' ? 1 : 0,
    selectedAttemptId,
    resolvedAt,
    updatedAt:
      resolvedAt ??
      latestAttempt?.assessedAt ??
      latestAttempt?.submittedAt ??
      startedAt,
    attempts,
  };
}

interface PreparedActivityAnswer {
  position: number;
  questionId: string;
  isBoolean: boolean;
  booleanValue: boolean | null;
  submittedAt: Date;
  acceptedAt: Date;
  wav: SyntheticPcmWavResult | null;
}

async function seedConversation(
  tx: DbExecutor,
  fixture: PracticeFixture,
  studentId: string,
  target: TargetRow,
): Promise<{
  sessionId: string;
  conversation?: ConversationOffer;
}> {
  const createdAt = fixture.createdAt;
  const startedAt = new Date(createdAt.getTime() + FIXTURE_START_DELAY_MS);
  const active = fixture.outcome === 'in_progress';
  const endedAt = active
    ? null
    : new Date(startedAt.getTime() + FIXTURE_TERMINAL_DURATION_MS);
  const status = expectedInteractionStatus(fixture);
  const endReason = endReasonFor(fixture);
  const objectiveStatus =
    status === 'finished' ? 'met' : status === 'failed' ? 'unknown' : 'pending';
  const objectiveOutcomes = Object.fromEntries(
    objectiveKeysFrom(target.objectives).map((key) => [key, objectiveStatus]),
  );
  const sessionId = Bun.randomUUIDv7();
  const updatedAt = endedAt ?? startedAt;

  await tx.insert(practiceSessions).values({
    id: sessionId,
    studentId,
    slug: createSessionSlug(),
    unitVersionId: target.unitVersionId,
    scenarioVersionId: target.scenarioVersionId,
    activityConfigurationVersionId: target.configVersionId,
    activityType: 'conversation',
    aiConfigurationVersionId: target.aiConfigVersionId!,
    creationKey: fixture.creationKey,
    interactionStatus: status,
    endReason,
    startedAt,
    endedAt,
    lastActivityAt: endedAt ?? startedAt,
    stateRevision: 0,
    synthetic: true,
    createdAt,
    updatedAt,
  });
  await tx.insert(conversationSessions).values({
    sessionId,
    studentTurnCount: status === 'finished' ? 4 : 1,
    objectiveOutcomes,
  });
  return {
    sessionId,
    conversation:
      status === 'finished' && endedAt ? { sessionId, endedAt } : undefined,
  };
}

async function seedActivity(
  db: Db,
  tx: DbExecutor,
  evidenceStore: TemporaryEvidenceStore,
  fixture: PracticeFixture,
  studentId: string,
  target: TargetRow,
  conversationOffers: Map<string, ConversationOffer[]>,
): Promise<{ sessionId: string; cleanedEvidence: boolean }> {
  const spokenConfig = target.spokenConfig;
  if (!spokenConfig) {
    throw new Error(
      `Catch the Point configuration missing for ${target.scenarioSlug}`,
    );
  }
  const createdAt = fixture.createdAt;
  const startedAt = new Date(createdAt.getTime() + FIXTURE_START_DELAY_MS);
  const active = fixture.outcome === 'in_progress';
  const terminalStatus = expectedInteractionStatus(fixture);
  const endReason = endReasonFor(fixture);
  const endedAt = active
    ? null
    : new Date(startedAt.getTime() + FIXTURE_TERMINAL_DURATION_MS);
  const finished = terminalStatus === 'finished';

  const offers = conversationOffers.get(
    `${studentId}:${target.scenarioVersionId}`,
  );
  const prerequisite = (offers ?? [])
    .filter((offer) => offer.endedAt.getTime() < createdAt.getTime())
    .sort(
      (left, right) =>
        right.endedAt.getTime() - left.endedAt.getTime() ||
        (right.sessionId > left.sessionId ? 1 : -1),
    )[0];
  if (!prerequisite) {
    throw new Error(
      `No earlier finished synthetic Conversation prerequisite for ${fixture.creationKey} (${target.scenarioSlug})`,
    );
  }

  const pool = await loadQuestionPool(tx as Db, target.configVersionId);
  const selection = await selectCategorizedQuestionPackage(tx, {
    studentId,
    scenarioId: target.scenarioId,
    pool,
    random: deterministicRandom(fixture.creationKey),
    selectedAt: createdAt,
  });
  if (!selection.ok) {
    throw new Error(
      `Catch the Point selection failed for ${fixture.creationKey}: ${selection.failure.detail ?? selection.failure.code}`,
    );
  }
  const slots = [...selection.slots].sort(
    (left, right) => left.position - right.position,
  );
  if (slots.length !== 5) {
    throw new Error(
      `Catch the Point selection returned ${slots.length} slots for ${fixture.creationKey}`,
    );
  }

  const preparedAnswers: PreparedActivityAnswer[] = [];
  if (finished) {
    for (const slot of slots) {
      const isBoolean = slot.questionType === 'true_false';
      const submittedAt = new Date(startedAt.getTime() + slot.position * 4_000);
      const acceptedAt = new Date(submittedAt.getTime() + 2_000);
      if (isBoolean) {
        preparedAnswers.push({
          position: slot.position,
          questionId: slot.questionId,
          isBoolean: true,
          booleanValue: (fixture.index + slot.position) % 2 === 0,
          submittedAt,
          acceptedAt,
          wav: null,
        });
        continue;
      }
      const durationMs =
        480 + ((fixture.index * 19 + slot.position * 29) % 220);
      const wav = generateSyntheticPcmWav({
        durationMs,
        seed: fixture.index * 1_000 + slot.position * 100 + 1,
      });
      if (
        spokenConfig.maxAnswerDurationMs !== null &&
        wav.durationMs > spokenConfig.maxAnswerDurationMs
      ) {
        throw new Error(
          `Synthetic answer exceeds maxAnswerDurationMs for ${fixture.creationKey}`,
        );
      }
      preparedAnswers.push({
        position: slot.position,
        questionId: slot.questionId,
        isBoolean: false,
        booleanValue: null,
        submittedAt,
        acceptedAt,
        wav,
      });
    }
  }

  const sessionId = Bun.randomUUIDv7();
  const hasAudioEvidence = preparedAnswers.some(
    (answer) => answer.wav !== null,
  );

  try {
    await db.transaction(async (innerTx) => {
      await innerTx.insert(practiceSessions).values({
        id: sessionId,
        studentId,
        slug: createSessionSlug(),
        unitVersionId: target.unitVersionId,
        scenarioVersionId: target.scenarioVersionId,
        activityConfigurationVersionId: target.configVersionId,
        activityType: 'activity',
        aiConfigurationVersionId: target.aiConfigVersionId!,
        creationKey: fixture.creationKey,
        interactionStatus: 'created',
        endReason: null,
        startedAt: null,
        endedAt: null,
        lastActivityAt: null,
        stateRevision: 0,
        synthetic: true,
        createdAt,
        updatedAt: createdAt,
      });
      await innerTx.insert(activitySessions).values({
        sessionId,
        configurationVersionId: target.configVersionId,
        prerequisiteConversationSessionId: prerequisite.sessionId,
        selectionCompletedAt: createdAt,
      });
      const insertedSlots = await innerTx
        .insert(activitySessionQuestions)
        .values(
          slots.map((slot) => ({
            sessionId,
            configurationVersionId: target.configVersionId,
            questionId: slot.questionId,
            position: slot.position,
            createdAt,
          })),
        )
        .returning({
          id: activitySessionQuestions.id,
          position: activitySessionQuestions.position,
        });
      const slotIdByPosition = new Map(
        insertedSlots.map((row) => [row.position, row.id]),
      );

      for (const answer of preparedAnswers) {
        const sessionQuestionId = slotIdByPosition.get(answer.position);
        if (!sessionQuestionId) {
          throw new Error(
            `Missing selected slot ${answer.position} for ${fixture.creationKey}`,
          );
        }
        const [insertedAnswer] = await innerTx
          .insert(activityAnswers)
          .values({
            sessionQuestionId,
            submissionKey: `${fixture.creationKey}:slot-${answer.position}`,
            submissionNo: 1,
            status: 'accepted',
            answerType: answer.isBoolean ? 'boolean' : 'audio',
            booleanValue: answer.isBoolean ? answer.booleanValue : null,
            submittedAt: answer.submittedAt,
            acceptedAt: answer.acceptedAt,
            durationMs: answer.wav ? answer.wav.durationMs : null,
            audioSha256: answer.wav ? answer.wav.sha256 : null,
            updatedAt: answer.acceptedAt,
          })
          .returning({ id: activityAnswers.id });
        if (!insertedAnswer) {
          throw new Error(
            `Failed to persist answer for ${fixture.creationKey}:${answer.position}`,
          );
        }
        if (answer.wav) {
          const stored = await evidenceStore.appendStudentAudio(
            sessionId,
            answer.position,
            answer.wav.bytes,
            {
              startMs: 0,
              endMs: answer.wav.durationMs,
              sampleRateHz: answer.wav.sampleRateHz,
              channels: answer.wav.channels,
              ttlMs: EVIDENCE_TTL_MS,
            },
          );
          await upsertTemporaryEvidenceRef(innerTx, {
            sessionId,
            activityAnswerId: insertedAnswer.id,
            kind: 'student_audio',
            locator: `${stored.locator}#slot-${answer.position}-sub-1`,
            byteSize: answer.wav.bytes.byteLength,
            contentType: 'audio/wav',
            expiresAt: stored.expiresAt,
          });
        }
      }

      const finalStateRevision = finished ? 5 : 0;
      await innerTx
        .update(practiceSessions)
        .set({
          interactionStatus: terminalStatus,
          endReason,
          startedAt,
          endedAt,
          lastActivityAt: endedAt ?? startedAt,
          stateRevision: finalStateRevision,
          updatedAt: endedAt ?? startedAt,
        })
        .where(eq(practiceSessions.id, sessionId));
    });
  } catch (error) {
    if (hasAudioEvidence) {
      await evidenceStore.deleteSession(sessionId).catch(() => undefined);
    }
    throw error;
  }

  if (hasAudioEvidence) {
    const purged = await purgeSessionEvidence(db, evidenceStore, sessionId);
    if (!purged) {
      throw new Error(
        `Synthetic temporary evidence cleanup failed for ${fixture.creationKey}`,
      );
    }
    return { sessionId, cleanedEvidence: true };
  }
  return { sessionId, cleanedEvidence: false };
}

async function seedVocab(
  tx: DbExecutor,
  fixture: PracticeFixture,
  studentId: string,
  target: TargetRow,
): Promise<{ sessionId: string }> {
  const vocabConfig = target.vocabConfig;
  if (!vocabConfig) {
    throw new Error(
      `Language Boost configuration missing for ${target.scenarioSlug}`,
    );
  }
  const createdAt = fixture.createdAt;
  const startedAt = new Date(createdAt.getTime() + FIXTURE_START_DELAY_MS);
  const active = fixture.outcome === 'in_progress';
  const terminalStatus = expectedInteractionStatus(fixture);
  const endReason = endReasonFor(fixture);
  const endedAt = active
    ? null
    : new Date(startedAt.getTime() + FIXTURE_TERMINAL_DURATION_MS);

  const pool = await loadSelectableVocabPool(tx as Db, target.configVersionId);
  const selection = await selectVocabReferences(tx, {
    studentId,
    scenarioId: target.scenarioId,
    pool,
    targetCount: vocabConfig.itemCount,
    random: deterministicRandom(fixture.creationKey),
    selectedAt: createdAt,
  });
  if (!selection.ok) {
    throw new Error(
      `Language Boost selection failed for ${fixture.creationKey}: ${selection.failure.detail ?? selection.failure.code}`,
    );
  }
  const picked = selection.picked;
  if (picked.length !== vocabConfig.itemCount) {
    throw new Error(
      `Language Boost returned ${picked.length} references for ${fixture.creationKey}`,
    );
  }

  const cursorRef = { ms: startedAt.getTime() + 5_000 };
  const plannedItems = picked.map((reference, index) =>
    planVocabItem({
      fixture,
      reference: { id: reference.id, referenceText: reference.referenceText },
      position: index + 1,
      config: vocabConfig,
      startedAt,
      endedAt,
      outcome: fixture.outcome,
      cursorRef,
    }),
  );
  const allAttempts = plannedItems.flatMap((item) => item.attempts);
  const latestEventMs = Math.max(
    startedAt.getTime(),
    ...plannedItems.map((item) => item.updatedAt.getTime()),
  );
  const lastActivityAt = endedAt ?? new Date(latestEventMs);

  const sessionId = Bun.randomUUIDv7();
  await tx.insert(practiceSessions).values({
    id: sessionId,
    studentId,
    slug: createSessionSlug(),
    unitVersionId: target.unitVersionId,
    scenarioVersionId: target.scenarioVersionId,
    activityConfigurationVersionId: target.configVersionId,
    activityType: 'vocab_focus',
    aiConfigurationVersionId: target.aiConfigVersionId!,
    creationKey: fixture.creationKey,
    interactionStatus: terminalStatus,
    endReason,
    startedAt,
    endedAt,
    lastActivityAt,
    stateRevision: allAttempts.length,
    synthetic: true,
    createdAt,
    updatedAt: endedAt ?? lastActivityAt,
  });
  await tx.insert(vocabSessions).values({
    sessionId,
    configurationVersionId: target.configVersionId,
    targetItemCount: vocabConfig.itemCount,
  });
  await tx.insert(vocabSessionItems).values(
    plannedItems.map((item) => ({
      id: item.id,
      sessionId,
      configurationVersionId: target.configVersionId,
      referenceId: item.referenceId,
      position: item.position,
      status: item.status,
      audioPlayedCount: item.audioPlayedCount,
      selectedAttemptId: null,
      resolvedAt: item.resolvedAt,
      createdAt,
      updatedAt: item.updatedAt,
    })),
  );
  const attemptValues = plannedItems.flatMap((item) =>
    item.attempts.map((attempt) => ({
      id: attempt.id,
      itemId: item.id,
      submissionKey: attempt.submissionKey,
      submissionNo: attempt.submissionNo,
      academicAttemptNo: attempt.academicAttemptNo,
      status: attempt.status,
      itemScore: attempt.itemScore,
      meetsThreshold: attempt.meetsThreshold,
      feedback: attempt.feedback,
      submittedAt: attempt.submittedAt,
      assessedAt: attempt.assessedAt,
      durationMs: attempt.durationMs,
      audioSha256: attempt.audioSha256,
      failureCode: attempt.failureCode,
      updatedAt: attempt.updatedAt,
    })),
  );
  if (attemptValues.length > 0) {
    await tx.insert(vocabItemAttempts).values(attemptValues);
  }
  for (const item of plannedItems) {
    if (item.selectedAttemptId)
      await tx
        .update(vocabSessionItems)
        .set({ selectedAttemptId: item.selectedAttemptId })
        .where(eq(vocabSessionItems.id, item.id));
  }
  return { sessionId };
}

async function seedOne(
  db: Db,
  fixture: PracticeFixture,
  studentId: string,
  target: TargetRow,
  evidenceStore: TemporaryEvidenceStore,
  conversationOffers: Map<string, ConversationOffer[]>,
): Promise<{ conversation?: ConversationOffer; cleanedEvidence: boolean }> {
  if (fixture.activityType === 'conversation') {
    const result = await db.transaction(async (tx) =>
      seedConversation(tx, fixture, studentId, target),
    );
    return {
      conversation: result.conversation,
      cleanedEvidence: false,
    };
  }
  if (fixture.activityType === 'activity') {
    const result = await db.transaction(async (tx) =>
      seedActivity(
        tx as unknown as Db,
        tx,
        evidenceStore,
        fixture,
        studentId,
        target,
        conversationOffers,
      ),
    );
    return { cleanedEvidence: result.cleanedEvidence };
  }
  await db.transaction(async (tx) => seedVocab(tx, fixture, studentId, target));
  return { cleanedEvidence: false };
}

export async function seedPracticeFixtures(
  db: Db,
  options: { anchorAt?: Date; evidenceStore?: TemporaryEvidenceStore } = {},
): Promise<PracticeSeedReport> {
  const anchorAt = await resolveSeedDatasetAnchor(db, options);
  const fixtures = buildPracticeFixtures(anchorAt);
  assertPracticeFixtureCompatibility(fixtures);
  const students = await loadStudentIds(db);
  const targets = new Map<SeedActivityType, TargetRow[]>();
  for (const activityType of PRACTICE_ACTIVITIES) {
    targets.set(activityType, await loadTargets(db, activityType));
  }
  const evidenceStore = options.evidenceStore ?? getSharedEvidenceStore();

  const existingRows = await loadExistingPracticeRows(db);
  const existingByKey = new Map<string, ExistingPracticeRow>();
  const conversationOffers = new Map<string, ConversationOffer[]>();
  const fixtureByKey = new Map(
    fixtures.map((fixture) => [fixture.creationKey, fixture]),
  );

  for (const row of existingRows) {
    const fixture = fixtureByKey.get(row.creationKey);
    if (!fixture) {
      throw new Error(
        `Existing practice fixture conflict: unexpected creation key ${row.creationKey}`,
      );
    }
    const target = targets.get(fixture.activityType)![fixture.scenarioIndex]!;
    const expectedStudentId = students[fixture.studentIndex]!;
    const mismatches: string[] = [];
    if (row.activityType !== fixture.activityType) {
      mismatches.push(
        `activityType ${row.activityType} != ${fixture.activityType}`,
      );
    }
    if (row.studentId !== expectedStudentId) {
      mismatches.push('student ownership');
    }
    if (row.createdAt.getTime() !== fixture.createdAt.getTime()) {
      mismatches.push(
        `createdAt ${row.createdAt.toISOString()} != ${fixture.createdAt.toISOString()}`,
      );
    }
    if (row.scenarioVersionId !== target.scenarioVersionId) {
      mismatches.push('scenarioVersionId');
    }
    if (row.activityConfigurationVersionId !== target.configVersionId) {
      mismatches.push('activityConfigurationVersionId');
    }
    if (row.aiConfigurationVersionId !== target.aiConfigVersionId) {
      mismatches.push('aiConfigurationVersionId');
    }
    if (row.synthetic !== true) {
      mismatches.push('synthetic flag');
    }
    if (row.interactionStatus !== expectedInteractionStatus(fixture)) {
      mismatches.push(
        `interactionStatus ${row.interactionStatus} != ${expectedInteractionStatus(fixture)}`,
      );
    }
    if (mismatches.length > 0) {
      throw new Error(
        `Existing practice fixture conflict for ${row.creationKey}: ${mismatches.join(', ')}. The seeder never rewrites incompatible fixture sessions.`,
      );
    }
    existingByKey.set(row.creationKey, row);
    if (
      fixture.activityType === 'conversation' &&
      row.interactionStatus === 'finished' &&
      row.endReason !== null &&
      QUALIFYING_CONVERSATION_END_REASONS.includes(
        row.endReason as (typeof QUALIFYING_CONVERSATION_END_REASONS)[number],
      ) &&
      row.endedAt
    ) {
      const key = `${row.studentId}:${row.scenarioVersionId}`;
      conversationOffers.set(key, [
        ...(conversationOffers.get(key) ?? []),
        { sessionId: row.id, endedAt: row.endedAt },
      ]);
    }
  }

  let created = 0;
  let existing = 0;
  let evidenceCleaned = 0;
  for (const activityType of PRACTICE_ACTIVITIES) {
    const group = fixtures.filter(
      (fixture) => fixture.activityType === activityType,
    );
    const activityTargets = targets.get(activityType)!;
    for (const fixture of group) {
      if (existingByKey.has(fixture.creationKey)) {
        existing += 1;
        continue;
      }
      const target = activityTargets[fixture.scenarioIndex]!;
      const studentId = students[fixture.studentIndex]!;
      const result = await seedOne(
        db,
        fixture,
        studentId,
        target,
        evidenceStore,
        conversationOffers,
      );
      if (result.cleanedEvidence) evidenceCleaned += 1;
      if (result.conversation) {
        const key = `${studentId}:${target.scenarioVersionId}`;
        conversationOffers.set(key, [
          ...(conversationOffers.get(key) ?? []),
          result.conversation,
        ]);
      }
      created += 1;
    }
  }
  return { created, existing, evidenceCleaned };
}
