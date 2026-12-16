import type { VocabConfig } from '@/contracts/dto';

export interface VocabSettingsDraft {
  itemCount: string;
  minimumScore: string;
  maxAcademicAttempts: string;
  referenceAudioEnabled: 'unset' | 'required' | 'disabled';
  referenceAudioReplayLimit: string;
}

export type VocabSettingsValidation =
  | { ok: true; configuration: VocabConfig }
  | { ok: false; errors: Partial<Record<keyof VocabSettingsDraft, string>> };

const POSITIVE_INT = /^[1-9][0-9]*$/;
const NON_NEGATIVE_INT = /^(0|[1-9][0-9]*)$/;
const DECIMAL = /^(?:0|[1-9][0-9]*)(?:\.[0-9]+)?$/;

export function toVocabSettingsDraft(config: VocabConfig): VocabSettingsDraft {
  return {
    itemCount: config.itemCount === null ? '' : String(config.itemCount),
    minimumScore: config.minimumScore ?? '',
    maxAcademicAttempts:
      config.maxAcademicAttempts === null
        ? ''
        : String(config.maxAcademicAttempts),
    referenceAudioEnabled:
      config.referenceAudioEnabled === null
        ? 'unset'
        : config.referenceAudioEnabled
          ? 'required'
          : 'disabled',
    referenceAudioReplayLimit:
      config.referenceAudioReplayLimit === null
        ? ''
        : String(config.referenceAudioReplayLimit),
  };
}

export function validateVocabSettings(
  draft: VocabSettingsDraft,
  base: VocabConfig,
): VocabSettingsValidation {
  const errors: Partial<Record<keyof VocabSettingsDraft, string>> = {};
  const itemCount = draft.itemCount.trim();
  const minimumScore = draft.minimumScore.trim();
  const maxAttempts = draft.maxAcademicAttempts.trim();
  const replayLimit = draft.referenceAudioReplayLimit.trim();

  if (itemCount !== '' && !POSITIVE_INT.test(itemCount)) {
    errors.itemCount = 'positive_integer';
  }
  if (minimumScore !== '') {
    const numeric = Number(minimumScore);
    if (
      !DECIMAL.test(minimumScore) ||
      !Number.isFinite(numeric) ||
      numeric > 100
    ) {
      errors.minimumScore = 'score_range';
    }
  }
  if (maxAttempts !== '' && !POSITIVE_INT.test(maxAttempts)) {
    errors.maxAcademicAttempts = 'positive_integer';
  }
  if (replayLimit !== '' && !NON_NEGATIVE_INT.test(replayLimit)) {
    errors.referenceAudioReplayLimit = 'non_negative_integer';
  }

  if (Object.keys(errors).length > 0) {
    return { ok: false, errors };
  }

  return {
    ok: true,
    configuration: {
      itemCount: itemCount === '' ? null : Number(itemCount),
      minimumScore: minimumScore === '' ? null : minimumScore,
      maxAcademicAttempts: maxAttempts === '' ? null : Number(maxAttempts),
      selectionPolicy: base.selectionPolicy,
      progressionPolicy: base.progressionPolicy,
      referenceAudioEnabled:
        draft.referenceAudioEnabled === 'unset'
          ? null
          : draft.referenceAudioEnabled === 'required',
      referenceAudioReplayLimit:
        replayLimit === '' ? null : Number(replayLimit),
    },
  };
}

export function isVocabSettingsDirty(
  draft: VocabSettingsDraft,
  initial: VocabSettingsDraft,
): boolean {
  return (
    draft.itemCount !== initial.itemCount ||
    draft.minimumScore !== initial.minimumScore ||
    draft.maxAcademicAttempts !== initial.maxAcademicAttempts ||
    draft.referenceAudioEnabled !== initial.referenceAudioEnabled ||
    draft.referenceAudioReplayLimit !== initial.referenceAudioReplayLimit
  );
}
