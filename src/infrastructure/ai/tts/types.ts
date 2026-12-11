export type TtsAudioKind = 'activity_question_audio' | 'vocab_example_audio';

export interface TtsSynthesisInput {
  text: string;
  kind: TtsAudioKind;
  voiceKey?: string;
}

export interface TtsSynthesisResult {
  audioBytes: Uint8Array;
  contentType: string;
  sha256: string;
  sourceDigest: string;
  generationMetadata: Record<string, unknown>;
}

/**
 * Port for generating reference TTS audio for Activity questions and Vocab
 * items. Live Gemini TTS (`O-11`) plugs into this interface.
 */
export interface TtsGeneratorPort {
  synthesize(input: TtsSynthesisInput): Promise<TtsSynthesisResult>;
}
