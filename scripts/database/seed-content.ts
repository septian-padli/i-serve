import type { Fact, Material, SimulationEvent } from '../../src/contracts/dto';
import { UNIT_FIVE } from './fixtures/unit-05-handling-complaint';
import { UNIT_TWO } from './fixtures/unit-02-taking-order';

/**
 * Development content fixtures for the local seed.
 *
 * This module owns the shared fixture contract and the Unit registry; each
 * Unit's authored content lives in its own module under `./fixtures/`.
 *
 * Structure mirrors the physical learning-content hierarchy so that the seed
 * exercises the real database contracts instead of placeholder rows:
 *
 *   Unit (identity) -> sealed, published Unit version (rich text + objectives)
 *     Scenario (identity) -> sealed, published Scenario version (public context + facts)
 *       Conversation configuration   -> sealed + published (playable end-to-end)
 *       Vocab Focus configuration    -> unsealed draft (reference pools only)
 *       AI Activity configuration    -> unsealed draft (question bank without audio)
 *
 * Why this shape:
 * - A Unit is only visible to Students when a published Unit version exists and
 *   at least one Scenario has an enabled, published activity. Seeding only a
 *   draft (the previous seeder) produced an empty catalog.
 * - `scenario_versions.context` separates the public student-facing context
 *   (`publicContext`) from authored simulation facts, so the catalog can redact
 *   private values while the Conversation runtime reads the facts.
 * - Conversation configurations carry a guest persona, grounded reference
 *   dialogue, simulation facts, event outcomes and objective rules. They are a
 *   grounding script, not a rigid conversation script.
 * - AI Activity publication requires five eligible questions *with reviewed
 *   TTS audio* (database trigger). Mock TTS bytes live in the dev server's
 *   in-memory store, so a seeded "ready" asset would be unplayable after any
 *   restart. These fixtures therefore seed an honest unsealed draft: the
 *   question bank is real, and a Lecturer generates audio through the UI to
 *   satisfy the publication gate.
 * - Vocab Focus keeps every academic parameter NULL because `O-01`/`O-02`
 *   (approved item counts, thresholds, attempt limits) and `O-05` (retry/
 *   scoring policy) are still open. Because DATABASE.md §03 blocks publication
 *   while those policies are missing, the authored reference pools are seeded
 *   as drafts: a Lecturer publishes them only after approval. NULL never means
 *   "unlimited" or "invented".
 *
 * Every unit title keeps the `[SYNTHETIC]` marker required by
 * `assertConversationCreationAllowed`: until `O-03`/`O-07` approvals exist, the
 * session gate admits only explicitly labeled development fixtures. Removing
 * the marker silently blocks every student session started from seeded content.
 *
 * The academic content of both Units is transcribed from the client-supplied
 * source documents (see `docs/feature/learning-content/seed-content/`); it is
 * source-faithful but not researcher-approved, and every derived or proposed
 * value is labelled as such in the fixture that owns it.
 */

export interface SeedObjective {
  key: string;
  text: string;
}

export type SeedFact = Fact;

export interface SeedDialogueLine {
  speaker: 'student' | 'guest';
  text: string;
}

export interface SeedConversation {
  initiator: 'student' | 'ai';
  guestProfile: {
    name: string;
    personality: string[];
    preferences: string[];
    requirements: string[];
    brief: string | null;
  };
  studentRole: string;
  meaning: string | null;
  referenceDialogues: SeedDialogueLine[];
  rules: Array<{ key: string; text: string }>;
  simulationFacts: SeedFact[];
  simulationEvents: SimulationEvent[];
  adaptivePrompts: Array<{
    triggerKey: string;
    utterance: string;
    competence: string;
  }>;
  objectiveRules: Array<{
    objectiveKey: string;
    rule: string;
    required: boolean;
    closing?: boolean;
    verifiedFactKeys?: string[];
  }>;
  expectedOutcome: { kind: string; requirements: string[] } | null;
}

/** The subset of a question that `activity_questions` can persist today. */
export interface SeedQuestion {
  questionText: string;
  referenceAnswer: string | null;
  expectedPoints: string[];
}

/**
 * Catch the Point source item.
 *
 * `sourceKey` is the stable academic identifier from the question bank (for
 * example `U2-C1-01`). It is **not** the database identity: persisted rows still
 * receive a UUIDv7 `questionKey`. `questionType` and `sourceKey` are persisted on
 * `activity_questions`; `maxPoints` stays fixture metadata because the API
 * derives it from the category (case study 2, everything else 1).
 */
export interface AcademicSeedQuestion extends SeedQuestion {
  sourceKey: string;
  questionType:
    'true_false' | 'short_answer' | 'sentence_completion' | 'case_study';
  maxPoints: 1 | 2;
}

export interface SeedVocabReference {
  referenceText: string;
  textKind: 'word' | 'phrase' | 'sentence';
}

/** Unit-level vocabulary item; `meaningInIndonesian` is NULL when unsupplied. */
export interface SeedVocabularyItem {
  english: string;
  meaningInIndonesian: string | null;
}

export interface SeedScenario {
  slug: string;
  title: string;
  summary: string;
  objectives: SeedObjective[];
  context: {
    setting: string;
    studentRole: string;
    brief: string;
    facts: SeedFact[];
    notes: string;
  };
  /**
   * Source difficulty metadata. Fixture-only: `scenarios` has no column for it,
   * and a suggested level/duration must never become a CEFR classification or
   * an enforced runtime limit.
   */
  sourceMetadata?: {
    suggestedLevel: string;
    suggestedDuration: string;
  };
  materials?: Material;
  conversation?: SeedConversation;
  activity?: { questions: AcademicSeedQuestion[] };
  vocabFocus?: { references: SeedVocabReference[] };
}

export interface SeedUnit {
  slug: string;
  title: string;
  summary: string;
  objectives: SeedObjective[];
  materials: Material;
  scenarios: SeedScenario[];
}

export const SEED_UNITS: readonly SeedUnit[] = [UNIT_TWO, UNIT_FIVE];
