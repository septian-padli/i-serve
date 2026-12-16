/**
 * TTS adapter selection lives in the shared AI runtime (`AI_TTS_MODE`), so
 * there is one cached provider matrix and one quota gate per process.
 */
export { getTtsGenerator, setTtsGeneratorForTest } from '../runtime';
export type { TtsGeneratorPort } from './types';
