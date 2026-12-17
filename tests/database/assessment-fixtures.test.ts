import { describe, expect, test } from 'bun:test';
import { syntheticConversationRatings } from '../../scripts/database/seed-assessments';
import {
  computeConversationScore,
  type RubricCriterionSpec,
} from '../../src/features/conversation/scoring';

const criteria: RubricCriterionSpec[] = [
  ['coherence', 15],
  ['fluency', 20],
  ['pronunciation', 15],
  ['grammar', 15],
  ['vocabulary', 15],
  ['interaction', 20],
].map(([criterionKey, weight], index) => ({
  id: `0195b6f0-7c1a-7000-8000-${String(index + 11).padStart(12, '0')}`,
  criterionKey: String(criterionKey),
  required: true,
  ratingMin: '1',
  ratingMax: '6',
  ratingStep: '1',
  weight: String(weight),
}));

describe('synthetic Conversation score fixtures', () => {
  test('derive deterministic final scores and CEFR through the production scorer', () => {
    const levels = new Set<string>();
    for (let index = 0; index < 6; index += 1) {
      const ratings = syntheticConversationRatings(index);
      expect(ratings).toEqual(syntheticConversationRatings(index));
      const result = computeConversationScore(
        criteria,
        criteria.map((criterion, criterionIndex) => ({
          criterionKey: criterion.criterionKey,
          evidenceStatus: 'rated',
          rating: ratings[criterionIndex]!,
          feedback: '[SYNTHETIC] fixture feedback',
          supportingReferences: ['synthetic:conversation-timeline:1'],
        })),
      );
      expect(result.status).toBe('completed');
      if (result.status === 'completed') levels.add(result.cefrLevel);
    }
    expect([...levels].sort()).toEqual(['A1', 'A2', 'B1', 'B2', 'C1', 'C2']);
  });
});
