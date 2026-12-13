import type { components } from '@/contracts/generated/api-types';

type Schemas = components['schemas'];

export type PrototypeActivityType = Schemas['ActivityType'];
export type PrototypeSessionStatus = Schemas['SessionStatus'];
export type PrototypeSessionSummary = Schemas['SessionSummary'];
export type PrototypeAssessment = Schemas['Assessment'];
export type PrototypeAssessmentStatus = PrototypeAssessment['status'];
export type PrototypeUserSlug = Schemas['UserSlug'];
export type PrototypeVersionPins = Schemas['VersionPins'];
export type PrototypeObjective = Schemas['Objective'];
export type PrototypeMaterial = Schemas['Material'];
export type PrototypeHistoricalQuestion = Schemas['HistoricalQuestion'];
export type PrototypeHistoricalVocabItem = Schemas['HistoricalVocabItem'];
export type PrototypeResultProvenance = Schemas['ResultProvenance'];
export type PrototypeSpeechEvidence = Schemas['SpeechEvidenceView'];
export type PrototypeStatisticsView = Schemas['StatisticsView'];

export type PrototypeContentStatus = 'draft' | 'published' | 'disabled';
export type PrototypeSyntheticSource = 'synthetic_fixture';

export interface PrototypeFixtureMeta {
  readonly isSynthetic: true;
  readonly source: PrototypeSyntheticSource;
  readonly persisted: false;
  readonly fixtureId: string;
}

export interface PrototypeUnit {
  readonly meta: PrototypeFixtureMeta;
  readonly slug: string;
  readonly title: string;
  readonly summary: string | null;
  readonly objectives: PrototypeObjective[];
  readonly material: PrototypeMaterial;
  readonly version: number;
  readonly status: PrototypeContentStatus;
  readonly updatedAt: string;
}

export interface PrototypeActivityAvailability {
  readonly activityType: PrototypeActivityType;
  readonly available: boolean;
  readonly unavailableReason: string | null;
}

export interface PrototypeActivityQuestion {
  readonly key: string;
  readonly text: string;
  readonly eligible: boolean;
}

export type PrototypeVocabTextKind = 'word' | 'phrase' | 'sentence';

export interface PrototypeVocabReference {
  readonly key: string;
  readonly text: string;
  readonly textKind: PrototypeVocabTextKind;
}

export interface PrototypeScenario {
  readonly meta: PrototypeFixtureMeta;
  readonly slug: string;
  readonly unitSlug: string;
  readonly title: string;
  readonly summary: string | null;
  readonly context: string;
  readonly status: PrototypeContentStatus;
  readonly activities: PrototypeActivityAvailability[];
  readonly questions: PrototypeActivityQuestion[];
  readonly vocabReferences: PrototypeVocabReference[];
}

export interface PrototypeSession {
  readonly meta: PrototypeFixtureMeta;
  readonly slug: string;
  readonly canonicalSlug: string;
  readonly ownerSlug: string;
  readonly unitSlug: string;
  readonly scenarioSlug: string;
  readonly unitTitle: string;
  readonly scenarioTitle: string;
  readonly activityType: PrototypeActivityType;
  readonly interactionStatus: PrototypeSessionStatus['interactionStatus'];
  readonly endReason: PrototypeSessionStatus['endReason'];
  readonly assessmentStatus: PrototypeSessionStatus['assessmentStatus'];
  readonly feedbackStatus: PrototypeSessionStatus['feedbackStatus'];
  readonly stateRevision: string;
  readonly startedAt: string | null;
  readonly endedAt: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly pollAfterMs: number | null;
  readonly finalScore: string | null;
}

export interface PrototypeResult {
  readonly meta: PrototypeFixtureMeta;
  readonly sessionSlug: string;
  readonly summary: PrototypeSessionSummary;
  readonly versions: PrototypeVersionPins;
  readonly assessment: PrototypeAssessment | null;
  readonly speechMetrics: PrototypeSpeechEvidence[];
  readonly activityQuestions: PrototypeHistoricalQuestion[];
  readonly vocabItems: PrototypeHistoricalVocabItem[];
  readonly provenance: PrototypeResultProvenance | null;
  readonly studentSlug: string;
  readonly studentCanonicalSlug: PrototypeUserSlug;
  readonly studentName: string;
  readonly illustrativeNote: string | null;
}

