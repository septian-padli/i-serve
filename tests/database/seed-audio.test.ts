import { describe, expect, test } from 'bun:test';
import { validateDummyAudioSource } from '../../scripts/database/seed-audio';

describe('local dummy audio source', () => {
  test('validates the supplied WAV and reports measured metadata', async () => {
    const result = await validateDummyAudioSource();
    expect(result.byteSize).toBe(result.bytes.byteLength);
    expect(result.sha256).toMatch(/^[0-9a-f]{64}$/);
    expect(result.durationMs).toBeGreaterThan(0);
  });

  test('rejects a missing source', async () => {
    await expect(
      validateDummyAudioSource(Bun.file('/tmp/iserve-missing-dummy.wav')),
    ).rejects.toThrow('Required dummy WAV is missing');
  });

  test('rejects bytes that are not a valid PCM WAV', async () => {
    const invalid = new File([new Uint8Array([1, 2, 3])], 'invalid.wav');
    await expect(
      validateDummyAudioSource(invalid as unknown as Bun.BunFile),
    ).rejects.toThrow('Dummy WAV is invalid or unsupported');
  });
});
