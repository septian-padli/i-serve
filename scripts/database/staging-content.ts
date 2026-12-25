import { and, eq, inArray, sql } from 'drizzle-orm';
import {
  QUESTION_CATEGORY_QUORUM,
  type Material,
} from '../../src/contracts/dto';
import { resolveSyntheticProvenance } from '../../src/features/conversation/synthetic-provenance';
import { assertConversationCreationAllowed } from '../../src/features/conversation/policy-gate';
import {
  CATEGORY_ORDER,
  hasReviewedQuestionAudio,
  loadQuestionPool,
} from '../../src/features/learning-content/question-eligibility';
import {
  evaluateActivityConfigReadiness,
  evaluateScenarioReadiness,
  evaluateUnitReadiness,
  validateAiConfigurationBinding,
} from '../../src/features/learning-content/readiness';
import {
  extractReferencedAssetIds,
  findUnreadyLinkedAssetIds,
} from '../../src/features/learning-content/rich-text';
import {
  getPublishedScenario,
  getPublishedUnit,
  listPublishedUnits,
} from '../../src/features/learning-content/student-catalog';
import type { ActivityType } from '../../src/features/learning-content/synthetic-ai-config';
import { verifiedFactDependencyIssues } from '../../src/features/learning-content/verified-fact-dependencies';
import {
  hasReviewedVocabAudio,
  isSelectableVocabCandidate,
  loadVocabPool,
} from '../../src/features/learning-content/vocab-eligibility';
import type { DatabaseClient } from '../../src/infrastructure/database/client';
import {
  activityConfigurationVersions,
  activityConfigurations,
  activityQuestions,
  aiConfigurationVersions,
  conversationConfigurations,
  learningAssets,
  learningUnitVersions,
  learningUnits,
  rubricVersions,
  scenarios,
  scenarioVersions,
  spokenActivityConfigurations,
  vocabConfigurations,
  vocabReferences,
} from '../../src/infrastructure/database/schema';
import { seedUnit, type SeedReport } from './seed';
import { SEED_UNITS, type SeedScenario, type SeedUnit } from './seed-content';

export const STAGING_QA_UNIT_SLUGS = [
  'menu-talk-and-order-taking',
  'handling-complaint',
] as const;

/** Open academic/product approvals that keep a seeded activity from full readiness. */
export const STAGING_QA_OPEN_POLICY_DECISIONS = [
  {
    id: 'O-01',
    status: 'OPEN',
    owner: 'Researcher',
    summary:
      'Initial Unit 2/Unit 5 packages are selected; M04 question-bank approval, Unit 2 Indonesian vocabulary glosses and Unit 5 standalone Virtual Guest instructions/facts remain pending.',
  },
  {
    id: 'O-02',
    status: 'OPEN',
    owner: 'Researcher',
    summary:
      'M04 simulated guest-situation question banks and reference answer points remain pending approval.',
  },
  {
    id: 'O-03',
    status: 'BLOCKED',
    owner: 'Researcher + team',
    summary:
      'Rubric weights/cut scores, Vocab numeric formulas and human-rated calibration samples remain unvalidated.',
  },
  {
    id: 'O-05',
    status: 'OPEN',
    owner: 'Researcher',
    summary:
      'Activity replay, answer re-recording, answer limits and incomplete-attempt policy remain pending.',
  },
  {
    id: 'O-07',
    status: 'OPEN',
    owner: 'Researcher + team',
    summary:
      'Transcript persistence, consent, retention/deletion and provider data-handling policy remain pending.',
  },
] as const;

export const STAGING_QA_OPEN_POLICY_IDS = STAGING_QA_OPEN_POLICY_DECISIONS.map(
  (decision) => decision.id,
);

type DbClient = DatabaseClient['db'];
type DbReader = Pick<DbClient, 'select'>;
type DbExecutor = Pick<DbClient, 'select' | 'execute'>;

type ReadinessIssue = { code: string; path: string; message: string };

/**
 * History/analytics/consent/banner tables that content initialization must
 * never write. Existing QA rows are preserved and reported, never recreated.
 */
export interface StagingQaHistorySnapshot {
  practiceSessions: number;
  assessmentResults: number;
  assessmentDimensionResults: number;
  speechAssessments: number;
  aiUsageRecords: number;
  researchConsents: number;
  banners: number;
  studentStatistics: number;
  studentUnitStatistics: number;
  studentActivityStatistics: number;
  unitStatistics: number;
  scenarioStatistics: number;
  activityStatistics: number;
}

export const STAGING_QA_HISTORY_FIELDS = [
  'practiceSessions',
  'assessmentResults',
  'assessmentDimensionResults',
  'speechAssessments',
  'aiUsageRecords',
  'researchConsents',
  'banners',
  'studentStatistics',
  'studentUnitStatistics',
  'studentActivityStatistics',
  'unitStatistics',
  'scenarioStatistics',
  'activityStatistics',
] as const satisfies ReadonlyArray<keyof StagingQaHistorySnapshot>;

type HistoryRow = {
  practice_sessions: number;
  assessment_results: number;
  assessment_dimension_results: number;
  speech_assessments: number;
  ai_usage_records: number;
  research_consents: number;
  banners: number;
  student_statistics: number;
  student_unit_statistics: number;
  student_activity_statistics: number;
  unit_statistics: number;
  scenario_statistics: number;
  activity_statistics: number;
};

async function readHistorySnapshot(
  db: DbExecutor,
): Promise<StagingQaHistorySnapshot> {
  const rows = await db.execute<HistoryRow>(sql`
    SELECT
      (SELECT count(*)::int FROM app.practice_sessions) AS practice_sessions,
      (SELECT count(*)::int FROM app.assessment_results) AS assessment_results,
      (SELECT count(*)::int FROM app.assessment_dimension_results) AS assessment_dimension_results,
      (SELECT count(*)::int FROM app.speech_assessments) AS speech_assessments,
      (SELECT count(*)::int FROM app.ai_usage_records) AS ai_usage_records,
      (SELECT count(*)::int FROM app.research_consents) AS research_consents,
      (SELECT count(*)::int FROM app.banners) AS banners,
      (SELECT count(*)::int FROM app.student_statistics) AS student_statistics,
      (SELECT count(*)::int FROM app.student_unit_statistics) AS student_unit_statistics,
      (SELECT count(*)::int FROM app.student_activity_statistics) AS student_activity_statistics,
      (SELECT count(*)::int FROM app.unit_statistics) AS unit_statistics,
      (SELECT count(*)::int FROM app.scenario_statistics) AS scenario_statistics,
      (SELECT count(*)::int FROM app.activity_statistics) AS activity_statistics
  `);
  const row = rows[0];
  return {
    practiceSessions: Number(row?.practice_sessions ?? 0),
    assessmentResults: Number(row?.assessment_results ?? 0),
    assessmentDimensionResults: Number(row?.assessment_dimension_results ?? 0),
    speechAssessments: Number(row?.speech_assessments ?? 0),
    aiUsageRecords: Number(row?.ai_usage_records ?? 0),
    researchConsents: Number(row?.research_consents ?? 0),
    banners: Number(row?.banners ?? 0),
    studentStatistics: Number(row?.student_statistics ?? 0),
    studentUnitStatistics: Number(row?.student_unit_statistics ?? 0),
    studentActivityStatistics: Number(row?.student_activity_statistics ?? 0),
    unitStatistics: Number(row?.unit_statistics ?? 0),
    scenarioStatistics: Number(row?.scenario_statistics ?? 0),
    activityStatistics: Number(row?.activity_statistics ?? 0),
  };
}

/** Read-only count snapshot for history, analytics, consent and banner rows. */
export async function snapshotStagingQaHistory(
  db: DbExecutor,
): Promise<StagingQaHistorySnapshot> {
  return readHistorySnapshot(db);
}

export class StagingQaFabricatedHistoryError extends Error {
  readonly code = 'STAGING_QA_FABRICATED_HISTORY';
  readonly counts: Partial<StagingQaHistorySnapshot>;

  constructor(present: ReadonlyArray<readonly [string, number]>) {
    super(
      `Staging QA history baseline is not empty: ${present
        .map(([key, value]) => `${key}=${value}`)
        .join(
          ', ',
        )}. Content initialization never creates practice, assessment, analytics, consent or banner rows.`,
    );
    this.name = 'StagingQaFabricatedHistoryError';
    this.counts = Object.fromEntries(present);
  }
}

/**
 * Asserts a pristine history/analytics/consent/banner baseline. Callers that
 * rerun initialization on a DB with existing QA sessions should use the
 * initialization/preview snapshot instead (existing rows are reported, not
 * treated as initialization output).
 */
export async function assertNoStagingFabricatedHistory(
  db: DbExecutor,
): Promise<StagingQaHistorySnapshot> {
  const snapshot = await readHistorySnapshot(db);
  const present = STAGING_QA_HISTORY_FIELDS.filter(
    (field) => snapshot[field] > 0,
  ).map((field) => [field, snapshot[field]] as const);
  if (present.length > 0) {
    throw new StagingQaFabricatedHistoryError(present);
  }
  return snapshot;
}

function assertHistoryNotCreated(
  before: StagingQaHistorySnapshot,
  after: StagingQaHistorySnapshot,
): void {
  const created = STAGING_QA_HISTORY_FIELDS.filter(
    (field) => after[field] > before[field],
  ).map((field) => [field, after[field] - before[field]] as const);
  if (created.length > 0) {
    throw new StagingQaFabricatedHistoryError(created);
  }
}

export const STAGING_QA_CONFLICT_RECOVERY =
  'Inspect the reported Unit content and repair it through authorized content management or an isolated database reset. This initializer never overwrites partial existing content. If a previous run was interrupted, its transaction rolled back; a plain rerun is safe.';

export interface StagingQaContentConflict {
  unitSlug: string;
  scenarioSlug?: string;
  activityType?: ActivityType;
  code: string;
  path: string;
  message: string;
  recovery: string;
}

export class StagingQaContentConflictError extends Error {
  readonly code = 'STAGING_QA_CONTENT_CONFLICT';
  readonly conflicts: StagingQaContentConflict[];
  readonly recovery: string;

  constructor(conflicts: StagingQaContentConflict[]) {
    super(
      `Staging QA content initialization blocked by ${conflicts.length} conflict(s): ${conflicts
        .map(
          (conflict) =>
            `[${conflict.code}] ${conflict.path}: ${conflict.message}`,
        )
        .join(' | ')}. Recovery: ${STAGING_QA_CONFLICT_RECOVERY}`,
    );
    this.name = 'StagingQaContentConflictError';
    this.conflicts = conflicts;
    this.recovery = STAGING_QA_CONFLICT_RECOVERY;
  }
}

export interface StagingQaContentInitOptions {
  createdAt?: Date;
  unitSlugs?: readonly string[];
}

export interface StagingQaUnitInitializationStatus {
  unitSlug: string;
  action: 'create' | 'preserve' | 'conflict';
  conflicts: StagingQaContentConflict[];
}

export interface StagingQaInitializationReport extends SeedReport {
  mode: 'preview' | 'execute';
  ok: boolean;
  units: StagingQaUnitInitializationStatus[];
  conflicts: StagingQaContentConflict[];
  recovery: string[];
  historyBefore: StagingQaHistorySnapshot;
  historyAfter: StagingQaHistorySnapshot;
  readiness: StagingQaContentReadiness;
}

