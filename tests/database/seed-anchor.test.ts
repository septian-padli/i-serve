import { describe, expect, test } from 'bun:test';
import { buildPracticeFixtures } from '../../scripts/database/fixtures/practice-sessions';
import {
  reconcileSeedAnchorCandidates,
  seedAccountCreatedAt,
  seedAnchorFromAccountCreatedAt,
  seedAnchorFromPracticeRow,
} from '../../scripts/database/seed-anchor';

const anchorAt = new Date('2026-12-17T03:45:00.123Z');
describe('full seed anchor recovery', () => {
  test('fresh resolution has no historical candidate and account dates precede all practice', () => {
    expect(reconcileSeedAnchorCandidates({ candidates: [] })).toBeNull();
    const earliest = buildPracticeFixtures(anchorAt)[0]!.createdAt;
    for (let index = 0; index < 28; index += 1) {
      const createdAt = seedAccountCreatedAt(anchorAt, index);
      expect(createdAt < earliest).toBe(true);
      expect(seedAnchorFromAccountCreatedAt(createdAt, index)).toEqual(
        anchorAt,
      );
    }
  });
  test('partial account and practice history recover exactly one original anchor', () => {
    const row = buildPracticeFixtures(anchorAt)[137]!;
    const candidates = [
      {
        source: 'one account',
        anchorAt: seedAnchorFromAccountCreatedAt(
          seedAccountCreatedAt(anchorAt, 7),
          7,
        ),
      },
      { source: 'one practice', anchorAt: seedAnchorFromPracticeRow(row) },
    ];
    expect(reconcileSeedAnchorCandidates({ candidates })).toEqual(anchorAt);
    expect(
      reconcileSeedAnchorCandidates({
        candidates,
        override: { source: 'test', anchorAt },
      }),
    ).toEqual(anchorAt);
    expect(() =>
      reconcileSeedAnchorCandidates({
        candidates,
        override: {
          source: 'later run',
          anchorAt: new Date(anchorAt.getTime() + 1000),
        },
      }),
    ).toThrow('anchor conflict');
    expect(() =>
      reconcileSeedAnchorCandidates({
        candidates: [
          ...candidates,
          { source: 'corrupted', anchorAt: new Date(0) },
        ],
      }),
    ).toThrow('recovery conflict');
  });
});
