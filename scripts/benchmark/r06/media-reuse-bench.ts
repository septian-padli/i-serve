import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { MockTtsGenerator } from '../../../src/infrastructure/ai/tts/mock-tts-generator';
import {
  computeTtsReuseFingerprint,
  metadataMatchesTtsReuse,
} from '../../../src/infrastructure/ai/tts/reuse';
import {
  SignedReadUrlResolver,
  buildSignedReadUrlKey,
} from '../../../src/features/learning-content/signed-audio-url-resolver';
import { isSignedReadUrlUsable } from '../../../src/lib/media/signed-read-url';

const CYCLES = 15;
const expiryMs = 15 * 60_000;
const outputPath = resolve(
  import.meta.dir,
  '../../../docs/chore/caching-refinement/r06-evidence/benchmark.json',
);

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0
    ? (sorted[middle - 1]! + sorted[middle]!) / 2
    : sorted[middle]!;
}

async function measureSignedReadUrlReuse() {
  let now = 1_000_000;
  const resolver = new SignedReadUrlResolver({
    now: () => now,
    safetyMarginMs: 60_000,
  });
  let signerCalls = 0;
  const key = buildSignedReadUrlKey({
    policyVersion: 'v1',
    scope: 'vocab:session-1:reference-1',
    studentId: 'student-1',
    assetId: 'asset-1',
    objectKey: 'assets/unit/reference.wav',
    contentType: 'audio/wav',
  });
  const signer = async () => {
    signerCalls += 1;
    return {
      url: `https://mock-storage.local/reference.wav?expires=${now + expiryMs}`,
      expiresAt: new Date(now + expiryMs),
      contentType: 'audio/wav',
    };
  };
  const latencies: number[] = [];
  for (let cycle = 0; cycle < CYCLES; cycle += 1) {
    const started = performance.now();
    const result = await resolver.resolve(key, signer);
    const valid = isSignedReadUrlUsable({
      url: result.url,
      expiresAt: result.expiresAt.toISOString(),
      now,
    });
    if (!valid) throw new Error('signed URL rejected during benchmark');
    latencies.push(performance.now() - started);
    now += 1000;
  }
  return {
    cycles: CYCLES,
    before: {
      accessValidationCalls: CYCLES,
      signerCalls: CYCLES,
      browserUrlChecks: CYCLES,
    },
    after: {
      accessValidationCalls: CYCLES,
      signerCalls,
      browserUrlChecks: CYCLES,
      signerCallsAvoided: CYCLES - signerCalls,
      medianValidationAndResolverMs: Number(median(latencies).toFixed(4)),
    },
    notes: [
      'Validation is performed on every cycle; only URL signing is cached.',
      'No signed URL is written to disk, logs, or cross-account cache.',
    ],
  };
}

async function measureTtsReuse() {
  let now = 1_000_000;
  const generator = new MockTtsGenerator();
  let synthesizeCalls = 0;
  const input = {
    text: 'May I see your passport?',
    kind: 'vocab_example_audio' as const,
    voiceKey: 'synthetic-en-us-neutral',
  };
  const identity = generator.identity(input);
  const first = await generator.synthesize(input);
  synthesizeCalls += 1;
  const metadata = {
    reuseFingerprint: computeTtsReuseFingerprint({
      text: input.text,
      scopeUnitSlug: 'unit-a',
      identity,
    }),
    scopeUnitSlug: 'unit-a',
    synthesisIdentity: identity,
  };
  const latencies: number[] = [];
  for (let cycle = 0; cycle < CYCLES; cycle += 1) {
    const started = performance.now();
    const hit = metadataMatchesTtsReuse({
      metadata,
      text: input.text,
      scopeUnitSlug: 'unit-a',
    });
    if (!hit) {
      await generator.synthesize(input);
      synthesizeCalls += 1;
    }
    const scopeMiss = metadataMatchesTtsReuse({
      metadata,
      text: input.text,
      scopeUnitSlug: 'unit-b',
    });
    if (scopeMiss) throw new Error('cross-unit TTS reuse accepted');
    latencies.push(performance.now() - started);
    now += 1000;
  }
  return {
    cycles: CYCLES,
    before: { synthesizeCalls: CYCLES },
    after: {
      synthesizeCalls,
      synthesizeCallsAvoided: CYCLES - synthesizeCalls,
      outputBytes: first.audioBytes.byteLength,
      sourceDigest: first.sourceDigest,
      crossUnitMisses: CYCLES,
      medianFingerprintCheckMs: Number(median(latencies).toFixed(4)),
    },
    notes: [
      'Uses the deterministic mock TTS generator; no paid provider was called.',
      'Provider duration, cost, and live storage GET/HEAD/range are not observed here.',
      'Integration coverage in audio-generation-pipeline.test.ts proves one usage row and one synthesis for approved same-unit reuse.',
    ],
  };
}

const result = {
  generatedAt: new Date().toISOString(),
  scenarios: {
    signedReadUrlReuse: await measureSignedReadUrlReuse(),
    referenceTtsReuse: await measureTtsReuse(),
  },
  limitations: [
    'Local mock only. No CDN, real object storage range accounting, or paid provider invocation.',
    'Storage byte/range and browser network time are covered by existing mock-content route tests, not this micro-benchmark.',
  ],
};

await mkdir(dirname(outputPath), { recursive: true });
await writeFile(outputPath, `${JSON.stringify(result, null, 2)}\n`);
console.log(JSON.stringify(result, null, 2));