export interface StagingQaAvailableContent {
  conversationConfigPublished: boolean;
  published: boolean;
  enabled: boolean;
  publicationState: 'published' | 'published_with_draft' | 'draft' | 'missing';
  publishedVersionId: string | null;
  publishedVersionSealed: boolean;
  draftVersionId: string | null;
  draftVersionPresent: boolean;
  targetVersionId: string | null;
  targetVersionSealed: boolean;
  questionCount: number | null;
  eligibleQuestionCount: number | null;
  sourceKeys: string[];
  questionTypeCounts: Record<string, number>;
  vocabReferenceCount: number | null;
  eligibleVocabReferenceCount: number | null;
  reviewedAudioCount: number | null;
  unreviewedAudioCount: number | null;
  conversation: StagingQaConversationContent | null;
  spokenConfiguration: StagingQaSpokenConfiguration | null;
  vocabConfiguration: StagingQaVocabConfiguration | null;
  unitObjectivesCount: number;
  scenarioObjectivesCount: number;
  unitMaterialsPresent: boolean;
  scenarioMaterialsPresent: boolean;
}

export interface StagingQaConversationContent {
  initiator: string;
  studentRolePresent: boolean;
  guestNamePresent: boolean;
  referenceDialogueCount: number;
  simulationFactCount: number;
  simulationEventCount: number;
  objectiveRuleCount: number;
  adaptivePromptCount: number;
  rulesCount: number;
  expectedOutcomePresent: boolean;
  meaningPresent: boolean;
  inactivityLimitMs: number | null;
  maxDurationMs: number | null;
}

export interface StagingQaSpokenConfiguration {
  questionBankMode: string;
  replayLimit: number | null;
  showQuestionText: boolean | null;
  maxAnswerDurationMs: number | null;
  maxAnswerSubmissions: number | null;
}

export interface StagingQaVocabConfiguration {
  itemCount: number | null;
  minimumScore: number | null;
  maxAcademicAttempts: number | null;
  selectionPolicyPresent: boolean;
  progressionPolicyPresent: boolean;
  referenceAudioEnabled: boolean | null;
  referenceAudioReplayLimit: number | null;
}

export interface StagingQaActivityEvidence {
  unitVersionId: string | null;
  scenarioVersionId: string | null;
  configId: string | null;
  publishedVersionId: string | null;
  draftVersionId: string | null;
  targetVersionId: string | null;
  unitSealed: boolean;
  scenarioSealed: boolean;
  publishedVersionSealed: boolean;
  targetVersionSealed: boolean;
  syntheticMarker: boolean;
  syntheticProvenance:
    'authorized' | 'unknown' | 'contradictory' | 'not_applicable';
  syntheticContent: boolean;
  policyGateAllowsSyntheticSession: boolean | null;
  rubricApproved: boolean;
  questionBankMode: string | null;
  catalogDiscoverable: boolean;
  readinessIssues: ReadinessIssue[];
  unreadyLinkedAssetIds: string[];
  expectedQuestionCount: number | null;
  expectedVocabReferenceCount: number | null;
  actualQuestionCount: number | null;
  actualVocabReferenceCount: number | null;
  expectedQuestionTypeCounts: Record<string, number> | null;
}

export interface StagingQaQaReadiness {
  runnable: boolean;
  state: 'runnable' | 'draft' | 'withheld' | 'missing';
  reasons: string[];
}

export interface StagingQaParticipantReadiness {
  runnable: false;
  state: 'withheld';
  reasons: string[];
}

export interface StagingQaActivityReadinessRow {
  unitSlug: string;
  unitTitle: string | null;
  scenarioSlug: string;
  scenarioTitle: string | null;
  activityType: ActivityType;
  availableContent: StagingQaAvailableContent;
  missingPrerequisites: string[];
  qaReadiness: StagingQaQaReadiness;
  participantReadiness: StagingQaParticipantReadiness;
  evidence: StagingQaActivityEvidence;
  errors: string[];
}

export interface StagingQaScenarioReadiness {
  scenarioSlug: string;
  scenarioTitle: string | null;
  present: boolean;
  published: boolean;
  discoverableInCatalog: boolean;
  retrievableFromCatalog: boolean;
  scenarioVersionId: string | null;
  scenarioVersionSealed: boolean;
  objectivesCount: number;
  materialsPresent: boolean;
  existingReadinessIssues: ReadinessIssue[];
  errors: string[];
}

export interface StagingQaUnitReadiness {
  unitSlug: string;
  unitTitle: string | null;
  present: boolean;
  published: boolean;
  discoverableInCatalog: boolean;
  retrievableFromCatalog: boolean;
  unitVersionId: string | null;
  unitVersionSealed: boolean;
  syntheticMarker: boolean;
  objectivesCount: number;
  materialsPresent: boolean;
  existingReadinessIssues: ReadinessIssue[];
  scenarios: StagingQaScenarioReadiness[];
  errors: string[];
}

export interface StagingQaUnitInventory {
  scenarios: number;
  questions: number;
  vocabReferences: number;
  publishedConversations: number;
  draftCatchThePointBanks: number;
  draftVocabFocusPools: number;
}

export interface StagingQaExpectedInventory {
  units: number;
  scenarios: number;
  activities: number;
  questionsPerScenario: number | null;
  questionsPerUnit: number | null;
  totalQuestions: number;
  totalVocabReferences: number;
  byUnit: Record<
    string,
    { scenarios: number; questions: number; vocabReferences: number }
  >;
  byScenario: Record<string, { questions: number; vocabReferences: number }>;
}

export interface StagingQaInventory {
  units: number;
  scenarios: number;
  activities: number;
  publishedConversations: number;
  draftCatchThePointBanks: number;
  draftVocabFocusPools: number;
  totalQuestions: number;
  totalVocabReferences: number;
  byUnit: Record<string, StagingQaUnitInventory>;
  byScenario: Record<string, { questions: number; vocabReferences: number }>;
  expected: StagingQaExpectedInventory;
}

export interface StagingQaAudioInventory {
  totalAssets: number;
  readyAssets: number;
  reviewedAssets: number;
  pendingAssets: number;
  failedAssets: number;
  byKind: Record<string, number>;
  reviewedQuestionAudioCount: number;
  reviewedVocabAudioCount: number;
}

export interface StagingQaCatalogReadiness {
  listOk: boolean;
  publishedSlugs: string[];
  expectedUnitSlugs: string[];
  discoverableUnitSlugs: string[];
  retrievableUnitSlugs: string[];
  retrievableScenarioKeys: string[];
  errors: string[];
}

export interface StagingQaContentReadiness {
  ready: boolean;
  qaRunnable: boolean;
  participantReady: false;
  units: StagingQaUnitReadiness[];
  matrix: StagingQaActivityReadinessRow[];
  catalog: StagingQaCatalogReadiness;
  inventory: StagingQaInventory;
  audio: StagingQaAudioInventory;
  history: StagingQaHistorySnapshot;
  openPolicyDecisions: typeof STAGING_QA_OPEN_POLICY_DECISIONS;
  errors: string[];
}

export interface StagingQaReadinessOptions {
  unitSlugs?: readonly string[];
}

function resolveStagingUnitSpecs(
  options: { unitSlugs?: readonly string[] } = {},
): readonly SeedUnit[] {
  const requestedSlugs = options.unitSlugs ?? STAGING_QA_UNIT_SLUGS;
  const requested = new Set<string>(requestedSlugs);
  const specs = SEED_UNITS.filter((unit) => requested.has(unit.slug));
  if (specs.length !== requested.size) {
    const known = new Set(SEED_UNITS.map((unit) => unit.slug));
    const unknown = [...requested].filter((slug) => !known.has(slug));
    throw new Error(
      `Unknown staging QA unit slug(s): ${unknown.join(', ') || requestedSlugs.join(', ')}`,
    );
  }
  return specs;
}

function arrayLength(value: unknown): number {
  return Array.isArray(value) ? value.length : 0;
}

function readObject(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function materialPresent(value: unknown): boolean {
  const object = readObject(value);
  return Boolean(object && arrayLength(object.content) > 0);
}

function referencedMaterialAssetIds(material: unknown): string[] {
  const object = readObject(material);
  if (!object || !Array.isArray(object.content)) return [];
  return extractReferencedAssetIds(material as Material);
}

function normalizeConversationFacts(raw: unknown): unknown[] {
  if (Array.isArray(raw)) return raw;
  const object = readObject(raw);
  if (!object) return [];
  return Object.entries(object).map(([key, value]) => ({
    key,
    description: key,
    value,
  }));
}

function conversationConfigIssues(
  conversation: typeof conversationConfigurations.$inferSelect,
): ReadinessIssue[] {
  const issues: ReadinessIssue[] = [];
  if (!conversation.studentRole.trim()) {
    issues.push({
      code: 'MISSING_STUDENT_ROLE',
      path: 'configuration.studentRole',
      message: 'Student role is required',
    });
  }
  const guest = readObject(conversation.guestProfile);
  if (!guest || typeof guest.name !== 'string' || !guest.name.trim()) {
    issues.push({
      code: 'MISSING_GUEST_NAME',
      path: 'configuration.guestProfile.name',
      message: 'Guest profile name is required',
    });
  }
  const facts = normalizeConversationFacts(conversation.simulationFacts);
  const objectives = Array.isArray(conversation.objectiveRules)
    ? conversation.objectiveRules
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
      simulationFacts: conversation.simulationFacts,
      simulationEvents: conversation.simulationEvents,
      objectiveRules: conversation.objectiveRules,
    }),
  );
  return issues;
}

interface RubricState {
  aiExists: boolean;
  aiSealed: boolean;
  rubricVersionId: string | null;
  rubricSealed: boolean;
  rubricApproved: boolean;
  rubricApprovedAt: Date | null;
}

async function loadRubricState(
  db: DbReader,
  aiConfigurationVersionId: string | null,
): Promise<RubricState> {
  if (!aiConfigurationVersionId) {
    return {
      aiExists: false,
      aiSealed: false,
      rubricVersionId: null,
      rubricSealed: false,
      rubricApproved: false,
      rubricApprovedAt: null,
    };
  }
  const [ai] = await db
    .select({
      sealedAt: aiConfigurationVersions.sealedAt,
      rubricVersionId: aiConfigurationVersions.rubricVersionId,
    })
    .from(aiConfigurationVersions)
    .where(eq(aiConfigurationVersions.id, aiConfigurationVersionId))
    .limit(1);
  if (!ai) {
    return {
      aiExists: false,
      aiSealed: false,
      rubricVersionId: null,
      rubricSealed: false,
      rubricApproved: false,
      rubricApprovedAt: null,
    };
  }
  const [rubric] = ai.rubricVersionId
    ? await db
        .select({
          id: rubricVersions.id,
          sealedAt: rubricVersions.sealedAt,
          approvedAt: rubricVersions.approvedAt,
        })
        .from(rubricVersions)
        .where(eq(rubricVersions.id, ai.rubricVersionId))
        .limit(1)
    : [];
  return {
    aiExists: true,
    aiSealed: Boolean(ai.sealedAt),
    rubricVersionId: rubric?.id ?? ai.rubricVersionId,
    rubricSealed: Boolean(rubric?.sealedAt),
    rubricApproved: Boolean(rubric?.approvedAt),
    rubricApprovedAt: rubric?.approvedAt ?? null,
  };
}

async function materialAssetIssues(
  db: DbReader,
  material: unknown,
  ownerLabel: string,
): Promise<string[]> {
  const ids = referencedMaterialAssetIds(material);
  if (ids.length === 0) return [];
  const rows = await db
    .select({ id: learningAssets.id, state: learningAssets.state })
    .from(learningAssets)
    .where(inArray(learningAssets.id, ids));
  const states = new Map(rows.map((row) => [row.id, row.state]));
  const issues: string[] = [];
  for (const id of ids) {
    const state = states.get(id);
    if (!state) {
      issues.push(`${ownerLabel} references missing material asset ${id}`);
    } else if (state !== 'ready') {
      issues.push(
        `${ownerLabel} references unready material asset ${id} (state ${state})`,
      );
    }
  }
  return issues;
}

