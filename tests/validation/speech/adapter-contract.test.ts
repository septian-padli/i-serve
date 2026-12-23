import { describe, expect, test } from 'bun:test';
import {
  AZURE_SPEECH_DEFAULT_TIMEOUT_MS,
  AZURE_SPEECH_MAX_AUDIO_BYTES,
} from '../../../src/infrastructure/ai/speech/azure-speech-adapter';
import {
  computeAudioSha256Hex,
  isWavMimeType,
  parsePcmWavBytes,
} from '../../../src/features/activity/audio-validation';
import {
  FIXED_CONFIG_ID,
  FIXED_SESSION_ID,
  INPUT_AUDIO_CONTRACT,
  makeRawPcm16,
  makeWav,
  VALID_AUDIO_FIXTURES,
} from '../../../scripts/validation/speech/fixtures';
import {
  INVALID_AUDIO_FIXTURES,
  makeSegmentInput,
  validateUploadInput,
} from '../../../scripts/validation/speech/fixtures-cases';
import {
  createAdapter,
  createFakeFetch,
  responseOutcome,
  SYNTHETIC_KEY,
} from '../../../scripts/validation/speech/fake-provider';

describe('P03 offline speech input audio fixture matrix (A01, A02)', () => {
  test('documents server input audio boundaries', () => {
    expect(INPUT_AUDIO_CONTRACT.maxUploadBytes).toBe(10 * 1024 * 1024);
    expect(INPUT_AUDIO_CONTRACT.maxAdapterAudioBytes).toBe(
      AZURE_SPEECH_MAX_AUDIO_BYTES,
    );
    expect(INPUT_AUDIO_CONTRACT.sampleRateHz).toEqual({
      min: 8_000,
      max: 96_000,
    });
    expect(INPUT_AUDIO_CONTRACT.channels).toEqual([1, 2]);
    expect(INPUT_AUDIO_CONTRACT.bitsPerSample).toEqual([8, 16, 24, 32]);
  });

  test('accepts valid synthetically generated PCM WAV variants', () => {
    for (const fixture of VALID_AUDIO_FIXTURES) {
      const bytes = fixture.bytes();
      const result = validateUploadInput(bytes, fixture.mime);
      expect(result.accepted, fixture.id).toBe(true);
      expect(result.wav?.ok, fixture.id).toBe(true);
      expect(isWavMimeType(fixture.mime), fixture.id).toBe(true);
    }
  });

  test('rejects malformed, empty, out-of-range and oversize payloads', () => {
    for (const fixture of INVALID_AUDIO_FIXTURES) {
      if (!fixture.reason) continue;
      const bytes = fixture.bytes();
      const result = validateUploadInput(bytes, fixture.mime);
      expect(result.accepted, fixture.id).toBe(false);
      expect(result.wav?.ok ?? false, fixture.id).toBe(false);
    }
  });

  test('distinguishes zero-sample silence from missing audio', () => {
    const silence = makeWav({ frames: 16_000, silence: true });
    const parsed = parsePcmWavBytes(silence);
    expect(parsed.ok).toBe(true);
    expect(validateUploadInput(silence, 'audio/wav').accepted).toBe(true);
    expect(validateUploadInput(new Uint8Array(0), 'audio/wav').accepted).toBe(
      false,
    );
    const expectedHash = computeAudioSha256Hex(silence);
    expect(expectedHash).toMatch(/^[a-f0-9]{64}$/);
  });

  test('accepts documented MIME types and rejects unsupported MIME', () => {
    for (const mime of INPUT_AUDIO_CONTRACT.mimeTypes) {
      expect(isWavMimeType(mime), mime).toBe(true);
    }
    expect(isWavMimeType('audio/mpeg')).toBe(false);
  });

  test('makeRawPcm16 is deterministic synthetic PCM without RIFF header', () => {
    expect(makeRawPcm16(100)).toEqual(makeRawPcm16(100));
    expect(parsePcmWavBytes(makeRawPcm16(100)).ok).toBe(false);
  });
});

describe('P03 offline speech request contract (A07, A13)', () => {
  test('constructs synthetic Azure request with WAV body and base64 assessment header', async () => {
    const fetchImpl = createFakeFetch(responseOutcome('valid-nested'));
    const adapter = createAdapter(fetchImpl, () => 1_000);
    const result = await adapter.assessSegment(
      makeSegmentInput({
        assessmentMode: 'scripted',
        referenceText: 'Good evening, welcome to our restaurant.',
        locale: 'en-US',
      }),
    );
    expect(result.evidence.status).toBe('valid');
    expect(result.providerRequestId).toBe('fix-req-valid');
    expect(fetchImpl.calls.length).toBe(1);
    const call = fetchImpl.calls[0];
    expect(call.url).toContain('southeastasia');
    expect(call.headers['Ocp-Apim-Subscription-Key']).toBe(SYNTHETIC_KEY);
    expect(call.headers['Content-Type']).toBe(
      'audio/wav; codecs=audio/pcm; samplerate=16000',
    );
    expect(call.bodyBytes).toBe(44 + 16_000 * 2);
    expect(call.assessmentHeader).not.toBeNull();
    expect(call.assessmentHeader?.ReferenceText).toBe(
      'Good evening, welcome to our restaurant.',
    );
    expect(call.assessmentHeader?.GradingSystem).toBe('HundredMark');
    expect(result.evidence.sessionId).toBe(FIXED_SESSION_ID);
    expect(result.evidence.aiConfigurationVersionId).toBe(FIXED_CONFIG_ID);
    expect(result.providerKind).toBe('live');
  });

  test('uses default timeout bound for fake AbortSignal and raw PCM wrapping', async () => {
    const fetchImpl = createFakeFetch(responseOutcome('valid-nested'));
    const adapter = createAdapter(fetchImpl);
    const input = makeSegmentInput({ pcmBytes: makeRawPcm16(1_600) });
    const result = await adapter.assessSegment(input);
    expect(result.evidence.status).toBe('valid');
    expect(fetchImpl.calls[0].signalAborted).toBe(false);
    expect(AZURE_SPEECH_DEFAULT_TIMEOUT_MS).toBe(15_000);
  });
});
