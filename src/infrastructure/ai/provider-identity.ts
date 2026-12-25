/**
 * Effective provider identity for operational usage attribution. Usage rows
 * must record which adapter actually ran for an attempt instead of inferring
 * later from the current global environment. Adapter results carry an
 * authoritative `providerKind`; failure paths before a result exists resolve
 * the effective capability mode at attempt time.
 */
export type ProviderKind = 'mock' | 'live';

export type VendorProvider = 'google' | 'azure';

export type RecordedProvider =
  'google' | 'azure' | 'mock-google' | 'mock-azure' | 'mock-tts';

const CAPABILITY_MODE_ENV: Record<
  'live' | 'evaluator' | 'speech' | 'tts',
  string
> = {
  live: 'AI_LIVE_MODE',
  evaluator: 'AI_EVALUATOR_MODE',
  speech: 'AI_SPEECH_MODE',
  tts: 'AI_TTS_MODE',
};

/** Resolve the effective capability mode from the active process environment. */
export function effectiveCapabilityKind(
  capability: keyof typeof CAPABILITY_MODE_ENV,
  env: NodeJS.ProcessEnv = process.env,
): ProviderKind {
  const override = (env[CAPABILITY_MODE_ENV[capability]] ?? '').trim();
  const global = (env.AI_PROVIDER_MODE ?? 'mock').trim();
  const mode = override === '' ? global : override;
  return mode === 'real' ? 'live' : 'mock';
}

/** Map an adapter's authoritative provenance to the recorded provider value. */
export function recordedProvider(
  vendor: VendorProvider,
  providerKind?: ProviderKind,
): RecordedProvider {
  if (providerKind === 'mock') {
    return vendor === 'google' ? 'mock-google' : 'mock-azure';
  }
  return vendor;
}

/** Failure-path provider identity before an adapter result exists. */
export function effectiveCapabilityProvider(
  capability: 'live' | 'evaluator' | 'speech' | 'tts',
  vendor: VendorProvider,
  env: NodeJS.ProcessEnv = process.env,
): RecordedProvider {
  return recordedProvider(vendor, effectiveCapabilityKind(capability, env));
}