async function linkedAssetIssues(
  db: DbReader,
  owner:
    | { kind: 'unit'; versionId: string }
    | { kind: 'scenario'; versionId: string },
  ownerLabel: string,
): Promise<string[]> {
  const ids = await findUnreadyLinkedAssetIds(db, owner);
  return ids.map((id) => `${ownerLabel} has unready linked asset ${id}`);
}

function participantReasonsFor(rubricApproved: boolean): string[] {
  const reasons = new Set<string>(STAGING_QA_OPEN_POLICY_IDS);
  if (!rubricApproved) reasons.add('rubric_not_approved');
  if (process.env.ISERVE_PRIVACY_APPROVED !== 'true') {
    reasons.add('privacy_not_approved');
  }
  reasons.add('research_consent_required');
  return [...reasons];
}

const EXPECTED_ACTIVITY_DRAFT_BLOCKERS = new Set([
  'UNREVIEWED_QUESTION_AUDIO',
  'INSUFFICIENT_CATEGORY_AUDIO',
]);

const EXPECTED_VOCAB_DRAFT_BLOCKERS = new Set([
  'VOCAB_ITEM_COUNT_REQUIRED',
  'VOCAB_MINIMUM_SCORE_REQUIRED',
  'VOCAB_MAX_ATTEMPTS_REQUIRED',
  'VOCAB_REFERENCE_AUDIO_REQUIRED',
  'INSUFFICIENT_VOCAB_AUDIO',
]);

const REQUIRED_ACTIVITY_REVIEWED_AUDIO = Object.values(
  QUESTION_CATEGORY_QUORUM,
).reduce((total, count) => total + count, 0);

function buildExpectedInventory(
  specs: readonly SeedUnit[],
): StagingQaExpectedInventory {
  const byUnit: StagingQaExpectedInventory['byUnit'] = {};
  const byScenario: StagingQaExpectedInventory['byScenario'] = {};
  const scenarioQuestionCounts: number[] = [];
  const unitQuestionCounts: number[] = [];
  let scenarios = 0;
  let activities = 0;
  let totalQuestions = 0;
  let totalVocabReferences = 0;
  for (const unit of specs) {
    let unitQuestions = 0;
    let unitVocab = 0;
    for (const scenario of unit.scenarios) {
      const questions = scenario.activity?.questions.length ?? 0;
      const vocab = scenario.vocabFocus?.references.length ?? 0;
      scenarios += 1;
      activities +=
        (scenario.conversation ? 1 : 0) +
        (scenario.activity ? 1 : 0) +
        (scenario.vocabFocus ? 1 : 0);
      unitQuestions += questions;
      unitVocab += vocab;
      scenarioQuestionCounts.push(questions);
      byScenario[scenario.slug] = {
        questions,
        vocabReferences: vocab,
      };
    }
    unitQuestionCounts.push(unitQuestions);
    totalQuestions += unitQuestions;
    totalVocabReferences += unitVocab;
    byUnit[unit.slug] = {
      scenarios: unit.scenarios.length,
      questions: unitQuestions,
      vocabReferences: unitVocab,
    };
  }
  const uniform = (values: number[]): number | null =>
    values.length > 0 && values.every((value) => value === values[0])
      ? values[0]!
      : null;
  return {
    units: specs.length,
    scenarios,
    activities,
    questionsPerScenario: uniform(scenarioQuestionCounts),
    questionsPerUnit: uniform(unitQuestionCounts),
    totalQuestions,
    totalVocabReferences,
    byUnit,
    byScenario,
  };
}

function emptyAvailableContent(
  unitObjectivesCount: number,
  scenarioObjectivesCount: number,
  unitMaterialsPresent: boolean,
  scenarioMaterialsPresent: boolean,
): StagingQaAvailableContent {
  return {
    conversationConfigPublished: false,
    published: false,
    enabled: false,
    publicationState: 'missing',
    publishedVersionId: null,
    publishedVersionSealed: false,
    draftVersionId: null,
    draftVersionPresent: false,
    targetVersionId: null,
    targetVersionSealed: false,
    questionCount: null,
    eligibleQuestionCount: null,
    sourceKeys: [],
    questionTypeCounts: {},
    vocabReferenceCount: null,
    eligibleVocabReferenceCount: null,
    reviewedAudioCount: null,
    unreviewedAudioCount: null,
    conversation: null,
    spokenConfiguration: null,
    vocabConfiguration: null,
    unitObjectivesCount,
    scenarioObjectivesCount,
    unitMaterialsPresent,
    scenarioMaterialsPresent,
  };
}

interface ActivityEvaluationContext {
  db: DbClient;
  unitSpec: SeedUnit;
  scenarioSpec: SeedScenario;
  unitTitle: string | null;
  scenarioTitle: string | null;
  unitVersionId: string | null;
  scenarioVersionId: string | null;
  scenarioId: string | null;
  unitSealed: boolean;
  scenarioSealed: boolean;
  syntheticMarker: boolean;
  catalogDiscoverable: boolean;
  unitObjectivesCount: number;
  scenarioObjectivesCount: number;
  unitMaterialsPresent: boolean;
  scenarioMaterialsPresent: boolean;
  scenarioLinkedUnreadyAssetIds: string[];
  existingIssues: ReadinessIssue[];
  existingQuestionBankMode: string | null;
}

