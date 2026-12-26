/**
 * Generates the committed Catch the Point question audio with real Gemini TTS.
 *
 * Usage: bun --env-file=.env.gemini scripts/database/generate-question-audio.ts
 *
 * Items whose text, model and voice already match the manifest are skipped, so
 * an interrupted run resumes where it stopped. To redo one item, delete its WAV.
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
  QUESTION_AUDIO_DIR,
  readQuestionAudioManifest,
  seedQuestions,
  type QuestionAudioEntry,
} from './question-audio-fixtures';

const apiKey = process.env.GEMINI_API_KEY?.trim();
const model = process.env.GEMINI_TTS_MODEL?.trim();
if (!apiKey || !model) {
  throw new Error('GEMINI_API_KEY and GEMINI_TTS_MODEL are required');
}
const voice = DEFAULT_GEMINI_TTS_VOICE;

const generator = new GeminiTtsGenerator({
  apiKey,
  model,
  voice,
  timeoutMs: 60_000,
  requestsPerMinute: 9,
  maxQueueWaitMs: 120_000,
});

const questions = seedQuestions();
const manifest = await readQuestionAudioManifest();
await mkdir(QUESTION_AUDIO_DIR, { recursive: true });

async function synthesize(text: string): Promise<TtsSynthesisResult> {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await generator.synthesize({
        text,
        kind: 'activity_question_audio',
      });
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

let generated = 0;
for (const { sourceKey, questionText } of questions) {
  const sourceDigest = computeTtsSourceDigest({
    text: questionText,
    kind: 'activity_question_audio',
  });
  const file = Bun.file(new URL(`${sourceKey}.wav`, QUESTION_AUDIO_DIR));
  const existing = manifest[sourceKey];
  if (
    existing?.sourceDigest === sourceDigest &&
    existing.model === model &&
    existing.voice === voice &&
    (await file.exists())
  ) {
    continue;
  }
  const result = await synthesize(questionText);
  await Bun.write(file, result.audioBytes);
  const audio = result.generationMetadata.audio as { durationMs: number };
  manifest[sourceKey] = {
    sourceDigest,
    sha256: createHash('sha256').update(result.audioBytes).digest('hex'),
    byteSize: result.audioBytes.byteLength,
    durationMs: audio.durationMs,
    model,
    voice,
  } satisfies QuestionAudioEntry;
  await Bun.write(
    new URL('manifest.json', QUESTION_AUDIO_DIR),
    `${JSON.stringify(manifest, null, 2)}\n`,
  );
  generated += 1;
  console.log(`${sourceKey} ${audio.durationMs}ms`);
}

await Bun.write(
  new URL('transcripts.md', QUESTION_AUDIO_DIR),
  `# Catch the Point audio transcripts\n\n${questions
    .map((q) => `- \`${q.sourceKey}.wav\`: ${q.questionText}`)
    .join('\n')}\n`,
);
console.log(`generated=${generated} total=${questions.length}`);
