import { describe, expect, test } from 'bun:test';
import type { VocabConfig } from '@/contracts/dto';
import {
  isVocabSettingsDirty,
  toVocabSettingsDraft,
  validateVocabSettings,
} from './vocab-settings';

const base: VocabConfig = {
  itemCount: null,
  minimumScore: null,
  maxAcademicAttempts: null,
  selectionPolicy: { policyKey: 'random-unused-first' },
  progressionPolicy: { policyKey: 'retry-until-limit' },
  referenceAudioEnabled: null,
  referenceAudioReplayLimit: null,
};

describe('Lecturer Vocab settings', () => {
  test('preserves null values and policies when saving unchanged fields', () => {
    const draft = toVocabSettingsDraft(base);
    expect(draft.itemCount).toBe('');
    expect(draft.referenceAudioEnabled).toBe('unset');
    const result = validateVocabSettings(draft, base);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.configuration).toEqual(base);
  });

  test('converts editable values without inventing academic defaults', () => {
    const draft = {
      itemCount: '3',
      minimumScore: '82.5',
      maxAcademicAttempts: '2',
      referenceAudioEnabled: 'required' as const,
      referenceAudioReplayLimit: '1',
    };
    const result = validateVocabSettings(draft, base);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.configuration).toEqual({
      ...base,
      itemCount: 3,
      minimumScore: '82.5',
      maxAcademicAttempts: 2,
      referenceAudioEnabled: true,
      referenceAudioReplayLimit: 1,
    });
  });

  test('rejects invalid ranges and formats', () => {
    const result = validateVocabSettings(
      {
        itemCount: '0',
        minimumScore: '101',
        maxAcademicAttempts: '-1',
        referenceAudioEnabled: 'required',
        referenceAudioReplayLimit: '-1',
      },
      base,
    );
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.errors.itemCount).toBe('positive_integer');
    expect(result.errors.minimumScore).toBe('score_range');
    expect(result.errors.maxAcademicAttempts).toBe('positive_integer');
    expect(result.errors.referenceAudioReplayLimit).toBe(
      'non_negative_integer',
    );
  });

  test('tracks edits against the pinned draft', () => {
    const initial = toVocabSettingsDraft(base);
    expect(isVocabSettingsDirty(initial, initial)).toBe(false);
    expect(isVocabSettingsDirty({ ...initial, itemCount: '4' }, initial)).toBe(
      true,
    );
  });
});
