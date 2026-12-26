import { SEED_UNITS } from './seed-content';

export const QUESTION_AUDIO_DIR = new URL(
  './fixtures/audio/catch-the-point/',
  import.meta.url,
);

export interface QuestionAudioEntry {
  sourceDigest: string;
  sha256: string;
  byteSize: number;
  durationMs: number;
  model: string;
  voice: string;
}

export type QuestionAudioManifest = Record<string, QuestionAudioEntry>;

/** Every seeded Catch the Point question; `sourceKey` names its audio file. */
export function seedQuestions() {
  const questions = SEED_UNITS.flatMap((unit) =>
    unit.scenarios.flatMap((scenario) => scenario.activity?.questions ?? []),
  );
  const keys = new Set(questions.map((question) => question.sourceKey));
  if (keys.size !== questions.length) {
    throw new Error('Catch the Point source keys must be unique');
  }
  return questions;
}

export async function readQuestionAudioManifest(): Promise<QuestionAudioManifest> {
  const file = Bun.file(new URL('manifest.json', QUESTION_AUDIO_DIR));
  return (await file.exists())
    ? ((await file.json()) as QuestionAudioManifest)
    : {};
}
