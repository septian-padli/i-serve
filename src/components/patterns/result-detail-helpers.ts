import type { Assessment, SpeechEvidenceView } from '@/contracts/dto';
import type { UiLocale } from '@/lib/ui/types';
import { TIME_ZONE_LABELS, type TimeZone } from '@/lib/time-zone';

/**
 * Formats numeric decimal strings from assessments cleanly (up to 3 decimals),
 * stripping noisy trailing precision like 60.833333333333 while keeping 0 exact.
 */
export function formatResultScore(rawScore: string | null): string | null {
  if (rawScore === null || rawScore.trim() === '') return null;
  const parsed = Number(rawScore);
  if (!Number.isFinite(parsed)) return null;
  const rounded = Math.round(parsed * 1000) / 1000;
  return Number.isInteger(rounded)
    ? String(rounded)
    : Number(rounded.toFixed(3)).toString();
}

/**
 * Formats an ISO timestamp in the viewer's account time zone for deterministic
 * SSR/client display in the active UI locale.
 */
export function formatLocalDateTime(
  isoTimestamp: string,
  locale: UiLocale,
  timeZone: TimeZone,
): string {
  const date = new Date(isoTimestamp);
  if (Number.isNaN(date.getTime())) {
    return isoTimestamp;
  }
  const formatted = new Intl.DateTimeFormat(
    locale === 'id' ? 'id-ID' : 'en-US',
    {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
      timeZone,
    },
  ).format(date);
  return `${formatted} ${TIME_ZONE_LABELS[timeZone]}`;
}

/**
 * Formats elapsed session duration from ISO timestamps in the active UI locale.
 */
export function formatSessionDuration(
  startedAt: string | null,
  endedAt: string | null,
  locale: UiLocale,
): string | null {
  if (!startedAt || !endedAt) return null;
  const startMs = new Date(startedAt).getTime();
  const endMs = new Date(endedAt).getTime();
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs < startMs) {
    return null;
  }

  const totalSeconds = Math.round((endMs - startMs) / 1000);
  if (totalSeconds < 1) {
    return locale === 'id' ? '< 1 dtk' : '< 1s';
  }
  if (totalSeconds < 60) {
    return locale === 'id' ? `${totalSeconds} dtk` : `${totalSeconds}s`;
  }

  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  if (hours > 0) {
    return locale === 'id'
      ? minutes > 0
        ? `${hours} j ${minutes} mnt`
        : `${hours} j`
      : minutes > 0
        ? `${hours}h ${minutes}m`
        : `${hours}h`;
  }

  return locale === 'id'
    ? seconds > 0
      ? `${minutes} mnt ${seconds} dtk`
      : `${minutes} mnt`
    : seconds > 0
      ? `${minutes}m ${seconds}s`
      : `${minutes}m`;
}

/**
 * Determines the rubric criterion rating scale max from verified assessment fields.
 */
export function resolveRubricScaleMax(
  dimensions: Assessment['dimensions'],
  assessment: Assessment | null,
): number {
  const numericRatings = dimensions
    .map((d) => (d.rating !== null ? Number(d.rating) : Number.NaN))
    .filter((n) => Number.isFinite(n));

  const maxObserved =
    numericRatings.length > 0 ? Math.max(...numericRatings) : 0;

  if (assessment?.cefrLevel !== null || assessment?.weightedMean !== null) {
    return Math.max(6, Math.ceil(maxObserved));
  }
  if (maxObserved <= 6) return 6;
  if (maxObserved <= 10) return 10;
  return Math.max(100, Math.ceil(maxObserved));
}

export interface RubricHighlightKeys {
  strongestKey: string | null;
  focusKey: string | null;
}

/**
 * Identifies the highest and lowest rated rubric criterion when variance exists.
 */
