export const R04_REPS_DEFAULT = 20;

export interface R04RepsResolution {
  reps: number;
  source: 'R04_REPS' | 'R08_REPS' | 'default';
}

/**
 * Parses a repetition count from an environment variable.
 * Rejects empty, non-integer, zero, negative and non-finite values with an
 * actionable error naming the offending variable.
 */
export function parseRepetitionCount(name: string, raw: string): number {
  const trimmed = raw.trim();
  if (!/^[1-9][0-9]*$/.test(trimmed)) {
    throw new Error(
      `${name} must be a positive integer repetition count; received ${JSON.stringify(raw)}`,
    );
  }
  const value = Number(trimmed);
  if (!Number.isSafeInteger(value)) {
    throw new Error(
      `${name} must be a safe positive integer repetition count; received ${JSON.stringify(raw)}`,
    );
  }
  return value;
}

/**
 * Resolves R04 benchmark repetitions (FH-06.3).
 * R04_REPS is canonical; R08_REPS remains a documented legacy fallback.
 * R04_REPS takes precedence when both are supplied. When neither is supplied
 * the historical default of 20 is preserved.
 */
export function resolveR04Reps(
  env: Record<string, string | undefined> = process.env,
): R04RepsResolution {
  const canonical = env.R04_REPS;
  if (canonical !== undefined) {
    return {
      reps: parseRepetitionCount('R04_REPS', canonical),
      source: 'R04_REPS',
    };
  }
  const legacy = env.R08_REPS;
  if (legacy !== undefined) {
    return {
      reps: parseRepetitionCount('R08_REPS', legacy),
      source: 'R08_REPS',
    };
  }
  return { reps: R04_REPS_DEFAULT, source: 'default' };
}
