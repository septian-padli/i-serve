'use client';

import type { ConversationProgress } from '@/contracts/dto/conversation';
import {
  serverEventSchema,
  type ClientEvent,
  type ConnectionTicket,
  type ServerEvent,
} from '@/contracts/dto/realtime';
import type { SessionStatus } from '@/contracts/dto/session';

export type ObjectiveProgressItem = NonNullable<
  ConversationProgress['objectiveProgress']
>[number];

const BINARY_PROTOCOL_VERSION = 1;
const BINARY_HEADER_BYTES = 25;
const INPUT_SAMPLE_RATE_HZ = 16_000;
const OUTPUT_SAMPLE_RATE_HZ = 24_000;
const INPUT_FRAME_SAMPLES = 1600; // 100ms at 16 kHz

export interface DecodedBinaryAudioFrame {
  protocolVersion: number;
  audioSequence: bigint;
  playbackGeneration: bigint;
  captureOffsetMs: bigint;
  payload: Uint8Array;
}

export function encodeBrowserAudioFrame(input: {
  audioSequence: bigint;
  playbackGeneration: bigint;
  captureOffsetMs: bigint;
  payload: Uint8Array;
}): Uint8Array {
  const out = new Uint8Array(BINARY_HEADER_BYTES + input.payload.byteLength);
  const view = new DataView(out.buffer, out.byteOffset, out.byteLength);
  view.setUint8(0, BINARY_PROTOCOL_VERSION);
  view.setBigUint64(1, input.audioSequence, false);
  view.setBigUint64(9, input.playbackGeneration, false);
  view.setBigUint64(17, input.captureOffsetMs, false);
  out.set(input.payload, BINARY_HEADER_BYTES);
  return out;
}

export function decodeBrowserAudioFrame(
  buffer: ArrayBuffer,
): DecodedBinaryAudioFrame | null {
  if (buffer.byteLength <= BINARY_HEADER_BYTES) return null;
  const raw = new Uint8Array(buffer);
  const view = new DataView(raw.buffer, raw.byteOffset, raw.byteLength);
  const protocolVersion = view.getUint8(0);
  if (protocolVersion !== BINARY_PROTOCOL_VERSION) return null;
  return {
    protocolVersion,
    audioSequence: view.getBigUint64(1, false),
    playbackGeneration: view.getBigUint64(9, false),
    captureOffsetMs: view.getBigUint64(17, false),
    payload: raw.subarray(BINARY_HEADER_BYTES),
  };
}

function downsampleToInt16Pcm(
  input: Float32Array,
  inputSampleRate: number,
  targetSampleRate: number,
): Int16Array {
  if (inputSampleRate === targetSampleRate) {
    const pcm = new Int16Array(input.length);
    for (let i = 0; i < input.length; i += 1) {
      const clamped = Math.max(-1, Math.min(1, input[i]));
      pcm[i] = clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff;
    }
    return pcm;
  }

  const ratio = inputSampleRate / targetSampleRate;
  const outputLength = Math.max(1, Math.floor(input.length / ratio));
  const pcm = new Int16Array(outputLength);
  let offsetBuffer = 0;
  for (let i = 0; i < outputLength; i += 1) {
    const nextOffset = Math.min(input.length, Math.round((i + 1) * ratio));
    let sum = 0;
    let count = 0;
    for (let j = offsetBuffer; j < nextOffset; j += 1) {
      sum += input[j];
      count += 1;
    }
    const sample = count > 0 ? sum / count : 0;
    const clamped = Math.max(-1, Math.min(1, sample));
    pcm[i] = clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff;
    offsetBuffer = nextOffset;
  }
  return pcm;
}

export function computeAnalyserVolume(
  analyser: AnalyserNode | null,
  buffer: Uint8Array<ArrayBuffer> | null,
): number {
  if (!analyser || !buffer || buffer.length === 0) return 0;
  analyser.getByteTimeDomainData(buffer);
  let sumSquares = 0;
  for (let i = 0; i < buffer.length; i += 1) {
    const sample = (buffer[i] - 128) / 128;
    sumSquares += sample * sample;
  }
  const rms = Math.sqrt(sumSquares / buffer.length);
  if (!Number.isFinite(rms)) return 0;
  return Math.max(0, Math.min(1, rms));
}

