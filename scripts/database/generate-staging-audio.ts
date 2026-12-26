/**
 * Generates the committed Catch the Point and Language Boost audio with real
 * Gemini TTS.
 *
 * Usage: bun --env-file=.env.gemini scripts/database/generate-staging-audio.ts
 *
 * Items whose text and voice already match the manifest are skipped, whichever
 * model made them, so an interrupted run resumes where it stopped. To redo one
 * item, delete its WAV.
 */
import { createHash } from 'node:crypto';
import { mkdir } from 'node:fs/promises';
import { computeTtsSourceDigest } from '../../src/infrastructure/ai/tts/mock-tts-generator';
import { GeminiTtsGenerator } from '../../src/infrastructure/ai/tts/gemini-tts-generator';
import {
  DEFAULT_GEMINI_TTS_VOICE,
  TtsProviderError,
  type TtsSynthesisResult,
} from '../../src/infrastructure/ai/tts/types';
import {
  QUESTION_AUDIO,
  readStagingAudioManifest,
  VOCAB_AUDIO,
  type StagingAudioEntry,
  type StagingAudioSet,
} from './staging-audio-fixtures';

const apiKey = process.env.GEMINI_API_KEY?.trim();
const model = process.env.GEMINI_TTS_MODEL?.trim();
if (!apiKey || !model) {
  throw new Error('GEMINI_API_KEY and GEMINI_TTS_MODEL are required');
}
const voice = DEFAULT_GEMINI_TTS_VOICE;

async function synthesize(
  generator: GeminiTtsGenerator,
  text: string,
  set: StagingAudioSet,
): Promise<TtsSynthesisResult> {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await generator.synthesize({ text, kind: set.kind });
    } catch (error) {
      const retryable =
        error instanceof TtsProviderError &&
        ['rate_limited', 'timeout', 'provider_unavailable'].includes(
          error.kind,
        );
      if (!retryable || attempt >= 3) throw error;
      const seconds = error.retryAfterSeconds ?? 60;
      // A long retry hint means the daily quota is gone: stop and resume later.
      if (seconds > 120) throw error;
      console.log(`${error.kind}; retrying in ${seconds}s`);
      await Bun.sleep(seconds * 1000);
    }
  }
}

for (const set of [QUESTION_AUDIO, VOCAB_AUDIO]) {
  const items = set.items();
  const manifest = await readStagingAudioManifest(set);
  const setModel = set.model ?? model;
  const generator = new GeminiTtsGenerator({
    apiKey,
    model: setModel,
    voice,
    timeoutMs: 60_000,
    requestsPerMinute: 9,
    maxQueueWaitMs: 120_000,
  });
  await mkdir(set.dir, { recursive: true });
  let generated = 0;
  for (const { key, text } of items) {
    const sourceDigest = computeTtsSourceDigest({ text, kind: set.kind });
    const file = Bun.file(new URL(`${key}.wav`, set.dir));
    const existing = manifest[key];
    if (
      existing?.sourceDigest === sourceDigest &&
      existing.voice === voice &&
      (await file.exists())
    ) {
      continue;
    }
    const result = await synthesize(generator, text, set);
    await Bun.write(file, result.audioBytes);
    const audio = result.generationMetadata.audio as { durationMs: number };
    manifest[key] = {
      sourceDigest,
      sha256: createHash('sha256').update(result.audioBytes).digest('hex'),
      byteSize: result.audioBytes.byteLength,
      durationMs: audio.durationMs,
      model: setModel,
      voice,
    } satisfies StagingAudioEntry;
    await Bun.write(
      new URL('manifest.json', set.dir),
      `${JSON.stringify(manifest, null, 2)}\n`,
    );
    generated += 1;
    console.log(`${key} ${audio.durationMs}ms`);
  }
  await Bun.write(
    new URL('transcripts.md', set.dir),
    `# Audio transcripts\n\n${items
      .map((item) => `- \`${item.key}.wav\`: ${item.text}`)
      .join('\n')}\n`,
  );
  console.log(`${set.kind}: generated=${generated} total=${items.length}`);
}