async function evaluateActivityReadinessRow(
  ctx: ActivityEvaluationContext,
  activityType: ActivityType,
): Promise<StagingQaActivityReadinessRow> {
  const {
    db,
    unitSpec,
    scenarioSpec,
    unitTitle,
    scenarioTitle,
    unitVersionId,
    scenarioVersionId,
    scenarioId,
  } = ctx;
  const availableContent = emptyAvailableContent(
    ctx.unitObjectivesCount,
    ctx.scenarioObjectivesCount,
    ctx.unitMaterialsPresent,
    ctx.scenarioMaterialsPresent,
  );
  const missingPrerequisites = new Set<string>(STAGING_QA_OPEN_POLICY_IDS);
  const errors: string[] = [];
  const rowLabel = `${activityType} activity ${unitSpec.slug}/${scenarioSpec.slug}`;

  const [config] = scenarioId
    ? await db
        .select({
          id: activityConfigurations.id,
          enabled: activityConfigurations.enabled,
          publishedVersionId: activityConfigurations.publishedVersionId,
        })
        .from(activityConfigurations)
        .where(
          and(
            eq(activityConfigurations.scenarioId, scenarioId),
            eq(activityConfigurations.activityType, activityType),
          ),
        )
        .limit(1)
    : [];
  const versions = config
    ? await db
        .select({
          id: activityConfigurationVersions.id,
          sealedAt: activityConfigurationVersions.sealedAt,
          aiConfigurationVersionId:
            activityConfigurationVersions.aiConfigurationVersionId,
        })
        .from(activityConfigurationVersions)
        .where(eq(activityConfigurationVersions.configurationId, config.id))
    : [];
  const publishedVersion = config?.publishedVersionId
    ? versions.find((version) => version.id === config.publishedVersionId)
    : undefined;
  const draftVersion = versions.find((version) => version.sealedAt === null);
  const targetVersion = draftVersion ?? publishedVersion;
  const publishedVersionBroken = Boolean(
    config?.publishedVersionId && !publishedVersion,
  );
  const publicationState: StagingQaAvailableContent['publicationState'] = config
    ? publishedVersion && publishedVersion.sealedAt
      ? draftVersion
        ? 'published_with_draft'
        : 'published'
      : draftVersion
        ? 'draft'
        : 'missing'
    : 'missing';

  availableContent.published =
    Boolean(config?.enabled) &&
    Boolean(publishedVersion?.sealedAt) &&
    config?.publishedVersionId === publishedVersion?.id;
  availableContent.enabled = Boolean(config?.enabled);
  availableContent.publicationState = publicationState;
  availableContent.publishedVersionId = config?.publishedVersionId ?? null;
  availableContent.publishedVersionSealed = Boolean(publishedVersion?.sealedAt);
  availableContent.draftVersionId = draftVersion?.id ?? null;
  availableContent.draftVersionPresent = Boolean(draftVersion);
  availableContent.targetVersionId = targetVersion?.id ?? null;
  availableContent.targetVersionSealed = Boolean(targetVersion?.sealedAt);

  if (!ctx.catalogDiscoverable) {
    missingPrerequisites.add('catalog_not_discoverable');
  }
  if (publicationState === 'draft' || publicationState === 'missing') {
    missingPrerequisites.add('draft_state');
  }
  if (!ctx.syntheticMarker) {
    missingPrerequisites.add('missing_synthetic_label');
  }
  if (
    !ctx.unitMaterialsPresent ||
    !ctx.scenarioMaterialsPresent ||
    ctx.unitObjectivesCount === 0 ||
    ctx.scenarioObjectivesCount === 0
  ) {
    missingPrerequisites.add('missing_source_materials');
  }

  const evidence: StagingQaActivityEvidence = {
    unitVersionId,
    scenarioVersionId,
    configId: config?.id ?? null,
    publishedVersionId: config?.publishedVersionId ?? null,
    draftVersionId: draftVersion?.id ?? null,
    targetVersionId: targetVersion?.id ?? null,
    unitSealed: ctx.unitSealed,
    scenarioSealed: ctx.scenarioSealed,
    publishedVersionSealed: Boolean(publishedVersion?.sealedAt),
    targetVersionSealed: Boolean(targetVersion?.sealedAt),
    syntheticMarker: ctx.syntheticMarker,
    syntheticProvenance: 'not_applicable',
    syntheticContent: false,
    policyGateAllowsSyntheticSession: null,
    rubricApproved: false,
    questionBankMode: ctx.existingQuestionBankMode,
    catalogDiscoverable: ctx.catalogDiscoverable,
    readinessIssues: ctx.existingIssues,
    unreadyLinkedAssetIds: ctx.scenarioLinkedUnreadyAssetIds,
    expectedQuestionCount: null,
    expectedVocabReferenceCount: null,
    actualQuestionCount: null,
    actualVocabReferenceCount: null,
    expectedQuestionTypeCounts: null,
  };

  if (!config) {
    errors.push(`${rowLabel} configuration is missing`);
  } else if (!targetVersion) {
    errors.push(`${rowLabel} has no draft or published configuration version`);
  }
  if (publishedVersionBroken) {
    errors.push(
      `${rowLabel} published_version_id does not resolve to a configuration version`,
    );
  }

  let qaReasons: string[] = [];
  let qaState: StagingQaQaReadiness['state'] = 'missing';
  let rubricApproved = false;

  if (activityType === 'conversation') {
    if (!config) missingPrerequisites.add('configuration_missing');
    if (!ctx.unitSealed || !ctx.scenarioSealed) {
      missingPrerequisites.add('content_not_published');
    }
    const [conversationRow] = publishedVersion
      ? await db
          .select()
          .from(conversationConfigurations)
          .where(
            eq(
              conversationConfigurations.configurationVersionId,
              publishedVersion.id,
            ),
          )
          .limit(1)
      : [];
    const [displayConversation] =
      !conversationRow && targetVersion
        ? await db
            .select()
            .from(conversationConfigurations)
            .where(
              eq(
                conversationConfigurations.configurationVersionId,
                targetVersion.id,
              ),
            )
            .limit(1)
        : [conversationRow];
    if (displayConversation) {
      const guest = readObject(displayConversation.guestProfile);
      availableContent.conversation = {
        initiator: displayConversation.initiator,
        studentRolePresent: displayConversation.studentRole.trim().length > 0,
        guestNamePresent:
          Boolean(guest) &&
          typeof guest?.name === 'string' &&
          guest.name.trim().length > 0,
        referenceDialogueCount: arrayLength(
          displayConversation.referenceDialogues,
        ),
        simulationFactCount: normalizeConversationFacts(
          displayConversation.simulationFacts,
        ).length,
        simulationEventCount: arrayLength(displayConversation.simulationEvents),
        objectiveRuleCount: arrayLength(displayConversation.objectiveRules),
        adaptivePromptCount: arrayLength(displayConversation.adaptivePrompts),
        rulesCount: arrayLength(displayConversation.rules),
        expectedOutcomePresent: Boolean(displayConversation.expectedOutcome),
        meaningPresent: Boolean(displayConversation.meaning?.trim()),
        inactivityLimitMs: displayConversation.inactivityLimitMs,
        maxDurationMs: displayConversation.maxDurationMs,
      };
    }
    availableContent.conversationConfigPublished = Boolean(
      config?.enabled &&
      publishedVersion?.sealedAt &&
      conversationRow &&
      config.publishedVersionId === publishedVersion?.id,
    );
    availableContent.published =
      availableContent.published && Boolean(conversationRow);

    const convIssues = conversationRow
      ? conversationConfigIssues(conversationRow)
      : [
          {
            code: 'SUBTYPE_MISSING',
            path: 'configuration',
            message: 'Conversation subtype settings are missing',
          },
        ];
    const aiConfigurationVersionId =
      publishedVersion?.aiConfigurationVersionId ??
      targetVersion?.aiConfigurationVersionId ??
      null;
    const rubricState = await loadRubricState(db, aiConfigurationVersionId);
    rubricApproved = rubricState.rubricApproved;
    evidence.rubricApproved = rubricApproved;

    let aiBindingValid = false;
    if (publishedVersion) {
      if (!publishedVersion.aiConfigurationVersionId) {
        errors.push(
          `${rowLabel} is missing an explicit sealed AI configuration version`,
        );
      } else {
        const binding = await validateAiConfigurationBinding(
          db,
          'conversation',
          publishedVersion.aiConfigurationVersionId,
        );
        aiBindingValid = binding.ok;
        if (!binding.ok) {
          errors.push(
            `${rowLabel} AI configuration is invalid: ${binding.message}`,
          );
        }
      }
    }

    let syntheticContent = false;
    let provenanceStatus: StagingQaActivityEvidence['syntheticProvenance'] =
      'unknown';
    let policyGateAllowsSyntheticSession: boolean | null = null;
    if (
      unitVersionId &&
      scenarioVersionId &&
      publishedVersion?.sealedAt &&
      publishedVersion.aiConfigurationVersionId &&
      rubricState.rubricVersionId &&
      rubricState.rubricSealed
    ) {
      const provenance = await resolveSyntheticProvenance(db, {
        activityType: 'conversation',
        unitVersionId,
        scenarioVersionId,
        configurationVersionId: publishedVersion.id,
        aiConfigurationVersionId: publishedVersion.aiConfigurationVersionId,
        rubricVersionId: rubricState.rubricVersionId,
      });
      provenanceStatus = provenance.status;
      syntheticContent =
        provenance.status === 'authorized' && provenance.synthetic;
      const gate = assertConversationCreationAllowed({
        provenance,
        rubricApprovedAt: rubricState.rubricApprovedAt,
      });
      policyGateAllowsSyntheticSession = gate.ok && gate.synthetic;
      if (!gate.ok) {
        errors.push(
          `${rowLabel} fails synthetic policy gate: ${gate.failure.code} — ${gate.failure.detail}`,
        );
      } else if (!gate.synthetic) {
        errors.push(
          `${rowLabel} synthetic provenance is not authorized for synthetic QA sessions`,
        );
      }
    } else {
      errors.push(
        `${rowLabel} lacks the sealed unit/scenario/configuration/AI/rubric tuple required for synthetic provenance`,
      );
    }
    evidence.syntheticProvenance = provenanceStatus;
    evidence.syntheticContent = syntheticContent;
    evidence.policyGateAllowsSyntheticSession =
      policyGateAllowsSyntheticSession;

    if (!conversationRow) {
      errors.push(`${rowLabel} subtype configuration is missing`);
    }
    for (const issue of convIssues) {
      if (issue.code !== 'SUBTYPE_MISSING') {
        errors.push(`${rowLabel}: ${issue.code} — ${issue.message}`);
      }
    }
    if (!ctx.unitSealed || !ctx.scenarioSealed) {
      errors.push(
        `${rowLabel} parent Unit/Scenario is not published and sealed`,
      );
    }
    if (!config || !publishedVersion || !config.enabled) {
      errors.push(`${rowLabel} is not published and enabled`);
    }
    if (!ctx.catalogDiscoverable) {
      errors.push(`${rowLabel} is not discoverable in the Student catalog`);
    }

    qaReasons = [];
    if (!ctx.unitSealed) qaReasons.push('unit_not_published_or_sealed');
    if (!ctx.scenarioSealed) {
      qaReasons.push('scenario_not_published_or_sealed');
    }
    if (!config) qaReasons.push('configuration_missing');
    if (config && (!config.enabled || !publishedVersion)) {
      qaReasons.push('activity_not_published_or_enabled');
    }
    if (publishedVersion && !publishedVersion.sealedAt) {
      qaReasons.push('published_version_not_sealed');
    }
    if (publishedVersion && !conversationRow) {
      qaReasons.push('conversation_config_missing');
    }
    for (const issue of convIssues) {
      if (issue.code !== 'SUBTYPE_MISSING' || conversationRow) {
        qaReasons.push(issue.code);
      }
    }
    if (publishedVersion && !publishedVersion.aiConfigurationVersionId) {
      qaReasons.push('ai_configuration_missing');
    }
    if (
      publishedVersion &&
      publishedVersion.aiConfigurationVersionId &&
      !aiBindingValid
    ) {
      qaReasons.push('ai_configuration_invalid');
    }
    if (provenanceStatus !== 'authorized' || !syntheticContent) {
      qaReasons.push('synthetic_provenance_missing');
    }
    if (policyGateAllowsSyntheticSession === false) {
      qaReasons.push('synthetic_policy_gate_rejected');
    }
    if (!ctx.catalogDiscoverable) qaReasons.push('catalog_not_discoverable');
    if (!ctx.syntheticMarker) qaReasons.push('missing_synthetic_label');

    if (!syntheticContent) {
      missingPrerequisites.add('missing_synthetic_provenance');
    }
    if (conversationRow) {
      for (const issue of convIssues) {
        missingPrerequisites.add(issue.code.toLowerCase());
      }
    }
    if (publishedVersion && !conversationRow) {
      missingPrerequisites.add('missing_conversation_configuration');
    }

    qaState =
      !config || !publishedVersion
        ? 'missing'
        : !config.enabled || !publishedVersion.sealedAt
          ? 'draft'
          : qaReasons.length === 0
            ? 'runnable'
            : 'withheld';
  } else if (activityType === 'activity') {
    const [spoken] = targetVersion
      ? await db
          .select()
          .from(spokenActivityConfigurations)
          .where(
            eq(
              spokenActivityConfigurations.configurationVersionId,
              targetVersion.id,
            ),
          )
          .limit(1)
      : [];
    if (targetVersion && !spoken) {
      errors.push(`${rowLabel} subtype configuration is missing`);
    }
    if (spoken) {
      availableContent.spokenConfiguration = {
        questionBankMode: spoken.questionBankMode,
        replayLimit: spoken.replayLimit,
        showQuestionText: spoken.showQuestionText,
        maxAnswerDurationMs: spoken.maxAnswerDurationMs,
        maxAnswerSubmissions: spoken.maxAnswerSubmissions,
      };
      if (
        spoken.replayLimit === null ||
        spoken.showQuestionText === null ||
        spoken.maxAnswerDurationMs === null ||
        spoken.maxAnswerSubmissions === null
      ) {
        missingPrerequisites.add('policy_configuration_null');
      }
    }
    const expectedQuestions = scenarioSpec.activity?.questions ?? [];
    const expectedSourceKeys = expectedQuestions.map(
      (question) => question.sourceKey,
    );
    const expectedTypeCounts: Record<string, number> = {};
    for (const type of CATEGORY_ORDER) expectedTypeCounts[type] = 0;
    for (const question of expectedQuestions) {
      expectedTypeCounts[question.questionType] =
        (expectedTypeCounts[question.questionType] ?? 0) + 1;
    }
    const questions = targetVersion
      ? await loadQuestionPool(db, targetVersion.id)
      : [];
    const sortedQuestions = [...questions].sort(
      (left, right) => left.position - right.position,
    );
    const questionTypeCounts: Record<string, number> = {};
    for (const type of CATEGORY_ORDER) questionTypeCounts[type] = 0;
    for (const question of sortedQuestions) {
      if (question.questionType) {
        questionTypeCounts[question.questionType] =
          (questionTypeCounts[question.questionType] ?? 0) + 1;
      }
    }
    const sourceKeys = sortedQuestions.map(
      (question) => question.sourceKey ?? '',
    );
    const eligibleQuestions = sortedQuestions.filter(
      (question) => question.eligible,
    );
    const reviewedAudioCount = eligibleQuestions.filter((question) =>
      hasReviewedQuestionAudio(question),
    ).length;
    const unreviewedAudioCount = Math.max(
      0,
      eligibleQuestions.length - reviewedAudioCount,
    );
    const audioAssetErrors: string[] = [];
    for (const question of sortedQuestions) {
      if (!question.audioAssetId) continue;
      const label = question.sourceKey ?? question.questionKey;
      if (!question.assetState) {
        audioAssetErrors.push(
          `${rowLabel} question ${label} references a missing audio asset ${question.audioAssetId}`,
        );
      } else if (question.assetState !== 'ready') {
        audioAssetErrors.push(
          `${rowLabel} question ${label} audio asset is ${question.assetState}, not ready`,
        );
      } else if (!hasReviewedQuestionAudio(question)) {
        audioAssetErrors.push(
          `${rowLabel} question ${label} audio asset is not reviewed/source-matched`,
        );
      }
    }
    availableContent.questionCount = targetVersion
      ? sortedQuestions.length
      : null;
    availableContent.eligibleQuestionCount = targetVersion
      ? eligibleQuestions.length
      : null;
    availableContent.sourceKeys = sourceKeys;
    availableContent.questionTypeCounts = questionTypeCounts;
    availableContent.reviewedAudioCount = targetVersion
      ? reviewedAudioCount
      : null;
    availableContent.unreviewedAudioCount = targetVersion
      ? unreviewedAudioCount
      : null;

    evidence.expectedQuestionCount = expectedQuestions.length;
    evidence.actualQuestionCount = targetVersion
      ? sortedQuestions.length
      : null;
    evidence.expectedQuestionTypeCounts = expectedTypeCounts;

    if (targetVersion && sortedQuestions.length !== expectedQuestions.length) {
      errors.push(
        `${rowLabel} question count mismatch: expected ${expectedQuestions.length}, found ${sortedQuestions.length}`,
      );
    }
    if (
      targetVersion &&
      (sourceKeys.length !== expectedSourceKeys.length ||
        sourceKeys.some((key, index) => key !== expectedSourceKeys[index]))
    ) {
      errors.push(
        `${rowLabel} source-key inventory does not match the authoritative fixture`,
      );
    }
    const categoryMismatch = CATEGORY_ORDER.some(
      (type) =>
        (questionTypeCounts[type] ?? 0) !== (expectedTypeCounts[type] ?? 0),
    );
    if (targetVersion && categoryMismatch) {
      errors.push(
        `${rowLabel} category counts do not match the fixture inventory`,
      );
    }
    errors.push(...audioAssetErrors);
    for (const issue of ctx.existingIssues) {
      if (EXPECTED_ACTIVITY_DRAFT_BLOCKERS.has(issue.code)) continue;
      if (issue.code === 'SUBTYPE_MISSING' && !spoken) continue;
      errors.push(`${rowLabel}: ${issue.code} — ${issue.message}`);
    }
    if (reviewedAudioCount < REQUIRED_ACTIVITY_REVIEWED_AUDIO) {
      missingPrerequisites.add('missing_reviewed_audio');
    }
    if (audioAssetErrors.length > 0) {
      missingPrerequisites.add('unready_audio_asset');
    }
    if (targetVersion && spoken) {
      const rubricState = await loadRubricState(
        db,
        targetVersion.aiConfigurationVersionId,
      );
      rubricApproved = rubricState.rubricApproved;
      evidence.rubricApproved = rubricApproved;
    }
    qaReasons = [];
    if (!config) qaReasons.push('configuration_missing');
    else if (!targetVersion) qaReasons.push('version_missing');
    if (!ctx.unitSealed) qaReasons.push('unit_not_published_or_sealed');
    if (!ctx.scenarioSealed) {
      qaReasons.push('scenario_not_published_or_sealed');
    }
    if (!ctx.catalogDiscoverable) qaReasons.push('catalog_not_discoverable');
    if (!ctx.syntheticMarker) qaReasons.push('missing_synthetic_label');
    if (!config || !publishedVersion || !config.enabled) {
      qaReasons.push('draft_state');
    }
    for (const issue of ctx.existingIssues) qaReasons.push(issue.code);
    if (audioAssetErrors.length > 0) qaReasons.push('unready_audio_asset');
    if (errors.length > 0) qaReasons.push('content_errors');
    qaReasons = [...new Set(qaReasons)];
    qaState =
      !config || !targetVersion
        ? 'missing'
        : !publishedVersion || !config.enabled
          ? 'draft'
          : qaReasons.length === 0
            ? 'runnable'
            : 'withheld';
  } else {
    const [vocabRow] = targetVersion
      ? await db
          .select()
          .from(vocabConfigurations)
          .where(
            eq(vocabConfigurations.configurationVersionId, targetVersion.id),
          )
          .limit(1)
      : [];
    if (targetVersion && !vocabRow) {
      errors.push(`${rowLabel} subtype configuration is missing`);
    }
    if (vocabRow) {
      availableContent.vocabConfiguration = {
        itemCount: vocabRow.itemCount,
        minimumScore:
          vocabRow.minimumScore === null ? null : Number(vocabRow.minimumScore),
        maxAcademicAttempts: vocabRow.maxAcademicAttempts,
        selectionPolicyPresent: vocabRow.selectionPolicy !== null,
        progressionPolicyPresent: vocabRow.progressionPolicy !== null,
        referenceAudioEnabled: vocabRow.referenceAudioEnabled,
        referenceAudioReplayLimit: vocabRow.referenceAudioReplayLimit,
      };
      if (
        vocabRow.itemCount === null ||
        vocabRow.minimumScore === null ||
        vocabRow.maxAcademicAttempts === null ||
        vocabRow.referenceAudioEnabled !== true ||
        vocabRow.selectionPolicy === null ||
        vocabRow.progressionPolicy === null ||
        vocabRow.referenceAudioReplayLimit === null
      ) {
        missingPrerequisites.add('policy_configuration_null');
      }
    }
    const expectedReferences = scenarioSpec.vocabFocus?.references ?? [];
    const pool = targetVersion ? await loadVocabPool(db, targetVersion.id) : [];
    const sortedPool = [...pool].sort(
      (left, right) => left.position - right.position,
    );
    const eligibleRefs = sortedPool.filter((reference) => reference.eligible);
    const reviewedAudioCount = sortedPool.filter((reference) =>
      isSelectableVocabCandidate(reference),
    ).length;
    const unreviewedAudioCount = Math.max(
      0,
      eligibleRefs.length - reviewedAudioCount,
    );
    const audioAssetErrors: string[] = [];
    for (const reference of sortedPool) {
      if (!reference.audioAssetId) continue;
      if (!reference.assetState) {
        audioAssetErrors.push(
          `${rowLabel} reference ${reference.referenceText} references a missing audio asset ${reference.audioAssetId}`,
        );
      } else if (reference.assetState !== 'ready') {
        audioAssetErrors.push(
          `${rowLabel} reference ${reference.referenceText} audio asset is ${reference.assetState}, not ready`,
        );
      } else if (!hasReviewedVocabAudio(reference)) {
        audioAssetErrors.push(
          `${rowLabel} reference ${reference.referenceText} audio asset is not reviewed/source-matched`,
        );
      }
    }
    availableContent.vocabReferenceCount = targetVersion
      ? sortedPool.length
      : null;
    availableContent.eligibleVocabReferenceCount = targetVersion
      ? eligibleRefs.length
      : null;
    availableContent.reviewedAudioCount = targetVersion
      ? reviewedAudioCount
      : null;
    availableContent.unreviewedAudioCount = targetVersion
      ? unreviewedAudioCount
      : null;
    evidence.expectedVocabReferenceCount = expectedReferences.length;
    evidence.actualVocabReferenceCount = targetVersion
      ? sortedPool.length
      : null;

    if (targetVersion && sortedPool.length !== expectedReferences.length) {
      errors.push(
        `${rowLabel} vocabulary reference count mismatch: expected ${expectedReferences.length}, found ${sortedPool.length}`,
      );
    }
    errors.push(...audioAssetErrors);
    for (const issue of ctx.existingIssues) {
      if (EXPECTED_VOCAB_DRAFT_BLOCKERS.has(issue.code)) continue;
      if (issue.code === 'SUBTYPE_MISSING' && !vocabRow) continue;
      errors.push(`${rowLabel}: ${issue.code} — ${issue.message}`);
    }
    const requiredVocabAudio = vocabRow?.itemCount ?? 1;
    if (reviewedAudioCount < requiredVocabAudio || reviewedAudioCount === 0) {
      missingPrerequisites.add('missing_reviewed_audio');
    }
    if (audioAssetErrors.length > 0) {
      missingPrerequisites.add('unready_audio_asset');
    }
    if (targetVersion && vocabRow) {
      const rubricState = await loadRubricState(
        db,
        targetVersion.aiConfigurationVersionId,
      );
      rubricApproved = rubricState.rubricApproved;
      evidence.rubricApproved = rubricApproved;
    }
    qaReasons = [];
    if (!config) qaReasons.push('configuration_missing');
    else if (!targetVersion) qaReasons.push('version_missing');
    if (!ctx.unitSealed) qaReasons.push('unit_not_published_or_sealed');
    if (!ctx.scenarioSealed) {
      qaReasons.push('scenario_not_published_or_sealed');
    }
    if (!ctx.catalogDiscoverable) qaReasons.push('catalog_not_discoverable');
    if (!ctx.syntheticMarker) qaReasons.push('missing_synthetic_label');
    if (!config || !publishedVersion || !config.enabled) {
      qaReasons.push('draft_state');
    }
    for (const issue of ctx.existingIssues) qaReasons.push(issue.code);
    if (audioAssetErrors.length > 0) qaReasons.push('unready_audio_asset');
    if (errors.length > 0) qaReasons.push('content_errors');
    qaReasons = [...new Set(qaReasons)];
    qaState =
      !config || !targetVersion
        ? 'missing'
        : !publishedVersion || !config.enabled
          ? 'draft'
          : qaReasons.length === 0
            ? 'runnable'
            : 'withheld';
  }

  const qaReadiness: StagingQaQaReadiness = {
    runnable: qaState === 'runnable' && qaReasons.length === 0,
    state: qaState,
    reasons: qaReasons,
  };
  const participantReadiness: StagingQaParticipantReadiness = {
    runnable: false,
    state: 'withheld',
    reasons: participantReasonsFor(rubricApproved),
  };

  return {
    unitSlug: unitSpec.slug,
    unitTitle,
    scenarioSlug: scenarioSpec.slug,
    scenarioTitle,
    activityType,
    availableContent,
    missingPrerequisites: [...missingPrerequisites],
    qaReadiness,
    participantReadiness,
    evidence,
    errors: [...new Set(errors)],
  };
}