export interface ConversationRealtimeCallbacks {
  onReady?: (
    payload: Extract<ServerEvent, { type: 'ready' }>['payload'],
  ) => void;
  onState?: (status: SessionStatus) => void;
  onAudioAck?: (lastAcceptedAudioSequence: string) => void;
  onPlaybackStart?: (playbackGeneration: string) => void;
  onPlaybackStop?: (
    playbackGeneration: string,
    reason: Extract<
      ServerEvent,
      { type: 'playback_stop' }
    >['payload']['reason'],
  ) => void;
  onPlaybackIdle?: () => void;
  onObjectiveProgress?: (objectives: ObjectiveProgressItem[]) => void;
  onTranscriptDelta?: (payload: {
    speaker: 'student' | 'guest';
    text: string;
    final: boolean;
  }) => void;
  onError?: (payload: {
    code: string;
    message: string;
    retryable: boolean;
  }) => void;
  onTerminal?: (status: SessionStatus) => void;
  onClose?: (event: { code: number; reason: string }) => void;
}

export class ConversationRealtimeClient {
  private socket: WebSocket | null = null;
  private clientSeq = 0n;
  private audioSeq = 0n;
  private openedAtMs = Date.now();
  private stateRevision = '1';
  private connectionEpoch = '0';
  private activePlaybackGen: string | null = null;
  private readonly lastReceivedAudioByGeneration = new Map<string, string>();
  private interruptedGenerations = new Set<string>();
  private startedGenerations = new Set<string>();
  private micRestartTimer: ReturnType<typeof setTimeout> | null = null;
  private micRestartAttempts = 0;
  private micStartToken = 0;

  private pingTimer: ReturnType<typeof setInterval> | null = null;
  private awaitingPong = false;
  private playbackIdleTimer: ReturnType<typeof setTimeout> | null = null;

  private mediaStream: MediaStream | null = null;
  private captureContext: AudioContext | null = null;
  private captureAnalyser: AnalyserNode | null = null;
  private captureAnalyserBuffer: Uint8Array<ArrayBuffer> | null = null;
  private captureProcessor: ScriptProcessorNode | null = null;
  private captureSource: MediaStreamAudioSourceNode | null = null;
  private captureRemainder = new Int16Array(0);
  private micMuted = false;

  private playbackContext: AudioContext | null = null;
  private playbackAnalyser: AnalyserNode | null = null;
  private playbackAnalyserBuffer: Uint8Array<ArrayBuffer> | null = null;
  private playbackFloatScratch: Float32Array<ArrayBuffer> = new Float32Array(0);
  private playbackCursorTime = 0;
  private activePlaybackSources = new Set<AudioBufferSourceNode>();

  constructor(private readonly callbacks: ConversationRealtimeCallbacks) {}

  get currentStateRevision(): string {
    return this.stateRevision;
  }

  get currentPlaybackGeneration(): string | null {
    return this.activePlaybackGen;
  }

  get isOpen(): boolean {
    return this.socket !== null && this.socket.readyState === WebSocket.OPEN;
  }

  hasActivePlaybackAudio(): boolean {
    return Boolean(
      this.activePlaybackGen &&
      this.playbackAnalyser &&
      this.activePlaybackSources.size > 0,
    );
  }

  getInputVolume(): number {
    if (this.micMuted || !this.captureAnalyser) return 0;
    return computeAnalyserVolume(
      this.captureAnalyser,
      this.captureAnalyserBuffer,
    );
  }

  getOutputVolume(): number {
    if (!this.activePlaybackGen || !this.playbackAnalyser) return 0;
    return computeAnalyserVolume(
      this.playbackAnalyser,
      this.playbackAnalyserBuffer,
    );
  }

