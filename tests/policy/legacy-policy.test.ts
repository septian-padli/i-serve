import { describe, expect, test } from 'bun:test';
import { sessionCreateSchema } from '../../src/contracts/dto';
import {
  evaluateEvidencePolicy,
  type EvidencePolicyInput,
} from '../../src/features/policy/evidence-policy';
import { createConversationSession } from '../../src/features/conversation/session-lifecycle';
import { createActivitySession } from '../../src/features/activity/activity-lifecycle';
import { createVocabSession } from '../../src/features/vocab-focus/vocab-lifecycle';

const UNKNOWN = { status: 'unknown', synthetic: false } as const;

function untouchableDb(): { db: never; touched: () => boolean } {
  let touched = false;
  const db = new Proxy(
    {},
    {
      get() {
        touched = true;
        throw new Error('database must not be touched for forged payload');
      },
    },
  ) as never;
  return { db, touched: () => touched };
}

function legacyInput(
  overrides: Partial<EvidencePolicyInput> = {},
): EvidencePolicyInput {
  return {
    provenance: UNKNOWN,
    sessionSynthetic: false,
    rubricApproved: true,
    privacyApproved: true,
    consent: { state: 'missing', recorded: false },
    providers: [],
    assessmentStatus: 'pending',
    ...overrides,
  };
}

describe('session creation binding', () => {
  test('strict session creation schema rejects forged provenance, synthetic and version fields', () => {
    const base = {
      unitSlug: 'unit-example',
      scenarioSlug: 'scenario-example',
      activityType: 'conversation',
    };
    expect(sessionCreateSchema.safeParse(base).success).toBe(true);
    for (const forged of [
      { synthetic: true },
      { provenanceStatus: 'authorized' },
      { provenance: { status: 'authorized' } },
      { rubricVersionId: crypto.randomUUID() },
      { aiConfigurationVersionId: crypto.randomUUID() },
      { activityConfigurationVersionId: crypto.randomUUID() },
      { studentId: crypto.randomUUID() },
    ]) {
      const parsed = sessionCreateSchema.safeParse({ ...base, ...forged });
      expect(parsed.success).toBe(false);
    }
  });

  test('lifecycle creation rejects forged client fields before touching the database', async () => {
    const creationKey = 'forged-payload-key-0001';
    const cases = [
      {
        run: (db: never) =>
          createConversationSession(db, {
            studentId: crypto.randomUUID(),
            creationKey,
            rawBody: {
              unitSlug: 'unit-example',
              scenarioSlug: 'scenario-example',
              activityType: 'conversation',
              synthetic: true,
            },
          }),
      },
      {
        run: (db: never) =>
          createActivitySession(db, {
            studentId: crypto.randomUUID(),
            creationKey,
            rawBody: {
              unitSlug: 'unit-example',
              scenarioSlug: 'scenario-example',
              activityType: 'activity',
              synthetic: true,
            },
          }),
      },
      {
        run: (db: never) =>
          createVocabSession(db, {
            studentId: crypto.randomUUID(),
            creationKey,
            rawBody: {
              unitSlug: 'unit-example',
              scenarioSlug: 'scenario-example',
              activityType: 'vocab_focus',
              synthetic: true,
            },
          }),
      },
    ];

    for (const entry of cases) {
      const { db, touched } = untouchableDb();
      const outcome = await entry.run(db);
      expect(outcome.ok).toBe(false);
      if (!outcome.ok) {
        expect(outcome.failure.status).toBe(422);
        expect(outcome.failure.code).toBe('VALIDATION_FAILED');
      }
      expect(touched()).toBe(false);
    }
  });
});

describe('legacy replay decision table', () => {
  test('non-synthetic legacy record with no consent or provider usage stays excluded for review', () => {
    const decision = evaluateEvidencePolicy(legacyInput());
    expect(decision.origin).toBe('legacy_unknown');
    expect(decision.processing).toEqual({
      allowed: false,
      withholdReason: 'consent_required',
    });
    expect(decision.reporting).toEqual({
      scope: 'excluded',
      eligible: false,
      requiresReview: true,
      reason: 'consent_required',
    });
    expect(decision.result.scoreReleasable).toBe(false);
    expect(decision.export.qaPreviewEligible).toBe(false);
    expect(decision.export.researchEligible).toBe(false);
  });

  test('synthetic legacy record without provenance remains internal QA for review and is not research eligible', () => {
    const decision = evaluateEvidencePolicy(
      legacyInput({ sessionSynthetic: true, assessmentStatus: 'completed' }),
    );
    expect(decision.origin).toBe('legacy_unknown');
    expect(decision.processing.allowed).toBe(true);
    expect(decision.reporting).toEqual({
      scope: 'internal_qa',
      eligible: true,
      requiresReview: true,
      reason: 'legacy_review_required',
    });
    expect(decision.result.scoreReleasable).toBe(true);
    expect(decision.export.qaPreviewEligible).toBe(true);
    expect(decision.export.researchEligible).toBe(false);
  });
});