interface ExistingUnitInspection {
  slug: string;
  status: 'missing' | 'complete' | 'conflict';
  conflicts: StagingQaContentConflict[];
}

async function inspectExistingUnit(
  db: DbReader,
  spec: SeedUnit,
): Promise<ExistingUnitInspection> {
  const [unit] = await db
    .select({
      id: learningUnits.id,
      publishedVersionId: learningUnits.publishedVersionId,
    })
    .from(learningUnits)
    .where(eq(learningUnits.slug, spec.slug))
    .limit(1);
  if (!unit) {
    return { slug: spec.slug, status: 'missing', conflicts: [] };
  }

  const conflicts: StagingQaContentConflict[] = [];
  const conflict = (
    input: Omit<StagingQaContentConflict, 'unitSlug' | 'recovery'>,
  ) => {
    conflicts.push({
      unitSlug: spec.slug,
      ...input,
      recovery: STAGING_QA_CONFLICT_RECOVERY,
    });
  };

  if (!unit.publishedVersionId) {
    conflict({
      code: 'UNIT_NOT_PUBLISHED',
      path: `units.${spec.slug}.publishedVersionId`,
      message:
        'Existing Unit has no published version; initialization must not overwrite or complete it silently.',
    });
    return { slug: spec.slug, status: 'conflict', conflicts };
  }

  const [unitVersion] = await db
    .select({
      id: learningUnitVersions.id,
      unitId: learningUnitVersions.unitId,
      sealedAt: learningUnitVersions.sealedAt,
    })
    .from(learningUnitVersions)
    .where(eq(learningUnitVersions.id, unit.publishedVersionId))
    .limit(1);
  if (!unitVersion) {
    conflict({
      code: 'UNIT_VERSION_MISSING',
      path: `units.${spec.slug}.publishedVersionId`,
      message:
        'Published Unit version pointer does not resolve to an existing version.',
    });
  } else {
    if (unitVersion.unitId !== unit.id) {
      conflict({
        code: 'UNIT_VERSION_OWNERSHIP_MISMATCH',
        path: `units.${spec.slug}.publishedVersionId`,
        message: 'Published Unit version belongs to another Unit.',
      });
    }
    if (!unitVersion.sealedAt) {
      conflict({
        code: 'UNIT_VERSION_UNSEALED',
        path: `units.${spec.slug}.publishedVersionId`,
        message: 'Published Unit version is not sealed.',
      });
    }
  }

  for (const scenarioSpec of spec.scenarios) {
    const [scenario] = await db
      .select({
        id: scenarios.id,
        publishedVersionId: scenarios.publishedVersionId,
      })
      .from(scenarios)
      .where(
        and(
          eq(scenarios.unitId, unit.id),
          eq(scenarios.slug, scenarioSpec.slug),
        ),
      )
      .limit(1);
    if (!scenario) {
      conflict({
        scenarioSlug: scenarioSpec.slug,
        code: 'SCENARIO_MISSING',
        path: `units.${spec.slug}.scenarios.${scenarioSpec.slug}`,
        message: 'Expected Scenario is missing from the existing Unit.',
      });
      continue;
    }
    if (!scenario.publishedVersionId) {
      conflict({
        scenarioSlug: scenarioSpec.slug,
        code: 'SCENARIO_NOT_PUBLISHED',
        path: `units.${spec.slug}.scenarios.${scenarioSpec.slug}.publishedVersionId`,
        message: 'Existing Scenario has no published version.',
      });
    } else {
      const [scenarioVersion] = await db
        .select({
          id: scenarioVersions.id,
          scenarioId: scenarioVersions.scenarioId,
          sealedAt: scenarioVersions.sealedAt,
        })
        .from(scenarioVersions)
        .where(eq(scenarioVersions.id, scenario.publishedVersionId))
        .limit(1);
      if (!scenarioVersion) {
        conflict({
          scenarioSlug: scenarioSpec.slug,
          code: 'SCENARIO_VERSION_MISSING',
          path: `units.${spec.slug}.scenarios.${scenarioSpec.slug}.publishedVersionId`,
          message:
            'Published Scenario version pointer does not resolve to an existing version.',
        });
      } else {
        if (scenarioVersion.scenarioId !== scenario.id) {
          conflict({
            scenarioSlug: scenarioSpec.slug,
            code: 'SCENARIO_VERSION_OWNERSHIP_MISMATCH',
            path: `units.${spec.slug}.scenarios.${scenarioSpec.slug}.publishedVersionId`,
            message: 'Published Scenario version belongs to another Scenario.',
          });
        }
        if (!scenarioVersion.sealedAt) {
          conflict({
            scenarioSlug: scenarioSpec.slug,
            code: 'SCENARIO_VERSION_UNSEALED',
            path: `units.${spec.slug}.scenarios.${scenarioSpec.slug}.publishedVersionId`,
            message: 'Published Scenario version is not sealed.',
          });
        }
      }
    }

    const expectedActivities: ActivityType[] = [];
    if (scenarioSpec.conversation) expectedActivities.push('conversation');
    if (scenarioSpec.activity) expectedActivities.push('activity');
    if (scenarioSpec.vocabFocus) expectedActivities.push('vocab_focus');

    for (const activityType of expectedActivities) {
      const [config] = await db
        .select({
          id: activityConfigurations.id,
          enabled: activityConfigurations.enabled,
          publishedVersionId: activityConfigurations.publishedVersionId,
        })
        .from(activityConfigurations)
        .where(
          and(
            eq(activityConfigurations.scenarioId, scenario.id),
            eq(activityConfigurations.activityType, activityType),
          ),
        )
        .limit(1);
      if (!config) {
        conflict({
          scenarioSlug: scenarioSpec.slug,
          activityType,
          code: 'ACTIVITY_CONFIGURATION_MISSING',
          path: `units.${spec.slug}.scenarios.${scenarioSpec.slug}.activities.${activityType}`,
          message: `Expected ${activityType} configuration is missing.`,
        });
        continue;
      }
      const versions = await db
        .select({
          id: activityConfigurationVersions.id,
          sealedAt: activityConfigurationVersions.sealedAt,
          aiConfigurationVersionId:
            activityConfigurationVersions.aiConfigurationVersionId,
        })
        .from(activityConfigurationVersions)
        .where(eq(activityConfigurationVersions.configurationId, config.id));
      if (versions.length === 0) {
        conflict({
          scenarioSlug: scenarioSpec.slug,
          activityType,
          code: 'ACTIVITY_VERSION_MISSING',
          path: `units.${spec.slug}.scenarios.${scenarioSpec.slug}.activities.${activityType}`,
          message: `Existing ${activityType} configuration has no versions.`,
        });
        continue;
      }
      const versionMap = new Map(
        versions.map((version) => [version.id, version]),
      );
      if (
        config.publishedVersionId &&
        !versionMap.has(config.publishedVersionId)
      ) {
        conflict({
          scenarioSlug: scenarioSpec.slug,
          activityType,
          code: 'ACTIVITY_PUBLISHED_VERSION_MISSING',
          path: `units.${spec.slug}.scenarios.${scenarioSpec.slug}.activities.${activityType}.publishedVersionId`,
          message:
            'Activity published_version_id does not resolve to a configuration version.',
        });
      }
      const publishedVersion = config.publishedVersionId
        ? versionMap.get(config.publishedVersionId)
        : undefined;
      const draftVersion = versions.find(
        (version) => version.sealedAt === null,
      );
      const targetVersion = draftVersion ?? publishedVersion;
      if (!targetVersion) {
        conflict({
          scenarioSlug: scenarioSpec.slug,
          activityType,
          code: 'ACTIVITY_TARGET_VERSION_MISSING',
          path: `units.${spec.slug}.scenarios.${scenarioSpec.slug}.activities.${activityType}`,
          message:
            'Existing activity configuration has neither an editable draft nor a published version.',
        });
        continue;
      }

      if (activityType === 'conversation') {
        if (!config.enabled || !publishedVersion) {
          conflict({
            scenarioSlug: scenarioSpec.slug,
            activityType,
            code: 'CONVERSATION_NOT_PUBLISHED',
            path: `units.${spec.slug}.scenarios.${scenarioSpec.slug}.activities.conversation`,
            message:
              'Existing Conversation must be published and enabled before initialization can preserve the Unit.',
          });
        } else {
          if (!publishedVersion.sealedAt) {
            conflict({
              scenarioSlug: scenarioSpec.slug,
              activityType,
              code: 'CONVERSATION_VERSION_UNSEALED',
              path: `units.${spec.slug}.scenarios.${scenarioSpec.slug}.activities.conversation.publishedVersionId`,
              message: 'Published Conversation version is not sealed.',
            });
          }
          const [conversationRow] = await db
            .select()
            .from(conversationConfigurations)
            .where(
              eq(
                conversationConfigurations.configurationVersionId,
                publishedVersion.id,
              ),
            )
            .limit(1);
          if (!conversationRow) {
            conflict({
              scenarioSlug: scenarioSpec.slug,
              activityType,
              code: 'CONVERSATION_SUBTYPE_MISSING',
              path: `units.${spec.slug}.scenarios.${scenarioSpec.slug}.activities.conversation`,
              message: 'Published Conversation has no subtype settings.',
            });
          } else {
            for (const issue of conversationConfigIssues(conversationRow)) {
              conflict({
                scenarioSlug: scenarioSpec.slug,
                activityType,
                code: `CONVERSATION_${issue.code}`,
                path: `units.${spec.slug}.scenarios.${scenarioSpec.slug}.activities.conversation.${issue.path}`,
                message: issue.message,
              });
            }
          }
          const aiId = publishedVersion.aiConfigurationVersionId;
          if (!aiId) {
            conflict({
              scenarioSlug: scenarioSpec.slug,
              activityType,
              code: 'AI_CONFIGURATION_MISSING',
              path: `units.${spec.slug}.scenarios.${scenarioSpec.slug}.activities.conversation.aiConfigurationVersionId`,
              message:
                'Published Conversation has no sealed AI configuration version.',
            });
          } else {
            const binding = await validateAiConfigurationBinding(
              db,
              'conversation',
              aiId,
            );
            if (!binding.ok) {
              conflict({
                scenarioSlug: scenarioSpec.slug,
                activityType,
                code: 'AI_CONFIGURATION_INVALID',
                path: `units.${spec.slug}.scenarios.${scenarioSpec.slug}.activities.conversation.aiConfigurationVersionId`,
                message: binding.message,
              });
            } else {
              const rubricState = await loadRubricState(db, aiId);
              if (!rubricState.rubricVersionId || !rubricState.rubricSealed) {
                conflict({
                  scenarioSlug: scenarioSpec.slug,
                  activityType,
                  code: 'RUBRIC_VERSION_MISSING',
                  path: `units.${spec.slug}.scenarios.${scenarioSpec.slug}.activities.conversation`,
                  message:
                    'Published Conversation AI bundle has no sealed rubric version.',
                });
              } else if (
                unitVersion &&
                scenario.publishedVersionId &&
                unitVersion.unitId === unit.id
              ) {
                const provenance = await resolveSyntheticProvenance(db, {
                  activityType: 'conversation',
                  unitVersionId: unitVersion.id,
                  scenarioVersionId: scenario.publishedVersionId,
                  configurationVersionId: publishedVersion.id,
                  aiConfigurationVersionId: aiId,
                  rubricVersionId: rubricState.rubricVersionId,
                });
                if (
                  provenance.status !== 'authorized' ||
                  !provenance.synthetic
                ) {
                  conflict({
                    scenarioSlug: scenarioSpec.slug,
                    activityType,
                    code:
                      provenance.status === 'contradictory'
                        ? 'SYNTHETIC_PROVENANCE_CONTRADICTORY'
                        : 'SYNTHETIC_PROVENANCE_MISSING',
                    path: `units.${spec.slug}.scenarios.${scenarioSpec.slug}.activities.conversation`,
                    message:
                      'Published Conversation lacks authorized server-owned synthetic provenance for its exact sealed version tuple.',
                  });
                }
              }
            }
          }
        }
      } else if (activityType === 'activity') {
        const [spoken] = targetVersion
          ? await db
              .select({
                configurationVersionId:
                  spokenActivityConfigurations.configurationVersionId,
              })
              .from(spokenActivityConfigurations)
              .where(
                eq(
                  spokenActivityConfigurations.configurationVersionId,
                  targetVersion.id,
                ),
              )
              .limit(1)
          : [];
        if (!spoken) {
          conflict({
            scenarioSlug: scenarioSpec.slug,
            activityType,
            code: 'ACTIVITY_SUBTYPE_MISSING',
            path: `units.${spec.slug}.scenarios.${scenarioSpec.slug}.activities.activity`,
            message:
              'Existing Catch the Point version has no subtype settings.',
          });
        }
        const [question] = targetVersion
          ? await db
              .select({ id: activityQuestions.id })
              .from(activityQuestions)
              .where(
                eq(activityQuestions.configurationVersionId, targetVersion.id),
              )
              .limit(1)
          : [];
        if (!question) {
          conflict({
            scenarioSlug: scenarioSpec.slug,
            activityType,
            code: 'ACTIVITY_QUESTIONS_MISSING',
            path: `units.${spec.slug}.scenarios.${scenarioSpec.slug}.activities.activity.questions`,
            message: 'Existing Catch the Point version has no question rows.',
          });
        }
      } else {
        const [vocabRow] = targetVersion
          ? await db
              .select({
                configurationVersionId:
                  vocabConfigurations.configurationVersionId,
              })
              .from(vocabConfigurations)
              .where(
                eq(
                  vocabConfigurations.configurationVersionId,
                  targetVersion.id,
                ),
              )
              .limit(1)
          : [];
        if (!vocabRow) {
          conflict({
            scenarioSlug: scenarioSpec.slug,
            activityType,
            code: 'VOCAB_SUBTYPE_MISSING',
            path: `units.${spec.slug}.scenarios.${scenarioSpec.slug}.activities.vocab_focus`,
            message: 'Existing Language Boost version has no subtype settings.',
          });
        }
        const [reference] = targetVersion
          ? await db
              .select({ id: vocabReferences.id })
              .from(vocabReferences)
              .where(
                eq(vocabReferences.configurationVersionId, targetVersion.id),
              )
              .limit(1)
          : [];
        if (!reference) {
          conflict({
            scenarioSlug: scenarioSpec.slug,
            activityType,
            code: 'VOCAB_REFERENCES_MISSING',
            path: `units.${spec.slug}.scenarios.${scenarioSpec.slug}.activities.vocab_focus.references`,
            message:
              'Existing Language Boost version has no vocabulary reference rows.',
          });
        }
      }
    }
  }

  return {
    slug: spec.slug,
    status: conflicts.length > 0 ? 'conflict' : 'complete',
    conflicts,
  };
}