  connect(ticket: ConnectionTicket): void {
    this.close();
    this.clientSeq = 0n;
    this.audioSeq = 0n;
    this.openedAtMs = Date.now();
    this.interruptedGenerations.clear();
    this.startedGenerations.clear();
    this.lastReceivedAudioByGeneration.clear();
    this.activePlaybackGen = null;
    this.connectionEpoch = '0';
    this.stateRevision = '1';
    this.micRestartAttempts = 0;
    this.stopMicrophone();

    const ws = new WebSocket(ticket.url, ['iserve.conversation.v1']);
    ws.binaryType = 'arraybuffer';
    this.socket = ws;

    ws.onopen = () => {
      if (this.socket !== ws) return;
      this.sendControl({
        type: 'hello',
        sequence: this.nextSeq(),
        payload: {
          protocolVersion: '1.0',
          ticket: ticket.ticket,
          supportedInputFormats: [
            {
              codec: 'pcm_s16le',
              sampleRateHz: INPUT_SAMPLE_RATE_HZ,
              channels: 1,
              frameDurationMs: 100,
            },
          ],
          supportedOutputFormats: [
            {
              codec: 'pcm_s16le',
              sampleRateHz: OUTPUT_SAMPLE_RATE_HZ,
              channels: 1,
              frameDurationMs: 100,
            },
          ],
          resumeAfterServerSequence: null,
        },
      });

      this.awaitingPong = false;
      this.pingTimer = setInterval(() => {
        if (this.isOpen) {
          // A dead network can leave the socket "open" with no close event.
          if (this.awaitingPong) {
            this.close();
            this.callbacks.onClose?.({
              code: 4000,
              reason: 'Heartbeat timeout',
            });
            return;
          }
          this.awaitingPong = true;
          this.sendControl({
            type: 'ping',
            sequence: this.nextSeq(),
            payload: {},
          });
        }
      }, 15_000);
    };

    ws.onmessage = (event) => {
      if (this.socket !== ws) return;
      this.awaitingPong = false;
      if (event.data instanceof ArrayBuffer) {
        this.handleBinaryFrame(event.data);
        return;
      }
      if (typeof event.data === 'string') {
        this.handleTextFrame(event.data);
      }
    };

    ws.onerror = () => {
      if (this.socket !== ws) return;
      this.callbacks.onError?.({
        code: 'PROVIDER_UNAVAILABLE',
        message: 'Realtime voice socket connection error',
        retryable: true,
      });
    };

    ws.onclose = (ev) => {
      if (this.socket !== ws) return;
      this.cleanupSocketResources();
      this.callbacks.onClose?.({ code: ev.code, reason: ev.reason });
    };
  }

  private nextSeq(): string {
    this.clientSeq += 1n;
    return this.clientSeq.toString();
  }

  private sendControl(event: ClientEvent): void {
    if (!this.socket || this.socket.readyState !== WebSocket.OPEN) return;
    this.socket.send(JSON.stringify(event));
  }

  private handleTextFrame(raw: string): void {
    let parsedJson: unknown;
    try {
      parsedJson = JSON.parse(raw);
    } catch {
      return;
    }

    const validated = serverEventSchema.safeParse(parsedJson);
    if (!validated.success) return;

    const ev = validated.data;
    switch (ev.type) {
      case 'ready':
        this.stateRevision = ev.payload.stateRevision;
        this.connectionEpoch = ev.payload.connectionEpoch;
        this.callbacks.onReady?.(ev.payload);
        break;
      case 'state':
        this.stateRevision = ev.payload.status.stateRevision;
        this.callbacks.onState?.(ev.payload.status);
        break;
      case 'audio_ack':
        this.callbacks.onAudioAck?.(ev.payload.lastAcceptedAudioSequence);
        break;
      case 'playback_start': {
        const gen = ev.payload.playbackGeneration;
        if (this.interruptedGenerations.has(gen)) break;
        this.startedGenerations.add(gen);
        this.activePlaybackGen = gen;
        this.lastReceivedAudioByGeneration.delete(gen);
        this.callbacks.onPlaybackStart?.(gen);
        break;
      }
      case 'playback_stop':
        this.interruptedGenerations.add(ev.payload.playbackGeneration);
        this.startedGenerations.delete(ev.payload.playbackGeneration);
        this.lastReceivedAudioByGeneration.delete(
          ev.payload.playbackGeneration,
        );
        if (this.activePlaybackGen === ev.payload.playbackGeneration) {
          this.activePlaybackGen = null;
        }
        this.stopPlaybackAudio();
        this.callbacks.onPlaybackStop?.(
          ev.payload.playbackGeneration,
          ev.payload.reason,
        );
        break;
      case 'objective_progress':
        this.callbacks.onObjectiveProgress?.(ev.payload.objectives);
        break;
      case 'transcript_delta':
        this.callbacks.onTranscriptDelta?.(ev.payload);
        break;
      case 'error':
        this.callbacks.onError?.({
          code: ev.payload.code,
          message: ev.payload.message,
          retryable: ev.payload.retryable,
        });
        break;
      case 'terminal':
        this.stateRevision = ev.payload.status.stateRevision;
        this.stopMicrophone();
        this.stopPlaybackAudio();
        this.activePlaybackGen = null;
        this.callbacks.onTerminal?.(ev.payload.status);
        break;
      case 'pong':
        break;
    }
  }

