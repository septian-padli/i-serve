import { createHash } from 'node:crypto';

export const TTS_REUSE_FINGERPRINT_VERSION = 1;
export const TTS_REUSE_POLICY_SCOPE = 'teaching-reference-v1';

export interface TtsSynthesisIdentity {
  provider: string;
  model: string;
  voiceKey: string;
  locale: string;
  format: string;
  revision: string;
  settings: Record<string, unknown>;
}

function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) {
    return `[${value.map((item) => canonicalJson(item)).join(',')}]`;
  }
  if (value !== null && typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>).sort(
      ([left], [right]) => (left < right ? -1 : left > right ? 1 : 0),
    );
    return `{${entries
      .map(([key, entry]) => `${JSON.stringify(key)}:${canonicalJson(entry)}`)
      .join(',')}}`;
  }
  return JSON.stringify(value);
}

/**
 * Deterministic reuse identity for approved teaching-reference audio. Every
 * synthesis setting that can alter bytes participates; a missing or ambiguous
 * identity never produces a fingerprint.
 */
export function computeTtsReuseFingerprint(input: {
  text: string;
  scopeUnitSlug: string;
  identity: TtsSynthesisIdentity;
}): string {
  return createHash('sha256')
    .update(
      canonicalJson({
        version: TTS_REUSE_FINGERPRINT_VERSION,
        policyScope: TTS_REUSE_POLICY_SCOPE,
        unitSlug: input.scopeUnitSlug,
        text: input.text,
        identity: input.identity,
      }),
    )
    .digest('hex');
}

export function parseTtsSynthesisIdentity(
  value: unknown,
): TtsSynthesisIdentity | null {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    return null;
  }
  const record = value as Record<string, unknown>;
  const strings = [
    'provider',
    'model',
    'voiceKey',
    'locale',
    'format',
    'revision',
  ] as const;
  for (const key of strings) {
    if (typeof record[key] !== 'string' || record[key].length === 0) {
      return null;
    }
  }
  const settings = record.settings;
  if (
    settings === null ||
    typeof settings !== 'object' ||
    Array.isArray(settings)
  ) {
    return null;
  }
  return {
    provider: record.provider as string,
    model: record.model as string,
    voiceKey: record.voiceKey as string,
    locale: record.locale as string,
    format: record.format as string,
    revision: record.revision as string,
    settings: settings as Record<string, unknown>,
  };
}

export interface ReusableTtsMetadata {
  reuseFingerprint?: unknown;
  scopeUnitSlug?: unknown;
  synthesisIdentity?: unknown;
}

export function metadataMatchesTtsReuse(input: {
  metadata: unknown;
  text: string;
  scopeUnitSlug: string;
}): boolean {
  if (
    input.metadata === null ||
    typeof input.metadata !== 'object' ||
    Array.isArray(input.metadata)
  ) {
    return false;
  }
  const metadata = input.metadata as ReusableTtsMetadata;
  if (
    typeof metadata.reuseFingerprint !== 'string' ||
    typeof metadata.scopeUnitSlug !== 'string' ||
    metadata.scopeUnitSlug !== input.scopeUnitSlug
  ) {
    return false;
  }
  const identity = parseTtsSynthesisIdentity(metadata.synthesisIdentity);
  if (!identity) return false;
  return (
    metadata.reuseFingerprint ===
    computeTtsReuseFingerprint({
      text: input.text,
      scopeUnitSlug: metadata.scopeUnitSlug,
      identity,
    })
  );
}
