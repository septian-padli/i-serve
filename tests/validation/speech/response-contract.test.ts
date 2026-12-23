import { describe, expect, test } from 'bun:test';
import {
  AZURE_SPEECH_ACTUAL_MODEL,
  AZURE_SPEECH_MAX_RESPONSE_BYTES,
} from '../../../src/infrastructure/ai/speech/azure-speech-adapter';
import { RESPONSE_FIXTURES } from '../../../scripts/validation/speech/fixtures-cases';
import {
  assessWithFixture,
  createAdapter,
  createFakeFetch,
  makeSegmentInput,
} from '../../../scripts/validation/speech/fake-provider';

describe('P03 offline speech response envelope matrix (A03, A04, A14)', () => {
  for (const fixture of RESPONSE_FIXTURES) {
    test(`classifies ${fixture.id}: ${fixture.label}`, async () => {
      const { result } = await assessWithFixture(fixture.id);
      expect(result.evidence.status, fixture.id).toBe(fixture.expectedStatus);
      expect(result.evidence.failureCode ?? null, fixture.id).toBe(
        fixture.expectedFailureCode,
      );
      expect(result.actualModel).toBe(AZURE_SPEECH_ACTUAL_MODEL);
      expect(typeof result.usageMetrics.audioDurationMs).toBe('number');
      if (fixture.expectedStatus === 'technical_failed') {
        expect(result.evidence.metrics).toBeNull();
        expect(result.usageMetrics.billed).toBe(false);
      }
    });
  }

  test('preserves genuine numeric zero as valid evidence, not insufficient', async () => {
    const { result } = await assessWithFixture('valid-genuine-zero');
    expect(result.evidence.status).toBe('valid');
    expect(result.evidence.metrics?.pronunciationScore).toBe('0');
    expect(result.evidence.metrics?.accuracyScore).toBe('0');
  });

  test('maps base64 Pronunciation-assessment fields and word/phoneme detail', async () => {
    const { result } = await assessWithFixture('valid-nested');
    expect(result.evidence.metrics?.accuracyScore).toBe('88.46');
    expect(result.evidence.metrics?.fluencyScore).toBe('82.1');
    expect(result.evidence.metrics?.completenessScore).toBe('95');
    expect(result.evidence.metrics?.prosodyScore).toBe('84');
    expect(result.evidence.metrics?.pronunciationScore).toBe('86.2');
    expect(result.evidence.metrics?.words?.length).toBe(1);
    expect(result.usageMetrics.httpStatus).toBe(200);
  });

  test('caps oversize response bodies at documented byte limit', () => {
    expect(AZURE_SPEECH_MAX_RESPONSE_BYTES).toBe(4 * 1024 * 1024);
  });

  test('network error maps to SPEECH_PROVIDER_NETWORK_ERROR with billed=false', async () => {
    const fetchImpl = createFakeFetch({
      kind: 'throw',
      name: 'Error',
      message: 'synthetic network failure',
    });
    const result = await createAdapter(fetchImpl).assessSegment(makeSegmentInput());
    expect(result.evidence.status).toBe('technical_failed');
    expect(result.evidence.failureCode).toBe('SPEECH_PROVIDER_NETWORK_ERROR');
    expect(result.usageMetrics.billed).toBe(false);
  });
});