  private handleBinaryFrame(buffer: ArrayBuffer): void {
    const frame = decodeBrowserAudioFrame(buffer);
    if (!frame) return;
    const gen = frame.playbackGeneration.toString();
    if (
      this.interruptedGenerations.has(gen) ||
      !this.startedGenerations.has(gen)
    ) {
      // Stale generation, pre-playback frame, or frame arriving after stop.
      return;
    }
    if (this.activePlaybackGen !== null && this.activePlaybackGen !== gen) {
      return;
    }
    if (this.activePlaybackGen === null) {
      // The idle timer only marks the turn quiet; a later frame of the same
      // non-interrupted generation must still play rather than be dropped.
      this.activePlaybackGen = gen;
    }

    this.playOutputPcm(frame.payload);
    this.lastReceivedAudioByGeneration.set(gen, frame.audioSequence.toString());

    if (this.playbackIdleTimer) {
      clearTimeout(this.playbackIdleTimer);
    }
    const remainingPlaybackMs = this.playbackContext
      ? Math.max(
          600,
          Math.round(
            (this.playbackCursorTime - this.playbackContext.currentTime) * 1000,
          ) + 150,
        )
      : 600;
    this.playbackIdleTimer = setTimeout(() => {
      if (this.activePlaybackGen === gen) {
        const lastSequence = this.lastReceivedAudioByGeneration.get(gen);
        if (lastSequence !== undefined) {
          this.sendControl({
            type: 'playback_ack',
            sequence: this.nextSeq(),
            payload: {
              playbackGeneration: gen,
              lastPlayedAudioSequence: lastSequence,
            },
          });
        }
        this.activePlaybackGen = null;
        this.callbacks.onPlaybackIdle?.();
      }
    }, remainingPlaybackMs);
  }

  private playOutputPcm(payload: Uint8Array): void {
    if (typeof window === 'undefined' || !('AudioContext' in window)) {
      return;
    }
    const sampleCount = Math.floor(payload.byteLength / 2);
    if (sampleCount === 0) return;

    this.playbackContext ??= new window.AudioContext({
      sampleRate: OUTPUT_SAMPLE_RATE_HZ,
    });
    const ctx = this.playbackContext;
    if (ctx.state === 'suspended') {
      void ctx.resume();
    }

    const view = new DataView(
      payload.buffer,
      payload.byteOffset,
      sampleCount * 2,
    );
    if (this.playbackFloatScratch.length < sampleCount) {
      this.playbackFloatScratch = new Float32Array(sampleCount);
    }
    const floatSamples = this.playbackFloatScratch.subarray(0, sampleCount);
    for (let i = 0; i < sampleCount; i += 1) {
      floatSamples[i] = view.getInt16(i * 2, true) / 0x8000;
    }

    const audioBuffer = ctx.createBuffer(1, sampleCount, OUTPUT_SAMPLE_RATE_HZ);
    audioBuffer.copyToChannel(floatSamples, 0);

    if (!this.playbackAnalyser && typeof ctx.createAnalyser === 'function') {
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      analyser.smoothingTimeConstant = 0.8;
      analyser.connect(ctx.destination);
      this.playbackAnalyser = analyser;
      this.playbackAnalyserBuffer = new Uint8Array(
        analyser.frequencyBinCount || analyser.fftSize || 128,
      );
    }

    const source = ctx.createBufferSource();
    source.buffer = audioBuffer;
    if (this.playbackAnalyser) {
      source.connect(this.playbackAnalyser);
    } else {
      source.connect(ctx.destination);
    }

    const startAt = Math.max(ctx.currentTime, this.playbackCursorTime);
    this.playbackCursorTime = startAt + audioBuffer.duration;
    this.activePlaybackSources.add(source);
    source.onended = () => {
      this.activePlaybackSources.delete(source);
    };
    source.start(startAt);
  }

