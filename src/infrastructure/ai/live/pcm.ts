/**
 * Exact digital silence (every PCM byte zero) carries no speech signal.
 * Any nonzero sample counts, so quiet speakers are not excluded by a threshold.
 */
export function containsNonSilentPcm(bytes: Uint8Array): boolean {
  for (let i = 0; i < bytes.length; i += 1) {
    if (bytes[i] !== 0) return true;
  }
  return false;
}
