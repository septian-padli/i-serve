import type { AudioFormat } from '../../../contracts/dto';
import type {
  EndConversationSignal,
  ObjectiveSignal,
  SimulationEventReport,
} from './objective-tool';
export type {
  EndConversationReason,
  EndConversationSignal,
  ObjectiveEvidenceRef,
  ObjectiveSignal,
  ObjectiveSignalStatus,
  SimulationEventReport,
} from './objective-tool';

export interface LiveSessionConfig {
  sessionId: string;
  sessionSlug: string;
  systemInstruction: string;
  initiator: 'student' | 'ai';
  inputFormat: AudioFormat;
  outputFormat: AudioFormat;
  resumptionHandle?: string | null;
}

export interface ProviderMessageMeta {
  /** Monotonic id for one provider tool-call message. */
  providerMessageId: number;
}

export interface LiveSessionCallbacks {
  onTurnStart: () => void;
  onAudioChunk: (pcmOutput: Uint8Array) => void;
  onTurnComplete: () => void;
  onInterrupted: () => void;
  onInputTranscript: (text: string, final: boolean) => void;
  onOutputTranscript: (text: string, final: boolean) => void;
  onSimulationEvent?: (
    event: SimulationEventReport,
    meta?: ProviderMessageMeta,
  ) => void | Promise<void>;
  onObjectiveSignal: (
    signal: ObjectiveSignal,
    meta?: ProviderMessageMeta,
  ) => void | Promise<void>;
  onEndConversation?: (
    signal: EndConversationSignal,
    meta?: ProviderMessageMeta,
  ) => void | Promise<void>;
  onResumptionUpdate: (update: {
    newHandle: string;
    resumable: boolean;
  }) => void;
  onGoAway: (timeLeftMs?: number) => void;
  onError: (error: {
    code: 'PROVIDER_UNAVAILABLE' | 'TECHNICAL_FAILURE';
    message: string;
    retryable: boolean;
  }) => void;
}

export interface LiveSessionHandle {
  sendAudio(pcmInput: Uint8Array): Promise<void>;
  triggerAiGreeting(): Promise<void>;
  cancelCurrentResponse(): Promise<void>;
  close(): Promise<void>;
}

/** Boundary adapter for interactive voice providers (Gemini Live / Mock). */
export interface LiveAdapter {
  connect(
    config: LiveSessionConfig,
    callbacks: LiveSessionCallbacks,
  ): Promise<LiveSessionHandle>;
}
