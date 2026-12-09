import { describe, expect, test } from 'bun:test';
import { PROTOTYPE_FIXTURES, PROTOTYPE_SLUGS } from './fixtures';

describe('prototype fixture slugs', () => {
  test('exposes the stable unit, scenario, session and user slugs', () => {
    expect(PROTOTYPE_FIXTURES.units.map((unit) => unit.slug)).toEqual([
      'telephone-courtesy',
      'menu-talk',
    ]);
    expect(
      PROTOTYPE_FIXTURES.scenarios.map((scenario) => scenario.slug),
    ).toEqual([
      'reservation-call',
      'menu-explanation',
      'order-taking',
      'room-service',
    ]);
    expect(PROTOTYPE_FIXTURES.users.map((user) => user.slug)).toEqual([
      'usr-demo-student',
      'usr-demo-student-2',
    ]);
    expect(PROTOTYPE_FIXTURES.sessions).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ slug: 'sess-demo-conversation' }),
        expect.objectContaining({ slug: 'sess-demo-activity' }),
        expect.objectContaining({ slug: 'sess-demo-vocab' }),
        expect.objectContaining({ slug: 'sess-demo-pending' }),
      ]),
    );
  });

  test('keeps invalid slugs outside every fixture family', () => {
    const allSlugs = [
      ...PROTOTYPE_FIXTURES.units.map((unit) => unit.slug),
      ...PROTOTYPE_FIXTURES.scenarios.map((scenario) => scenario.slug),
      ...PROTOTYPE_FIXTURES.sessions.map((session) => session.slug),
      ...PROTOTYPE_FIXTURES.users.map((user) => user.slug),
    ];
    for (const invalid of Object.values(PROTOTYPE_SLUGS.invalid)) {
      expect(allSlugs).not.toContain(invalid);
    }
  });

  test('canonical user identifiers satisfy the contract UserSlug pattern', () => {
    for (const user of PROTOTYPE_FIXTURES.users) {
      expect(user.canonicalSlug).toMatch(/^usr-[A-Za-z0-9_-]{22,}$/);
    }
  });
});

describe('synthetic fixture coverage', () => {
  test('contains published, draft and disabled scenario variants', () => {
    const statuses = PROTOTYPE_FIXTURES.scenarios.map(
      (scenario) => scenario.status,
    );
    expect(statuses).toEqual(
      expect.arrayContaining(['published', 'draft', 'disabled']),
    );
  });

  test('keeps activity availability independent per scenario', () => {
    const reservation = PROTOTYPE_FIXTURES.scenarios.find(
      (scenario) => scenario.slug === PROTOTYPE_SLUGS.scenarios.reservationCall,
    );
    const order = PROTOTYPE_FIXTURES.scenarios.find(
      (scenario) => scenario.slug === PROTOTYPE_SLUGS.scenarios.orderTaking,
    );
    expect(reservation?.activities).toEqual([
      {
        activityType: 'conversation',
        available: true,
        unavailableReason: null,
      },
      { activityType: 'activity', available: true, unavailableReason: null },
      {
        activityType: 'vocab_focus',
        available: false,
        unavailableReason: expect.any(String),
      },
    ]);
    expect(order?.activities).toEqual([
      {
        activityType: 'conversation',
        available: true,
        unavailableReason: null,
      },
      {
        activityType: 'activity',
        available: false,
        unavailableReason: expect.any(String),
      },
      { activityType: 'vocab_focus', available: true, unavailableReason: null },
    ]);
  });

  test('covers pending, withheld, failed, cancelled and completed sessions', () => {
    const interactions = PROTOTYPE_FIXTURES.sessions.map(
      (session) => session.interactionStatus,
    );
    const assessments = PROTOTYPE_FIXTURES.sessions.map(
      (session) => session.assessmentStatus,
    );
    expect(interactions).toEqual(
      expect.arrayContaining(['finished', 'failed', 'cancelled']),
    );
    expect(assessments).toEqual(
      expect.arrayContaining(['pending', 'withheld', 'failed', 'completed']),
    );
  });

  test('keeps null scores distinct from a real zero score', () => {
    const zero = PROTOTYPE_FIXTURES.sessions.find(
      (session) => session.slug === PROTOTYPE_SLUGS.sessions.zero,
    );
    const pending = PROTOTYPE_FIXTURES.sessions.find(
      (session) => session.slug === PROTOTYPE_SLUGS.sessions.pending,
    );
    const cancelled = PROTOTYPE_FIXTURES.sessions.find(
      (session) => session.slug === PROTOTYPE_SLUGS.sessions.cancelled,
    );
    expect(zero?.finalScore).toBe('0');
    expect(pending?.finalScore).toBeNull();
    expect(cancelled?.finalScore).toBeNull();
  });

  test('stores exactly five eligible activity questions for the published call', () => {
    const reservation = PROTOTYPE_FIXTURES.scenarios.find(
      (scenario) => scenario.slug === PROTOTYPE_SLUGS.scenarios.reservationCall,
    );
    const eligible = reservation?.questions.filter(
      (question) => question.eligible,
    );
    expect(eligible).toHaveLength(5);
    expect(new Set(eligible?.map((question) => question.key)).size).toBe(5);
  });

  test('provides a reachable published vocab_focus fixture with reference texts', () => {
    const explanation = PROTOTYPE_FIXTURES.scenarios.find(
      (scenario) => scenario.slug === PROTOTYPE_SLUGS.scenarios.menuExplanation,
    );
    expect(explanation?.status).toBe('published');
    expect(
      explanation?.activities.find((a) => a.activityType === 'vocab_focus')
        ?.available,
    ).toBe(true);
    expect(explanation?.vocabReferences.length).toBeGreaterThanOrEqual(3);
  });
});