/**
 * Evaluates every expected Unit/Scenario/Activity for the internal-QA staging
 * profile. DB existence alone is never treated as Student-openable: catalog
 * projection, published/ sealed pointers, configuration validity, synthetic
 * provenance and the conversation policy gate all participate.
 */
export async function evaluateStagingQaContentReadiness(
  db: DbClient,
  options: StagingQaReadinessOptions = {},
): Promise<StagingQaContentReadiness> {
  const specs = resolveStagingUnitSpecs(options);
  const expected = buildExpectedInventory(specs);
  const errors: string[] = [];
  const catalogErrors: string[] = [];
  const history = await readHistorySnapshot(db);

  const catalogList = await listPublishedUnits(db, new URLSearchParams());
  const catalogSlugs = new Set<string>();
  if (catalogList.ok) {
    for (const item of catalogList.page.items) catalogSlugs.add(item.slug);
  } else {
    catalogErrors.push(
      `Student catalog list failed: ${catalogList.failure.detail}`,
    );
  }
  const discoverableUnitSlugs: string[] = [];
  const retrievableUnitSlugs: string[] = [];
  const retrievableScenarioKeys: string[] = [];
  const matrix: StagingQaActivityReadinessRow[] = [];
  const units: StagingQaUnitReadiness[] = [];

  for (const unitSpec of specs) {
    const unitErrors: string[] = [];
    const [unit] = await db
      .select({
        id: learningUnits.id,
        publishedVersionId: learningUnits.publishedVersionId,
      })
      .from(learningUnits)
      .where(eq(learningUnits.slug, unitSpec.slug))
      .limit(1);
    const unitPresent = Boolean(unit);
    let unitVersion: typeof learningUnitVersions.$inferSelect | undefined;
    if (!unit) {
      unitErrors.push(`Unit ${unitSpec.slug} is missing`);
    } else {
      if (!unit.publishedVersionId) {
        unitErrors.push(`Unit ${unitSpec.slug} has no published version`);
      } else {
        [unitVersion] = await db
          .select()
          .from(learningUnitVersions)
          .where(eq(learningUnitVersions.id, unit.publishedVersionId))
          .limit(1);
        if (!unitVersion) {
          unitErrors.push(
            `Unit ${unitSpec.slug} published version does not exist`,
          );
        } else {
          if (unitVersion.unitId !== unit.id) {
            unitErrors.push(
              `Unit ${unitSpec.slug} published version belongs to another Unit`,
            );
          }
          if (!unitVersion.sealedAt) {
            unitErrors.push(
              `Unit ${unitSpec.slug} published version is not sealed`,
            );
          }
        }
      }
    }
    const unitTitle = unitVersion?.title ?? null;
    const unitSealed = Boolean(unitVersion?.sealedAt);
    const syntheticMarker =
      typeof unitTitle === 'string' && unitTitle.startsWith('[SYNTHETIC] ');
    if (unitVersion && !syntheticMarker) {
      unitErrors.push(
        `Unit ${unitSpec.slug} published title must keep the [SYNTHETIC] marker`,
      );
    }
    const unitObjectivesCount = arrayLength(unitVersion?.objectives);
    const unitMaterialsPresent = materialPresent(unitVersion?.materials);
    if (unitVersion) {
      if (unitObjectivesCount === 0) {
        unitErrors.push(
          `Unit ${unitSpec.slug} published version has no objectives`,
        );
      }
      if (!unitMaterialsPresent) {
        unitErrors.push(
          `Unit ${unitSpec.slug} published version has no source materials`,
        );
      }
      if (unitVersion.id) {
        unitErrors.push(
          ...(await materialAssetIssues(
            db,
            unitVersion.materials,
            `Unit ${unitSpec.slug}`,
          )),
          ...(await linkedAssetIssues(
            db,
            { kind: 'unit', versionId: unitVersion.id },
            `Unit ${unitSpec.slug}`,
          )),
        );
      }
    }
    const unitDiscoverable = catalogSlugs.has(unitSpec.slug);
    let unitRetrievable = false;
    let unitScenarioSlugs = new Set<string>();
    if (unitPresent) {
      const detail = await getPublishedUnit(db, unitSpec.slug);
      unitRetrievable = detail.ok;
      if (!detail.ok) {
        unitErrors.push(
          `Unit ${unitSpec.slug} is not retrievable from the Student catalog: ${detail.failure.detail}`,
        );
      } else {
        unitScenarioSlugs = new Set(
          detail.unit.scenarios.map((scenario) => scenario.slug),
        );
        if (!unitDiscoverable) {
          unitErrors.push(
            `Unit ${unitSpec.slug} is not present in the Student catalog list`,
          );
        }
      }
    }
    if (unitDiscoverable) discoverableUnitSlugs.push(unitSpec.slug);
    if (unitRetrievable) retrievableUnitSlugs.push(unitSpec.slug);
    const unitReadinessEval = unit
      ? await evaluateUnitReadiness(db, unit.id)
      : null;
    const unitReadinessIssues = unitReadinessEval?.issues ?? [];

    const scenarioSummaries: StagingQaScenarioReadiness[] = [];
    for (const scenarioSpec of unitSpec.scenarios) {
      const scenarioErrors: string[] = [];
      const [scenario] = unit
        ? await db
            .select({
              id: scenarios.id,
              publishedVersionId: scenarios.publishedVersionId,
            })
            .from(scenarios)
            .where(
              and(
                eq(scenarios.unitId, unit.id),
                eq(scenarios.slug, scenarioSpec.slug),
              ),
            )
            .limit(1)
        : [];
      const scenarioPresent = Boolean(scenario);
      if (!scenario) {
        scenarioErrors.push(
          `Scenario ${scenarioSpec.slug} is missing from Unit ${unitSpec.slug}`,
        );
      }
      let scenarioVersion: typeof scenarioVersions.$inferSelect | undefined;
      if (scenario) {
        if (!scenario.publishedVersionId) {
          scenarioErrors.push(
            `Scenario ${scenarioSpec.slug} has no published version`,
          );
        } else {
          [scenarioVersion] = await db
            .select()
            .from(scenarioVersions)
            .where(eq(scenarioVersions.id, scenario.publishedVersionId))
            .limit(1);
          if (!scenarioVersion) {
            scenarioErrors.push(
              `Scenario ${scenarioSpec.slug} published version does not exist`,
            );
          } else {
            if (scenarioVersion.scenarioId !== scenario.id) {
              scenarioErrors.push(
                `Scenario ${scenarioSpec.slug} published version belongs to another Scenario`,
              );
            }
            if (!scenarioVersion.sealedAt) {
              scenarioErrors.push(
                `Scenario ${scenarioSpec.slug} published version is not sealed`,
              );
            }
          }
        }
      }
      const scenarioTitle = scenarioVersion?.title ?? null;
      const scenarioSealed = Boolean(scenarioVersion?.sealedAt);
      const scenarioObjectivesCount = arrayLength(scenarioVersion?.objectives);
      const scenarioMaterialsPresent = materialPresent(
        scenarioVersion?.materials,
      );
      const scenarioLinkedUnreadyAssetIds = scenarioVersion?.id
        ? await findUnreadyLinkedAssetIds(db, {
            kind: 'scenario',
            versionId: scenarioVersion.id,
          })
        : [];
      if (scenarioVersion) {
        if (scenarioObjectivesCount === 0) {
          scenarioErrors.push(
            `Scenario ${scenarioSpec.slug} published version has no objectives`,
          );
        }
        if (scenarioSpec.materials && !scenarioMaterialsPresent) {
          scenarioErrors.push(
            `Scenario ${scenarioSpec.slug} published version has no source materials`,
          );
        }
        if (scenarioVersion.id) {
          scenarioErrors.push(
            ...(await materialAssetIssues(
              db,
              scenarioVersion.materials,
              `Scenario ${scenarioSpec.slug}`,
            )),
            ...scenarioLinkedUnreadyAssetIds.map(
              (assetId) =>
                `Scenario ${scenarioSpec.slug} has unready linked asset ${assetId}`,
            ),
          );
        }
      }
      let scenarioRetrievable = false;
      if (scenario && scenarioVersion) {
        const detail = await getPublishedScenario(
          db,
          unitSpec.slug,
          scenarioSpec.slug,
        );
        scenarioRetrievable = detail.ok;
        if (!detail.ok) {
          scenarioErrors.push(
            `Scenario ${unitSpec.slug}/${scenarioSpec.slug} is not retrievable from the Student catalog: ${detail.failure.detail}`,
          );
        } else {
          retrievableScenarioKeys.push(`${unitSpec.slug}/${scenarioSpec.slug}`);
        }
      }
      const scenarioDiscoverable =
        scenarioRetrievable && unitScenarioSlugs.has(scenarioSpec.slug);
      if (scenarioRetrievable && !scenarioDiscoverable) {
        scenarioErrors.push(
          `Scenario ${unitSpec.slug}/${scenarioSpec.slug} is not listed under the published Unit`,
        );
      }
      const scenarioReadinessEval = scenario
        ? await evaluateScenarioReadiness(db, scenario.id)
        : null;
      const scenarioExistingIssues = scenarioReadinessEval?.issues ?? [];

      const expectedActivities: ActivityType[] = [];
      if (scenarioSpec.conversation) expectedActivities.push('conversation');
      if (scenarioSpec.activity) expectedActivities.push('activity');
      if (scenarioSpec.vocabFocus) expectedActivities.push('vocab_focus');

      for (const activityType of expectedActivities) {
        const existingActivity = scenarioReadinessEval?.activities.find(
          (activity) => activity.activityType === activityType,
        );
        let existingIssues = existingActivity?.issues ?? [];
        if (!scenarioReadinessEval && scenario) {
          const direct = await evaluateActivityConfigReadiness(
            db,
            scenario.id,
            activityType,
          );
          existingIssues = direct.issues;
        }
        const row = await evaluateActivityReadinessRow(
          {
            db,
            unitSpec,
            scenarioSpec,
            unitTitle,
            scenarioTitle,
            unitVersionId: unitVersion?.id ?? null,
            scenarioVersionId: scenarioVersion?.id ?? null,
            scenarioId: scenario?.id ?? null,
            unitSealed,
            scenarioSealed,
            syntheticMarker,
            catalogDiscoverable: scenarioDiscoverable,
            unitObjectivesCount,
            scenarioObjectivesCount,
            unitMaterialsPresent,
            scenarioMaterialsPresent,
            scenarioLinkedUnreadyAssetIds,
            existingIssues,
            existingQuestionBankMode:
              existingActivity?.questionBankMode ?? null,
          },
          activityType,
        );
        matrix.push(row);
        scenarioErrors.push(...row.errors);
      }
      scenarioErrors.splice(
        0,
        scenarioErrors.length,
        ...new Set(scenarioErrors),
      );
      scenarioSummaries.push({
        scenarioSlug: scenarioSpec.slug,
        scenarioTitle,
        present: scenarioPresent,
        published: Boolean(scenario?.publishedVersionId && scenarioSealed),
        discoverableInCatalog: scenarioDiscoverable,
        retrievableFromCatalog: scenarioRetrievable,
        scenarioVersionId: scenarioVersion?.id ?? null,
        scenarioVersionSealed: scenarioSealed,
        objectivesCount: scenarioObjectivesCount,
        materialsPresent: scenarioMaterialsPresent,
        existingReadinessIssues: scenarioExistingIssues,
        errors: scenarioErrors,
      });
    }

    const allUnitErrors = [
      ...unitErrors,
      ...scenarioSummaries.flatMap((scenario) => scenario.errors),
    ];
    units.push({
      unitSlug: unitSpec.slug,
      unitTitle,
      present: unitPresent,
      published: Boolean(unit?.publishedVersionId && unitSealed),
      discoverableInCatalog: unitDiscoverable,
      retrievableFromCatalog: unitRetrievable,
      unitVersionId: unitVersion?.id ?? null,
      unitVersionSealed: unitSealed,
      syntheticMarker,
      objectivesCount: unitObjectivesCount,
      materialsPresent: unitMaterialsPresent,
      existingReadinessIssues: unitReadinessIssues,
      scenarios: scenarioSummaries,
      errors: [...new Set(allUnitErrors)],
    });
    errors.push(...allUnitErrors);
  }

  const byUnit: Record<string, StagingQaUnitInventory> = {};
  const byScenario: Record<
    string,
    { questions: number; vocabReferences: number }
  > = {};
  for (const spec of specs) {
    const unitRows = matrix.filter((row) => row.unitSlug === spec.slug);
    const inventoryUnit: StagingQaUnitInventory = {
      scenarios:
        units
          .find((unit) => unit.unitSlug === spec.slug)
          ?.scenarios.filter((scenario) => scenario.present).length ?? 0,
      questions: 0,
      vocabReferences: 0,
      publishedConversations: 0,
      draftCatchThePointBanks: 0,
      draftVocabFocusPools: 0,
    };
    for (const scenarioSpec of spec.scenarios) {
      const scenarioRows = unitRows.filter(
        (row) => row.scenarioSlug === scenarioSpec.slug,
      );
      let questions = 0;
      let vocabReferences = 0;
      for (const row of scenarioRows) {
        const content = row.availableContent;
        if (row.activityType === 'conversation') {
          if (
            content.publicationState === 'published' ||
            content.publicationState === 'published_with_draft'
          ) {
            inventoryUnit.publishedConversations += 1;
          }
        } else if (row.activityType === 'activity') {
          questions += content.questionCount ?? 0;
          if (content.publicationState === 'draft') {
            inventoryUnit.draftCatchThePointBanks += 1;
          }
        } else {
          vocabReferences += content.vocabReferenceCount ?? 0;
          if (content.publicationState === 'draft') {
            inventoryUnit.draftVocabFocusPools += 1;
          }
        }
      }
      inventoryUnit.questions += questions;
      inventoryUnit.vocabReferences += vocabReferences;
      byScenario[scenarioSpec.slug] = { questions, vocabReferences };
      const expectedScenario = expected.byScenario[scenarioSpec.slug];
      if (expectedScenario) {
        if (questions !== expectedScenario.questions) {
          errors.push(
            `Scenario ${spec.slug}/${scenarioSpec.slug} question total mismatch: expected ${expectedScenario.questions}, found ${questions}`,
          );
        }
        if (vocabReferences !== expectedScenario.vocabReferences) {
          errors.push(
            `Scenario ${spec.slug}/${scenarioSpec.slug} vocabulary reference total mismatch: expected ${expectedScenario.vocabReferences}, found ${vocabReferences}`,
          );
        }
      }
    }
    byUnit[spec.slug] = inventoryUnit;
    const expectedUnit = expected.byUnit[spec.slug];
    if (expectedUnit) {
      if (inventoryUnit.questions !== expectedUnit.questions) {
        errors.push(
          `Unit ${spec.slug} question total mismatch: expected ${expectedUnit.questions}, found ${inventoryUnit.questions}`,
        );
      }
      if (inventoryUnit.vocabReferences !== expectedUnit.vocabReferences) {
        errors.push(
          `Unit ${spec.slug} vocabulary reference total mismatch: expected ${expectedUnit.vocabReferences}, found ${inventoryUnit.vocabReferences}`,
        );
      }
    }
  }

  const assetRows = await db
    .select({
      kind: learningAssets.kind,
      state: learningAssets.state,
      reviewedAt: learningAssets.reviewedAt,
    })
    .from(learningAssets);
  const byKind: Record<string, number> = {};
  for (const asset of assetRows) {
    byKind[asset.kind] = (byKind[asset.kind] ?? 0) + 1;
  }
  const audio: StagingQaAudioInventory = {
    totalAssets: assetRows.length,
    readyAssets: assetRows.filter((asset) => asset.state === 'ready').length,
    reviewedAssets: assetRows.filter((asset) => asset.reviewedAt !== null)
      .length,
    pendingAssets: assetRows.filter((asset) => asset.state === 'pending')
      .length,
    failedAssets: assetRows.filter((asset) => asset.state === 'failed').length,
    byKind,
    reviewedQuestionAudioCount: matrix
      .filter((row) => row.activityType === 'activity')
      .reduce(
        (total, row) => total + (row.availableContent.reviewedAudioCount ?? 0),
        0,
      ),
    reviewedVocabAudioCount: matrix
      .filter((row) => row.activityType === 'vocab_focus')
      .reduce(
        (total, row) => total + (row.availableContent.reviewedAudioCount ?? 0),
        0,
      ),
  };

  const conversationRows = matrix.filter(
    (row) => row.activityType === 'conversation',
  );
  const expectedConversations = specs.reduce(
    (total, unit) =>
      total +
      unit.scenarios.filter((scenario) => Boolean(scenario.conversation))
        .length,
    0,
  );
  const inventory: StagingQaInventory = {
    units: units.filter((unit) => unit.present).length,
    scenarios: units.reduce(
      (total, unit) =>
        total + unit.scenarios.filter((scenario) => scenario.present).length,
      0,
    ),
    activities: matrix.filter(
      (row) => row.availableContent.publicationState !== 'missing',
    ).length,
    publishedConversations: conversationRows.filter(
      (row) =>
        row.availableContent.publicationState === 'published' ||
        row.availableContent.publicationState === 'published_with_draft',
    ).length,
    draftCatchThePointBanks: matrix.filter(
      (row) =>
        row.activityType === 'activity' &&
        row.availableContent.publicationState === 'draft',
    ).length,
    draftVocabFocusPools: matrix.filter(
      (row) =>
        row.activityType === 'vocab_focus' &&
        row.availableContent.publicationState === 'draft',
    ).length,
    totalQuestions: matrix
      .filter((row) => row.activityType === 'activity')
      .reduce(
        (total, row) => total + (row.availableContent.questionCount ?? 0),
        0,
      ),
    totalVocabReferences: matrix
      .filter((row) => row.activityType === 'vocab_focus')
      .reduce(
        (total, row) => total + (row.availableContent.vocabReferenceCount ?? 0),
        0,
      ),
    byUnit,
    byScenario,
    expected,
  };

  errors.push(...catalogErrors);
  const uniqueErrors = [...new Set(errors)];
  const qaRunnable =
    expectedConversations > 0 &&
    conversationRows.length === expectedConversations &&
    conversationRows.every((row) => row.qaReadiness.runnable);

  return {
    ready: uniqueErrors.length === 0,
    qaRunnable,
    participantReady: false,
    units,
    matrix,
    catalog: {
      listOk: catalogList.ok,
      publishedSlugs: [...catalogSlugs].sort(),
      expectedUnitSlugs: specs.map((unit) => unit.slug),
      discoverableUnitSlugs: [...new Set(discoverableUnitSlugs)].sort(),
      retrievableUnitSlugs: [...new Set(retrievableUnitSlugs)].sort(),
      retrievableScenarioKeys: [...new Set(retrievableScenarioKeys)].sort(),
      errors: catalogErrors,
    },
    inventory,
    audio,
    history,
    openPolicyDecisions: STAGING_QA_OPEN_POLICY_DECISIONS,
    errors: uniqueErrors,
  };
}