export function analyzeRubricHighlights(
  dimensions: Assessment['dimensions'],
): RubricHighlightKeys {
  const rated = dimensions
    .map((d) => ({
      key: d.criterionKey,
      value:
        d.evidenceStatus === 'rated' && d.rating !== null
          ? Number(d.rating)
          : Number.NaN,
    }))
    .filter((item) => Number.isFinite(item.value));

  if (rated.length < 2) {
    return { strongestKey: null, focusKey: null };
  }

  const maxVal = Math.max(...rated.map((r) => r.value));
  const minVal = Math.min(...rated.map((r) => r.value));
  if (maxVal === minVal) {
    return { strongestKey: null, focusKey: null };
  }

  const strongest = rated.find((r) => r.value === maxVal) ?? null;
  const focus = rated.find((r) => r.value === minVal) ?? null;
  return {
    strongestKey: strongest?.key ?? null,
    focusKey: focus?.key ?? null,
  };
}

export type ScoreColorTier = 'low' | 'mid' | 'good' | 'high';

export interface ScoreBandTheme {
  tier: ScoreColorTier;
  color: string;
}

/**
 * Maps a 0..100 score percentage to existing semantic color tokens from globals.css:
 * < 35%: destructive (red), 35-54%: warning (amber), 55-74%: info (blue), >= 75%: success (green).
 */
export function resolveScoreBandTheme(
  percent: number | null,
): ScoreBandTheme | null {
  if (percent === null || !Number.isFinite(percent)) return null;
  const clamped = Math.max(0, Math.min(100, percent));
  if (clamped >= 75) {
    return { tier: 'high', color: 'var(--success)' };
  }
  if (clamped >= 55) {
    return { tier: 'good', color: 'var(--info)' };
  }
  if (clamped >= 35) {
    return { tier: 'mid', color: 'var(--warning)' };
  }
  return { tier: 'low', color: 'var(--destructive)' };
}

export interface SpeechMetricsSummary {
  totalSegments: number;
  scoredSegments: number;
  accuracy: number | null;
  fluency: number | null;
  completeness: number | null;
  pronunciation: number | null;
  prosody: number | null;
}

function averageScore(values: Array<string | null | undefined>): number | null {
  const nums = values
    .map((v) =>
      v !== null && v !== undefined && v.trim() !== '' ? Number(v) : Number.NaN,
    )
    .filter((n) => Number.isFinite(n));
  if (nums.length === 0) return null;
  const mean = nums.reduce((acc, n) => acc + n, 0) / nums.length;
  return Math.round(mean * 10) / 10;
}

/**
 * Aggregates speech evidence segments into average sub-scores for overview display.
 */
export function summarizeSpeechMetrics(
  speechMetrics: SpeechEvidenceView[],
): SpeechMetricsSummary {
  const withMetrics = speechMetrics.filter((item) => item.metrics !== null);
  return {
    totalSegments: speechMetrics.length,
    scoredSegments: withMetrics.length,
    accuracy: averageScore(withMetrics.map((s) => s.metrics?.accuracyScore)),
    fluency: averageScore(withMetrics.map((s) => s.metrics?.fluencyScore)),
    completeness: averageScore(
      withMetrics.map((s) => s.metrics?.completenessScore),
    ),
    pronunciation: averageScore(
      withMetrics.map((s) => s.metrics?.pronunciationScore),
    ),
    prosody: averageScore(withMetrics.map((s) => s.metrics?.prosodyScore)),
  };
}

export interface WithheldReasonExplanation {
  title: string;
  summary: string;
  detail: string;
}

/**
 * Derives a clear, user-facing explanation of why an attempt has assessment
 * status `withheld` (displayed as `NE`) without changing API contracts.
 */
