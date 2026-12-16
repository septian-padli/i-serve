import { describe, expect, test } from 'bun:test';
import {
  assertPracticeFixtureCompatibility,
  buildPracticeFixtures,
  PRACTICE_OUTCOMES,
} from '../../scripts/database/fixtures/practice-sessions';

const SEED_DATASET_ANCHOR = new Date('2026-12-16T12:00:00.000Z');

describe('full local practice fixture schedule', () => {
  test('accepts supported synthetic lifecycle and rejects duplicate identities', () => {
    const fixtures = buildPracticeFixtures(SEED_DATASET_ANCHOR);
    expect(() => assertPracticeFixtureCompatibility(fixtures)).not.toThrow();
    fixtures[1] = { ...fixtures[0]! };
    expect(() => assertPracticeFixtureCompatibility(fixtures)).toThrow();
  });

  test('is deterministic and matches the approved distribution', () => {
    const first = buildPracticeFixtures(SEED_DATASET_ANCHOR);
    const second = buildPracticeFixtures(SEED_DATASET_ANCHOR);
    expect(first).toEqual(second);
    expect(first).toHaveLength(300);

    for (const activity of ['conversation', 'activity', 'vocab_focus']) {
      const rows = first.filter((fixture) => fixture.activityType === activity);
      expect(rows).toHaveLength(100);
      for (const outcome of PRACTICE_OUTCOMES) {
        expect(
          rows.filter((fixture) => fixture.outcome === outcome),
        ).toHaveLength(
          outcome === 'completed_scored'
            ? 70
            : outcome === 'completed_withheld'
              ? 5
              : outcome === 'cancelled'
                ? 5
                : outcome === 'in_progress'
                  ? 4
                  : 8,
        );
      }
      expect(new Set(rows.map((fixture) => fixture.creationKey)).size).toBe(
        100,
      );
    }

    expect(
      Math.min(...first.map((fixture) => fixture.createdAt.getTime())),
    ).toBe(SEED_DATASET_ANCHOR.getTime() - 90 * 24 * 60 * 60 * 1000);
    expect(
      Math.max(...first.map((fixture) => fixture.createdAt.getTime())),
    ).toBeLessThan(SEED_DATASET_ANCHOR.getTime());
    for (let index = 0; index < 100; index += 1) {
      const byActivity = first.filter((fixture) => fixture.index === index);
      expect(byActivity[0]!.createdAt.getTime()).toBeLessThan(
        byActivity[1]!.createdAt.getTime(),
      );
      expect(byActivity[1]!.createdAt.getTime()).toBeLessThan(
        byActivity[2]!.createdAt.getTime(),
      );
    }
    const activeStudentIndices = first
      .filter((fixture) => fixture.outcome === 'in_progress')
      .map((fixture) => fixture.studentIndex);
    expect(new Set(activeStudentIndices).size).toBe(12);
    expect(activeStudentIndices).not.toContain(0);
  });
});
