import { describe, expect, test } from 'bun:test';
import {
  activitySettingsFromConfig,
  isActivitySettingsDirty,
  validateActivitySettings,
} from './activity-settings';
import type { ActivityConfig } from '@/contracts/dto';

const NULL_CONFIG: ActivityConfig = {
  replayLimit: null,
  showQuestionText: null,
  maxAnswerDurationMs: null,
  maxAnswerSubmissions: null,
};

describe('activity settings form contract', () => {
  test('maps null configuration values to empty unconfigured controls', () => {
    const form = activitySettingsFromConfig(NULL_CONFIG);
    expect(form).toEqual({
      replayLimit: '',
      showQuestionText: 'unconfigured',
      maxAnswerDurationSeconds: '',
      maxAnswerSubmissions: '',
    });
    expect(validateActivitySettings(form)).toEqual({
      ok: true,
      config: NULL_CONFIG,
    });
  });

  test('converts duration seconds to integer milliseconds at the API boundary', () => {
    const form = {
      replayLimit: '0',
      showQuestionText: 'false' as const,
      maxAnswerDurationSeconds: '1.25',
      maxAnswerSubmissions: '3',
    };
    expect(validateActivitySettings(form)).toEqual({
      ok: true,
      config: {
        replayLimit: 0,
        showQuestionText: false,
        maxAnswerDurationMs: '1250',
        maxAnswerSubmissions: 3,
      },
    });
  });

  test('rejects negative, fractional and non-positive values structurally', () => {
    const replay = validateActivitySettings({
      replayLimit: '-1',
      showQuestionText: 'unconfigured',
      maxAnswerDurationSeconds: '',
      maxAnswerSubmissions: '',
    });
    expect(replay.ok).toBe(false);

    const duration = validateActivitySettings({
      replayLimit: '',
      showQuestionText: 'unconfigured',
      maxAnswerDurationSeconds: '0',
      maxAnswerSubmissions: '',
    });
    expect(duration.ok).toBe(false);

    const submissions = validateActivitySettings({
      replayLimit: '',
      showQuestionText: 'true',
      maxAnswerDurationSeconds: '',
      maxAnswerSubmissions: '1.5',
    });
    expect(submissions.ok).toBe(false);
  });

  test('detects dirty settings against the server baseline', () => {
    const config: ActivityConfig = {
      replayLimit: 2,
      showQuestionText: true,
      maxAnswerDurationMs: '1500',
      maxAnswerSubmissions: 2,
    };
    const form = activitySettingsFromConfig(config);
    expect(isActivitySettingsDirty(form, config)).toBe(false);
    expect(
      isActivitySettingsDirty({ ...form, showQuestionText: 'false' }, config),
    ).toBe(true);
    expect(isActivitySettingsDirty({ ...form, replayLimit: '' }, config)).toBe(
      true,
    );
  });
});
