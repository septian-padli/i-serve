import { createHash } from 'node:crypto';
import type { TtsAudioKind } from '../../src/infrastructure/ai/tts/types';
import { SEED_UNITS } from './seed-content';

export interface StagingAudioEntry {
  sourceDigest: string;
  sha256: string;
  byteSize: number;
  durationMs: number;
  model: string;
  voice: string;
}

export type StagingAudioManifest = Record<string, StagingAudioEntry>;

export interface StagingAudioSet {
  dir: URL;
  kind: TtsAudioKind;
  /** Overrides `GEMINI_TTS_MODEL` when this set is generated. */
  model?: string;
  /** `key` names the audio file and the manifest entry. */
  items(): { key: string; text: string }[];
}

/** Catch the Point questions, one file per academic source key. */
export const QUESTION_AUDIO: StagingAudioSet = {
  dir: new URL('./fixtures/audio/catch-the-point/', import.meta.url),
  kind: 'activity_question_audio',
  items() {
    const items = SEED_UNITS.flatMap((unit) =>
      unit.scenarios.flatMap((scenario) =>
        (scenario.activity?.questions ?? []).map((question) => ({
          key: question.sourceKey,
          text: question.questionText,
        })),
      ),
    );
    if (new Set(items.map((item) => item.key)).size !== items.length) {
      throw new Error('Catch the Point source keys must be unique');
    }
    return items;
  },
};

/** A readable, collision-free file name for one vocabulary reference. */
export function vocabAudioKey(text: string): string {
  const slug = text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 48)
    .replace(/-$/, '');
  return `${slug}-${createHash('sha256').update(text).digest('hex').slice(0, 6)}`;
}

/** Language Boost references; scenarios that share a text share its file. */
export const VOCAB_AUDIO: StagingAudioSet = {
  dir: new URL('./fixtures/audio/language-boost/', import.meta.url),
  kind: 'vocab_example_audio',
  // The Flash-Lite daily quota ran out; files made before that are kept.
  model: 'gemini-3.8-flash-tts',
  items() {
    const texts = new Set(
      SEED_UNITS.flatMap((unit) =>
        unit.scenarios.flatMap((scenario) =>
          (scenario.vocabFocus?.references ?? []).map(
            (reference) => reference.referenceText,
          ),
        ),
      ),
    );
    return [...texts].map((text) => ({ key: vocabAudioKey(text), text }));
  },
};

export async function readStagingAudioManifest(
  set: StagingAudioSet,
): Promise<StagingAudioManifest> {
  const file = Bun.file(new URL('manifest.json', set.dir));
  return (await file.exists())
    ? ((await file.json()) as StagingAudioManifest)
    : {};
}