  private stopPlaybackAudio(): void {
    if (this.playbackIdleTimer) {
      clearTimeout(this.playbackIdleTimer);
      this.playbackIdleTimer = null;
    }
    for (const source of this.activePlaybackSources) {
      try {
        source.stop();
      } catch {
        // Ignore already-stopped nodes.
      }
    }
    this.activePlaybackSources.clear();
    if (this.playbackContext) {
      this.playbackCursorTime = this.playbackContext.currentTime;
    }
  }

  async startMicrophone(): Promise<
    { ok: true } | { ok: false; reason: string }
  > {
    this.clearMicRestartTimer();
    this.micRestartAttempts = 0;
    return this.startMicrophoneInternal();
  }
  private async startMicrophoneInternal(): Promise<
    { ok: true } | { ok: false; reason: string }
  > {
    this.clearMicRestartTimer();
    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices?.getUserMedia ||
      typeof window === 'undefined' ||
      !('AudioContext' in window)
    ) {
      return {
        ok: false,
        reason:
          'Browser microphone capture is not supported in this environment.',
      };
    }
    const token = ++this.micStartToken;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          channelCount: 1,
          echoCancellation: true,
          noiseSuppression: true,
        },
      });
      if (token !== this.micStartToken) {
        for (const track of stream.getTracks()) track.stop();
        return { ok: false, reason: 'Microphone start was cancelled.' };
      }
      this.mediaStream = stream;
      for (const track of stream.getTracks()) {
        if (typeof track.addEventListener !== 'function') continue;
        track.addEventListener('ended', () => {
          if (this.mediaStream === stream) {
            this.handleMicrophoneInterrupted();
          }
        });
      }

      const ctx = new window.AudioContext();
      this.captureContext = ctx;
      const source = ctx.createMediaStreamSource(stream);
      this.captureSource = source;
      if (typeof ctx.createAnalyser === 'function') {
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 256;
        analyser.smoothingTimeConstant = 0.8;
        source.connect(analyser);
        this.captureAnalyser = analyser;
        this.captureAnalyserBuffer = new Uint8Array(
          analyser.frequencyBinCount || analyser.fftSize || 128,
        );
      }
      const processor = ctx.createScriptProcessor(4096, 1, 1);
      this.captureProcessor = processor;

      processor.onaudioprocess = (event) => {
        if (this.micMuted || !this.isOpen) return;
        const input = event.inputBuffer.getChannelData(0);
        const resampled = downsampleToInt16Pcm(
          input,
          ctx.sampleRate,
          INPUT_SAMPLE_RATE_HZ,
        );
        this.pushPcmSamples(resampled);
      };

      source.connect(processor);
      processor.connect(ctx.destination);
      return { ok: true };
    } catch (err) {
      return {
        ok: false,
        reason:
          err instanceof Error
            ? err.message
            : 'Microphone permission was denied or unavailable.',
      };
    }
  }

  setMicMuted(muted: boolean): void {
    this.micMuted = muted;
    if (!muted) this.clearMicRestartTimer();
  }

  handleMicrophoneInterrupted(): void {
    if (!this.mediaStream) return;
    this.releaseMicrophoneResources();
    this.scheduleMicRestart();
  }

  private pushPcmSamples(samples: Int16Array): void {
    const merged = new Int16Array(
      this.captureRemainder.length + samples.length,
    );
    merged.set(this.captureRemainder, 0);
    merged.set(samples, this.captureRemainder.length);

    let offset = 0;
    while (offset + INPUT_FRAME_SAMPLES <= merged.length) {
      const frameSamples = merged.subarray(
        offset,
        offset + INPUT_FRAME_SAMPLES,
      );
      const bytes = new Uint8Array(
        frameSamples.buffer,
        frameSamples.byteOffset,
        frameSamples.byteLength,
      );
      this.sendPcmChunk(bytes);
      offset += INPUT_FRAME_SAMPLES;
    }

    this.captureRemainder = merged.slice(offset);
  }

  private sendPcmChunk(pcmBytes: Uint8Array): void {
    if (!this.socket || this.socket.readyState !== WebSocket.OPEN) return;
    if (pcmBytes.byteLength === 0) return;

    this.audioSeq += 1n;
    const frame = encodeBrowserAudioFrame({
      audioSequence: this.audioSeq,
      playbackGeneration: 0n,
      captureOffsetMs: BigInt(Math.max(0, Date.now() - this.openedAtMs)),
      payload: pcmBytes,
    });
    this.socket.send(frame);
  }

  sendSimulatedSpeechTurn(frameCount = 2): void {
    const samples = new Int16Array(INPUT_FRAME_SAMPLES);
    for (let i = 0; i < samples.length; i += 1) {
      samples[i] = Math.round(
        Math.sin((2 * Math.PI * 440 * i) / INPUT_SAMPLE_RATE_HZ) * 3200,
      );
    }
    const bytes = new Uint8Array(samples.buffer);
    for (let f = 0; f < frameCount; f += 1) {
      this.sendPcmChunk(bytes);
    }
  }

  private clearMicRestartTimer(): void {
    if (this.micRestartTimer !== null) {
      clearTimeout(this.micRestartTimer);
      this.micRestartTimer = null;
    }
  }

  private scheduleMicRestart(): void {
    this.clearMicRestartTimer();
    if (this.micRestartAttempts >= 2 || !this.isOpen) return;
    const delayMs = 150 * (this.micRestartAttempts + 1);
    this.micRestartAttempts += 1;
    this.micRestartTimer = setTimeout(() => {
      this.micRestartTimer = null;
      if (!this.isOpen) return;
      void this.startMicrophoneInternal().then((result) => {
        if (result.ok) {
          this.micRestartAttempts = 0;
          return;
        }
        if (result.reason === 'Microphone start was cancelled.') return;
        if (this.micRestartAttempts < 2 && this.isOpen) {
          this.scheduleMicRestart();
          return;
        }
        this.micRestartAttempts = 0;
        this.callbacks.onError?.({
          code: 'MICROPHONE_UNAVAILABLE',
          message: result.reason,
          retryable: true,
        });
      });
    }, delayMs);
  }

  private releaseMicrophoneResources(): void {
    if (this.captureProcessor) {
      this.captureProcessor.disconnect();
      this.captureProcessor.onaudioprocess = null;
      this.captureProcessor = null;
    }
    if (this.captureAnalyser) {
      this.captureAnalyser.disconnect?.();
      this.captureAnalyser = null;
    }
    this.captureAnalyserBuffer = null;
    if (this.captureSource) {
      this.captureSource.disconnect();
      this.captureSource = null;
    }
    if (this.captureContext) {
      void this.captureContext.close();
      this.captureContext = null;
    }
    if (this.mediaStream) {
      for (const track of this.mediaStream.getTracks()) {
        track.stop();
      }
      this.mediaStream = null;
    }
    this.captureRemainder = new Int16Array(0);
  }

  stopMicrophone(): void {
    this.clearMicRestartTimer();
    this.micRestartAttempts = 0;
    this.micStartToken += 1;
    this.releaseMicrophoneResources();
  }

  interrupt(playbackGeneration?: string): void {
    const target = playbackGeneration ?? this.activePlaybackGen;
    if (!target) return;
    this.interruptedGenerations.add(target);
    this.stopPlaybackAudio();
    this.sendControl({
      type: 'interrupt',
      sequence: this.nextSeq(),
      payload: { playbackGeneration: target },
    });
  }

  finish(expectedStateRevision = this.stateRevision): void {
    this.stopMicrophone();
    this.sendControl({
      type: 'finish',
      sequence: this.nextSeq(),
      payload: { expectedStateRevision },
    });
  }

  cancel(expectedStateRevision = this.stateRevision): void {
    this.stopMicrophone();
    this.stopPlaybackAudio();
    this.sendControl({
      type: 'cancel',
      sequence: this.nextSeq(),
      payload: { expectedStateRevision },
    });
  }

  private cleanupSocketResources(): void {
    this.clearMicRestartTimer();
    this.micRestartAttempts = 0;
    if (this.pingTimer) {
      clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
    this.stopMicrophone();
    this.stopPlaybackAudio();
    if (this.playbackAnalyser) {
      this.playbackAnalyser.disconnect?.();
      this.playbackAnalyser = null;
    }
    this.playbackAnalyserBuffer = null;
    if (this.playbackContext) {
      void this.playbackContext.close();
      this.playbackContext = null;
    }
    this.activePlaybackGen = null;
    this.playbackCursorTime = 0;
    this.socket = null;
  }

  close(): void {
    const ws = this.socket;
    this.cleanupSocketResources();
    if (
      ws &&
      (ws.readyState === WebSocket.OPEN ||
        ws.readyState === WebSocket.CONNECTING)
    ) {
      ws.close(1000, 'Client closed');
    }
  }
}
