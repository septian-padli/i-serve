import type { ActivityConfig } from '@/contracts/dto';

export type QuestionTextSetting = 'unconfigured' | 'true' | 'false';

export interface ActivitySettingsForm {
  replayLimit: string;
  showQuestionText: QuestionTextSetting;
  maxAnswerDurationSeconds: string;
  maxAnswerSubmissions: string;
}

export interface ActivitySettingsErrors {
  replayLimit?: string;
  maxAnswerDurationSeconds?: string;
  maxAnswerSubmissions?: string;
}

export type ActivitySettingsValidation =
  | { ok: true; config: ActivityConfig }
  | { ok: false; errors: ActivitySettingsErrors };

const NON_NEGATIVE_INTEGER = /^\d+$/;
const POSITIVE_INTEGER = /^[1-9]\d*$/;
const SECONDS_VALUE = /^\d+(\.\d{1,3})?$/;

export function activitySettingsFromConfig(
  config: ActivityConfig,
): ActivitySettingsForm {
  return {
    replayLimit: config.replayLimit === null ? '' : String(config.replayLimit),
    showQuestionText:
      config.showQuestionText === null
        ? 'unconfigured'
        : config.showQuestionText
          ? 'true'
          : 'false',
    maxAnswerDurationSeconds:
      config.maxAnswerDurationMs === null
        ? ''
        : String(Number(config.maxAnswerDurationMs) / 1000),
    maxAnswerSubmissions:
      config.maxAnswerSubmissions === null
        ? ''
        : String(config.maxAnswerSubmissions),
  };
}

export function validateActivitySettings(
  form: ActivitySettingsForm,
): ActivitySettingsValidation {
  const errors: ActivitySettingsErrors = {};

  let replayLimit: number | null = null;
  const replayText = form.replayLimit.trim();
  if (replayText.length > 0) {
    const parsed = Number(replayText);
    if (
      !NON_NEGATIVE_INTEGER.test(replayText) ||
      !Number.isSafeInteger(parsed)
    ) {
      errors.replayLimit = 'replay';
    } else {
      replayLimit = parsed;
    }
  }

  let maxAnswerDurationMs: string | null = null;
  const durationText = form.maxAnswerDurationSeconds.trim();
  if (durationText.length > 0) {
    const seconds = Number(durationText);
    const ms = Math.round(seconds * 1000);
    if (
      !SECONDS_VALUE.test(durationText) ||
      !Number.isFinite(seconds) ||
      !Number.isSafeInteger(ms) ||
      ms <= 0
    ) {
      errors.maxAnswerDurationSeconds = 'duration';
    } else {
      maxAnswerDurationMs = String(ms);
    }
  }

  let maxAnswerSubmissions: number | null = null;
  const submissionsText = form.maxAnswerSubmissions.trim();
  if (submissionsText.length > 0) {
    const parsed = Number(submissionsText);
    if (
      !POSITIVE_INTEGER.test(submissionsText) ||
      !Number.isSafeInteger(parsed)
    ) {
      errors.maxAnswerSubmissions = 'submissions';
    } else {
      maxAnswerSubmissions = parsed;
    }
  }

  if (Object.keys(errors).length > 0) {
    return { ok: false, errors };
  }

  return {
    ok: true,
    config: {
      replayLimit,
      showQuestionText:
        form.showQuestionText === 'unconfigured'
          ? null
          : form.showQuestionText === 'true',
      maxAnswerDurationMs,
      maxAnswerSubmissions,
    },
  };
}

export function isActivitySettingsDirty(
  form: ActivitySettingsForm,
  config: ActivityConfig,
): boolean {
  const baseline = activitySettingsFromConfig(config);
  return (
    form.replayLimit !== baseline.replayLimit ||
    form.showQuestionText !== baseline.showQuestionText ||
    form.maxAnswerDurationSeconds !== baseline.maxAnswerDurationSeconds ||
    form.maxAnswerSubmissions !== baseline.maxAnswerSubmissions
  );
}