export interface PrototypeUser {
  readonly meta: PrototypeFixtureMeta;
  readonly slug: string;
  readonly canonicalSlug: PrototypeUserSlug;
  readonly name: string;
  readonly email: string;
  readonly role: Schemas['Profile']['role'];
  readonly status: Schemas['Profile']['status'];
  readonly preferredLocale: Schemas['Profile']['preferredLocale'];
  readonly preferredTheme: Schemas['Profile']['preferredTheme'];
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface PrototypeStatistics {
  readonly meta: PrototypeFixtureMeta;
  readonly overall: PrototypeStatisticsView;
  readonly byActivity: Readonly<
    Record<PrototypeActivityType, PrototypeStatisticsView>
  >;
  readonly pendingSample: PrototypeStatisticsView;
  readonly staleSample: PrototypeStatisticsView;
}

export interface PrototypePracticeState {
  readonly sessionSlug: string;
  readonly scenarioSlug: string;
  readonly activityType: PrototypeActivityType;
  readonly questionKeys: readonly string[];
  readonly playedPositions: readonly number[];
  readonly acceptedPositions: readonly number[];
  readonly currentPosition: number | null;
}

export interface PrototypeConversationDialogueLine {
  readonly speaker: 'student' | 'guest';
  readonly text: string;
}

export interface PrototypeConversationRule {
  readonly key: string;
  readonly text: string;
}

export interface PrototypeSimulationFact {
  readonly key: string;
  readonly description: string;
  readonly value: string;
}

export interface PrototypeConversationConfig {
  readonly initiator: 'student' | 'ai';
  readonly studentRole: string;
  readonly guestProfile: {
    readonly name: string;
    readonly brief: string | null;
    readonly personality: readonly string[];
    readonly preferences: readonly string[];
    readonly requirements: readonly string[];
  };
  readonly referenceDialogues: readonly PrototypeConversationDialogueLine[];
  readonly meaning: string | null;
  readonly rules: readonly PrototypeConversationRule[];
  readonly simulationFacts: readonly PrototypeSimulationFact[];
  readonly inactivityLimitMs: string | null;
  readonly maxDurationMs: string | null;
}

export interface PrototypeActivityConfig {
  readonly replayLimit: number | null;
  readonly showQuestionText: boolean | null;
  readonly maxAnswerDurationMs: string | null;
  readonly maxAnswerSubmissions: number | null;
}

export interface PrototypeVocabConfig {
  readonly itemCount: number | null;
  readonly minimumScore: string | null;
  readonly maxAcademicAttempts: number | null;
  readonly referenceAudioEnabled: boolean | null;
  readonly referenceAudioReplayLimit: number | null;
}

export type PrototypeAudioPreviewStatus =
  'not_generated' | 'pending' | 'ready' | 'failed';

export interface PrototypeLecturerQuestionDetail {
  readonly referenceAnswer: string | null;
  readonly expectedPoints: readonly string[];
  readonly audioStatus: PrototypeAudioPreviewStatus;
}

export interface PrototypeLecturerVocabDetail {
  readonly eligible: boolean;
  readonly audioStatus: PrototypeAudioPreviewStatus;
}

/**
 * Lecturer-only scenario configuration and answer references.
 * Kept isolated from Student public projections so reference answers,
 * guest rules, and internal notes never enter Student DTOs.
 */
export interface PrototypeLecturerScenarioConfig {
  readonly objectives: readonly PrototypeObjective[];
  readonly notes: PrototypeMaterial | null;
  readonly conversation: PrototypeConversationConfig;
  readonly activityConfig: PrototypeActivityConfig;
  readonly questionDetails: Readonly<
    Record<string, PrototypeLecturerQuestionDetail>
  >;
  readonly vocabConfig: PrototypeVocabConfig;
  readonly vocabDetails: Readonly<Record<string, PrototypeLecturerVocabDetail>>;
}

export interface PrototypeReadinessIssue {
  readonly code:
    | 'missing_title'
    | 'missing_material'
    | 'missing_context'
    | 'no_objectives'
    | 'no_scenarios'
    | 'no_published_scenarios'
    | 'insufficient_questions'
    | 'no_eligible_vocab';
  readonly path: string;
  readonly blocking: boolean;
}

export interface PrototypeReadinessReport {
  readonly ready: boolean;
  readonly issues: readonly PrototypeReadinessIssue[];
}

export interface PrototypeScenarioReadinessReport extends PrototypeReadinessReport {
  readonly eligibleQuestionCount: number;
  readonly eligibleVocabCount: number;
  readonly activities: readonly {
    readonly activityType: PrototypeActivityType;
    readonly enabled: boolean;
    readonly ready: boolean;
    readonly issues: readonly PrototypeReadinessIssue[];
  }[];
}

export interface PrototypeState {
  readonly activeUserSlug: string | null;
  readonly units: readonly PrototypeUnit[];
  readonly scenarios: readonly PrototypeScenario[];
  readonly sessions: readonly PrototypeSession[];
  readonly results: readonly PrototypeResult[];
  readonly users: readonly PrototypeUser[];
  readonly statistics: PrototypeStatistics;
  readonly practice: PrototypePracticeState | null;
  readonly lecturerScenarioConfigs?: Readonly<
    Record<string, PrototypeLecturerScenarioConfig>
  >;
}

export type PrototypeActionFailure =
  | 'account_required'
  | 'scenario_not_found'
  | 'scenario_not_published'
  | 'activity_unavailable'
  | 'insufficient_questions'
  | 'session_not_found'
  | 'result_not_found'
  | 'unit_not_found'
  | 'user_not_found'
  | 'slug_in_use'
  | 'invalid_slug'
  | 'invalid_transition';

export interface PrototypeActionResult {
  readonly ok: boolean;
  readonly reason?: PrototypeActionFailure;
  readonly sessionSlug?: string;
  readonly questionCount?: number;
}

export interface PrototypeStartResult {
  readonly ok: boolean;
  readonly reason?: PrototypeActionFailure;
  readonly sessionSlug?: string;
  readonly questionCount?: number;
}

export interface PrototypePracticeStartInput {
  readonly scenarioSlug: string;
  readonly activityType: PrototypeActivityType;
}

export interface PrototypeUnitDraftInput {
  readonly slug: string;
  readonly title: string;
  readonly summary?: string | null;
  readonly objectives?: PrototypeObjective[];
  readonly material?: PrototypeMaterial;
}

export interface PrototypeUnitDraftPatch {
  readonly title?: string;
  readonly summary?: string | null;
  readonly objectives?: PrototypeObjective[];
  readonly material?: PrototypeMaterial;
}

export interface PrototypeScenarioDraftInput {
  readonly slug: string;
  readonly unitSlug: string;
  readonly title: string;
  readonly summary?: string | null;
  readonly context?: string;
  readonly objectives?: PrototypeObjective[];
  /** Lecturer-owned seed; keeps the config template out of Student chunks. */
  readonly configuration: PrototypeLecturerScenarioConfig;
}

export interface PrototypeScenarioDraftPatch {
  readonly title?: string;
  readonly summary?: string | null;
  readonly context?: string;
  readonly activities?: PrototypeActivityAvailability[];
  readonly questions?: PrototypeActivityQuestion[];
  readonly vocabReferences?: PrototypeVocabReference[];
}

export interface PrototypeLecturerScenarioConfigPatch {
  readonly objectives?: readonly PrototypeObjective[];
  readonly notes?: PrototypeMaterial | null;
  readonly conversation?: Partial<PrototypeConversationConfig>;
  readonly questionDetails?: Readonly<
    Record<string, PrototypeLecturerQuestionDetail>
  >;
  readonly vocabDetails?: Readonly<
    Record<string, PrototypeLecturerVocabDetail>
  >;
}

export interface PrototypeSessionStatusPatch {
  readonly interactionStatus?: PrototypeSessionStatus['interactionStatus'];
  readonly endReason?: PrototypeSessionStatus['endReason'];
  readonly assessmentStatus?: PrototypeSessionStatus['assessmentStatus'];
  readonly feedbackStatus?: PrototypeSessionStatus['feedbackStatus'];
  readonly finalScore?: string | null;
}

export interface PrototypeActions {
  reset(): void;
  signOut(): void;
  switchUser(userSlug: string): PrototypeActionResult;
  createUnitDraft(input: PrototypeUnitDraftInput): PrototypeActionResult;
  updateUnitDraft(
    unitSlug: string,
    patch: PrototypeUnitDraftPatch,
  ): PrototypeActionResult;
  setUnitStatus(
    unitSlug: string,
    status: PrototypeContentStatus,
  ): PrototypeActionResult;
  deleteUnitDraft(unitSlug: string): PrototypeActionResult;
  createScenarioDraft(
    input: PrototypeScenarioDraftInput,
  ): PrototypeActionResult;
  updateScenarioDraft(
    scenarioSlug: string,
    patch: PrototypeScenarioDraftPatch,
  ): PrototypeActionResult;
  setScenarioStatus(
    scenarioSlug: string,
    status: PrototypeContentStatus,
  ): PrototypeActionResult;
  deleteScenarioDraft(scenarioSlug: string): PrototypeActionResult;
  updateLecturerScenarioConfig(
    scenarioSlug: string,
    patch: PrototypeLecturerScenarioConfigPatch,
  ): PrototypeActionResult;
  setScenarioActivityAvailability(
    scenarioSlug: string,
    activityType: PrototypeActivityType,
    available: boolean,
  ): PrototypeActionResult;
  startPractice(input: PrototypePracticeStartInput): PrototypeStartResult;
  recordQuestionPlayed(position: number): PrototypeActionResult;
  submitQuestion(position: number): PrototypeActionResult;
  finishPractice(): PrototypeActionResult;
  cancelPractice(): PrototypeActionResult;
  retryPractice(sessionSlug: string): PrototypeStartResult;
  updateSessionStatus(
    sessionSlug: string,
    patch: PrototypeSessionStatusPatch,
  ): PrototypeActionResult;
  updateUserStatus(
    userSlug: string,
    status: Schemas['Profile']['status'],
  ): PrototypeActionResult;
  updateResultStatus(
    sessionSlug: string,
    assessmentStatus: PrototypeAssessmentStatus,
  ): PrototypeActionResult;
}