function unitStatusFromInspection(
  inspection: ExistingUnitInspection,
): StagingQaUnitInitializationStatus {
  return {
    unitSlug: inspection.slug,
    action:
      inspection.status === 'complete'
        ? 'preserve'
        : inspection.status === 'missing'
          ? 'create'
          : 'conflict',
    conflicts: inspection.conflicts,
  };
}

/** Read-only preview of staging QA initialization and current readiness. */
export async function previewStagingQaContentInitialization(
  db: DbClient,
  options: StagingQaContentInitOptions = {},
): Promise<StagingQaInitializationReport> {
  const specs = resolveStagingUnitSpecs(options);
  const history = await readHistorySnapshot(db);
  const inspections: ExistingUnitInspection[] = [];
  for (const spec of specs) {
    inspections.push(await inspectExistingUnit(db, spec));
  }
  const conflicts = inspections.flatMap((inspection) => inspection.conflicts);
  const units = inspections.map(unitStatusFromInspection);
  const readiness = await evaluateStagingQaContentReadiness(db, {
    unitSlugs: specs.map((spec) => spec.slug),
  });
  return {
    mode: 'preview',
    ok: conflicts.length === 0,
    seededUnits: [],
    existingUnits: inspections
      .filter((inspection) => inspection.status === 'complete')
      .map((inspection) => inspection.slug),
    scenarios: 0,
    publishedActivities: 0,
    draftActivities: 0,
    units,
    conflicts,
    recovery: conflicts.length > 0 ? [STAGING_QA_CONFLICT_RECOVERY] : [],
    historyBefore: history,
    historyAfter: history,
    readiness,
  };
}