export function describeWithheldReason(
  input: {
    activityType: 'conversation' | 'activity' | 'vocab_focus';
    endReason: string | null;
    hasComprehensionResults: boolean;
    dimensions: Assessment['dimensions'];
    speechMetrics: SpeechEvidenceView[];
    vocabItems?: Array<{ status: string }>;
  },
  locale: UiLocale,
): WithheldReasonExplanation {
  const isId = locale === 'id';

  if (input.activityType === 'activity' && input.hasComprehensionResults) {
    return isId
      ? {
          title: 'Skor akhir belum digabungkan (NE)',
          summary:
            'Sesi Catch the Point ini menggabungkan soal Benar/Salah dan jawaban suara.',
          detail:
            'Hasil per soal dan analisis ucapan tetap ditampilkan di bawah, tetapi skor akhir ditahan karena formula gabungan belum ditetapkan.',
        }
      : {
          title: 'Final score withheld (NE)',
          summary:
            'This Catch the Point session combines True/False and spoken responses.',
          detail:
            'Per-question results and speech analysis are shown below, while the overall score is withheld until the combined scoring formula is approved.',
        };
  }

  if (input.endReason === 'inactivity') {
    return isId
      ? {
          title: 'Sesi berakhir karena tidak aktif (NE)',
          summary:
            'Sesi ditutup otomatis karena tidak ada aktivitas terlalu lama.',
          detail:
            'Bukti penilaian tidak lengkap sehingga skor akhir tidak dapat dihitung. Silakan mulai sesi latihan baru.',
        }
      : {
          title: 'Session expired due to inactivity (NE)',
          summary:
            'This session ended automatically after being inactive for too long.',
          detail:
            'Assessment evidence was incomplete, so no overall score could be calculated. Please start a new practice session.',
        };
  }

  const neDimensions = input.dimensions.filter(
    (d) => d.evidenceStatus === 'ne',
  );
  if (neDimensions.length > 0) {
    const labels = neDimensions.map((d) => d.label).join(', ');
    return isId
      ? {
          title: 'Bukti belum cukup pada kriteria tertentu (NE)',
          summary: `Kriteria berikut belum memiliki bukti yang cukup: ${labels}.`,
          detail:
            'Skor akhir ditahan bila ada kriteria wajib berstatus NE. Pastikan suara mikrofon terdengar jelas dan selesaikan percakapan secara utuh.',
        }
      : {
          title: 'Insufficient evidence on specific criteria (NE)',
          summary: `Not enough observable evidence was found for: ${labels}.`,
          detail:
            'The overall score is withheld whenever a required criterion is NE. Ensure clear microphone audio and complete the interaction.',
        };
  }

  if (input.activityType !== 'vocab_focus') {
    const validSpeechCount = input.speechMetrics.filter(
      (s) => s.status === 'valid',
    ).length;
    if (validSpeechCount === 0) {
      return isId
        ? {
            title: 'Tidak ada rekaman ucapan valid (NE)',
            summary:
              'Sistem tidak menerima audio ucapan yang cukup jelas untuk dianalisis.',
            detail:
              'Kemungkinan mikrofon terlalu pelan, hening, atau percakapan diakhiri terlalu cepat sebelum cukup ucapan terekam.',
          }
        : {
            title: 'No usable speech audio captured (NE)',
            summary:
              'The system did not receive clear enough spoken audio to evaluate.',
            detail:
              'Your microphone may have been muted/too quiet, or the session ended before enough speech was recorded.',
          };
    }
  }

  if (input.activityType === 'vocab_focus') {
    const hasScoredVocab = (input.vocabItems ?? []).some(
      (item) => item.status === 'passed' || item.status === 'exhausted',
    );
    if (!hasScoredVocab) {
      return isId
        ? {
            title: 'Belum ada item kosakata yang ternilai (NE)',
            summary:
              'Belum ada rekaman pelafalan yang valid untuk dihitung sebagai skor sesi.',
            detail:
              'Ulangi sesi dan pastikan setiap kata diucapkan dengan jelas ke mikrofon.',
          }
        : {
            title: 'No scored vocabulary items (NE)',
            summary:
              'No valid pronunciation attempts were recorded to compute a session score.',
            detail:
              'Retry the session and pronounce each target item clearly into the microphone.',
          };
    }
  }

  return isId
    ? {
        title: 'Bukti penilaian belum mencukupi (NE)',
        summary:
          'Bukti dari percobaan ini belum mencukupi untuk menghitung skor akhir.',
        detail:
          'Ulangi latihan dengan audio yang jelas dan selesaikan seluruh tahap percakapan atau soal.',
      }
    : {
        title: 'Insufficient assessment evidence (NE)',
        summary:
          'There was not enough evidence from this attempt to calculate a final score.',
        detail:
          'Try again with clear microphone audio and complete all parts of the activity.',
      };
}