/**
 * Shared internal-QA content initialization for staging.
 *
 * Reuses the authoritative Unit 2 / Unit 5 fixture path without generating
 * practice history, assessment history, analytics, consent, banners or
 * approved participant records. Sealed conversation versions are published
 * with server-owned synthetic provenance by `seedUnit`; Catch the Point and
 * Vocab Focus stay draft until their academic/audio prerequisites are
 * approved. Existing complete Units are preserved; partial/corrupt existing
 * content blocks with a structured conflict instead of being overwritten.
 */
export async function seedStagingQaContent(
  db: DbClient,
  options: StagingQaContentInitOptions = {},
): Promise<StagingQaInitializationReport> {
  const createdAt = options.createdAt ?? new Date();
  const specs = resolveStagingUnitSpecs(options);
  const outcome = await db.transaction(async (tx) => {
    await tx.execute(
      sql`SELECT pg_advisory_xact_lock(hashtext('iserve:staging-qa-content-init'))`,
    );
    const txHistoryBefore = await readHistorySnapshot(tx);
    const inspections: ExistingUnitInspection[] = [];
    for (const spec of specs) {
      inspections.push(await inspectExistingUnit(tx, spec));
    }
    const conflicts = inspections.flatMap((inspection) => inspection.conflicts);
    if (conflicts.length > 0) {
      throw new StagingQaContentConflictError(conflicts);
    }

    const report: SeedReport = {
      seededUnits: [],
      existingUnits: [],
      scenarios: 0,
      publishedActivities: 0,
      draftActivities: 0,
    };
    const units: StagingQaUnitInitializationStatus[] = [];
    for (const inspection of inspections) {
      const spec = specs.find((unit) => unit.slug === inspection.slug)!;
      if (inspection.status === 'complete') {
        report.existingUnits.push(spec.slug);
        units.push(unitStatusFromInspection(inspection));
      } else {
        await seedUnit(tx, spec, report, createdAt);
        report.seededUnits.push(spec.slug);
        units.push({
          unitSlug: spec.slug,
          action: 'create',
          conflicts: [],
        });
      }
    }
    const txHistoryAfter = await readHistorySnapshot(tx);
    assertHistoryNotCreated(txHistoryBefore, txHistoryAfter);
    return {
      report,
      units,
      historyBefore: txHistoryBefore,
      historyAfter: txHistoryAfter,
    };
  });

  const readiness = await evaluateStagingQaContentReadiness(db, {
    unitSlugs: specs.map((spec) => spec.slug),
  });
  return {
    ...outcome.report,
    mode: 'execute',
    ok: readiness.ready,
    units: outcome.units,
    conflicts: [],
    recovery: [],
    historyBefore: outcome.historyBefore,
    historyAfter: outcome.historyAfter,
    readiness,
  };
}
