import type {
  ActivitySession,
  AnswerSubmission,
  AudioAccess,
  HistoryPage,
  Problem,
  SessionCreate,
} from '@/contracts/dto';
import {
  ApiProblemError,
  makeIdempotencyKey,
  requestJson,
  type EtagResult,
} from '@/features/learning-content/api-client';
import {
  m03Client,
  type HistoryQueryParams,
} from '@/features/conversation/api-client';

export { ApiProblemError, type EtagResult };

export function createSyntheticWavBlob(durationMs = 400): Blob {
  const sampleRate = 16_000;
  const numSamples = Math.max(1, Math.floor((sampleRate * durationMs) / 1000));
  const dataSize = numSamples * 2;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);

  const writeStr = (offset: number, value: string) => {
    for (let i = 0; i < value.length; i += 1) {
      view.setUint8(offset + i, value.charCodeAt(i));
    }
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, dataSize, true);

  for (let i = 0; i < numSamples; i += 1) {
    const sample = Math.round(
      Math.sin((2 * Math.PI * 440 * i) / sampleRate) * 4000,
    );
    view.setInt16(44 + i * 2, sample, true);
  }

  return new Blob([buffer], { type: 'audio/wav' });
}

const MAX_RECORDED_WAV_BYTES = 10 * 1024 * 1024;
const PREFERRED_RECORDER_MIME_TYPES = [
  'audio/webm;codecs=opus',
  'audio/webm',
  'audio/mp4',
  'audio/ogg;codecs=opus',
] as const;

type AudioContextConstructor = new () => AudioContext;

function getAudioContextConstructor(): AudioContextConstructor | null {
  if (typeof window === 'undefined') return null;
  const candidate =
    (
      window as typeof window & {
        webkitAudioContext?: AudioContextConstructor;
      }
    ).AudioContext ??
    (
      window as typeof window & {
        webkitAudioContext?: AudioContextConstructor;
      }
    ).webkitAudioContext;
  return candidate ?? null;
}

function pickRecorderMimeType(): string | undefined {
  if (typeof MediaRecorder.isTypeSupported !== 'function') return undefined;
  for (const candidate of PREFERRED_RECORDER_MIME_TYPES) {
    if (MediaRecorder.isTypeSupported(candidate)) return candidate;
  }
  return undefined;
}

async function decodeRecordedAudio(bytes: ArrayBuffer): Promise<AudioBuffer> {
  const AudioCtor = getAudioContextConstructor();
  if (!AudioCtor) throw new Error('Web Audio API is unavailable.');
  const context = new AudioCtor();
  try {
    return await new Promise<AudioBuffer>((resolve, reject) => {
      const result = context.decodeAudioData(
        bytes,
        (buffer) => resolve(buffer),
        (error) => reject(error ?? new Error('Audio decoding failed.')),
      );
      if (result && typeof result.then === 'function') {
        result.then(resolve, reject);
      }
    });
  } finally {
    try {
      await context.close();
    } catch {
      // A closed context is safe to ignore.
    }
  }
}

const TARGET_WAV_SAMPLE_RATE = 16_000;

function resampleMonoLinear(
  source: Float32Array,
  sourceRate: number,
  targetRate: number,
): Float32Array {
  if (source.length === 0 || sourceRate <= 0 || sourceRate === targetRate) {
    return source;
  }
  const ratio = sourceRate / targetRate;
  const outputLength = Math.max(1, Math.round(source.length / ratio));
  const output = new Float32Array(outputLength);
  for (let i = 0; i < outputLength; i += 1) {
    const srcIndex = i * ratio;
    const left = Math.floor(srcIndex);
    const right = Math.min(source.length - 1, left + 1);
    const frac = srcIndex - left;
    output[i] = source[left] * (1 - frac) + source[right] * frac;
  }
  return output;
}

function encodeMonoPcmWav(buffer: AudioBuffer): Blob {
  const sourceFrames = buffer.length;
  const channelData: Float32Array[] = [];
  for (let channel = 0; channel < buffer.numberOfChannels; channel += 1) {
    channelData.push(buffer.getChannelData(channel));
  }
  const monoSource = new Float32Array(sourceFrames);
  const channelCount = Math.max(1, channelData.length);
  for (let frame = 0; frame < sourceFrames; frame += 1) {
    let sum = 0;
    for (const channel of channelData) sum += channel[frame] ?? 0;
    monoSource[frame] = sum / channelCount;
  }

  const sampleRate =
    buffer.sampleRate > TARGET_WAV_SAMPLE_RATE
      ? TARGET_WAV_SAMPLE_RATE
      : buffer.sampleRate;
  const samples =
    sampleRate === buffer.sampleRate
      ? monoSource
      : resampleMonoLinear(monoSource, buffer.sampleRate, sampleRate);

  const frames = samples.length;
  const dataSize = frames * 2;
  const out = new ArrayBuffer(44 + dataSize);
  const view = new DataView(out);
  const writeStr = (offset: number, value: string) => {
    for (let i = 0; i < value.length; i += 1) {
      view.setUint8(offset + i, value.charCodeAt(i));
    }
  };
  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, dataSize, true);

  for (let frame = 0; frame < frames; frame += 1) {
    const clamped = Math.max(-1, Math.min(1, samples[frame] ?? 0));
    view.setInt16(
      44 + frame * 2,
      clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff,
      true,
    );
  }
  return new Blob([out], { type: 'audio/wav' });
}

export class BrowserAudioRecorder {
  private stream: MediaStream | null = null;
  private recorder: MediaRecorder | null = null;
  private chunks: BlobPart[] = [];
  private startToken = 0;
  private starting = false;
  /** Verified PCM WAV duration of the last completed recording. */
  lastDurationMs: number | null = null;
  /** Machine-readable reason when start or conversion failed. */
  lastError: string | null = null;

  /** Active microphone stream while recording, for live waveform visualization. */
  get activeStream(): MediaStream | null {
    return this.stream;
  }

  async start(): Promise<{ ok: true } | { ok: false; reason: string }> {
    if (this.starting || this.recorder) {
      return { ok: false, reason: 'Recording is already in progress.' };
    }
    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices?.getUserMedia ||
      typeof MediaRecorder === 'undefined'
    ) {
      this.lastError = 'media_recorder_unavailable';
      return {
        ok: false,
        reason: 'Browser MediaRecorder is unavailable in this environment.',
      };
    }
    this.starting = true;
    this.lastError = null;
    const token = ++this.startToken;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (token !== this.startToken) {
        for (const track of stream.getTracks()) track.stop();
        return { ok: false, reason: 'Recording was cancelled.' };
      }
      this.stream = stream;
      this.chunks = [];
      const mimeType = pickRecorderMimeType();
      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType })
        : new MediaRecorder(stream);
      this.recorder = recorder;
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) {
          this.chunks.push(ev.data);
        }
      };
      recorder.onerror = () => {
        this.lastError = 'recording_failed';
      };
      recorder.start();
      return { ok: true };
    } catch (err) {
      this.cleanup();
      this.lastError = 'microphone_unavailable';
      return {
        ok: false,
        reason:
          err instanceof Error
            ? err.message
            : 'Microphone permission denied or unavailable.',
      };
    } finally {
      this.starting = false;
    }
  }

  /**
   * Stops the capture, releases the microphone and converts the browser codec
   * output to PCM WAV so the server can verify and measure actual media bytes.
   * An empty blob signals failure; `lastError` explains why.
   */
  async stop(): Promise<Blob> {
    const recorder = this.recorder;
    if (!recorder || recorder.state === 'inactive') {
      this.cleanup();
      this.lastError = this.lastError ?? 'no_active_recording';
      this.lastDurationMs = null;
      return new Blob([], { type: 'audio/wav' });
    }

    const mimeType = recorder.mimeType || 'audio/webm';
    const chunks = await new Promise<BlobPart[]>((resolve) => {
      let settled = false;
      const finish = () => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve(this.chunks);
      };
      const timer = setTimeout(finish, 3000);
      recorder.onstop = finish;
      recorder.onerror = () => {
        this.lastError = 'recording_failed';
        finish();
      };
      try {
        recorder.stop();
      } catch {
        this.lastError = 'recording_stop_failed';
        finish();
      }
    });
    this.cleanup();

    const rawBlob = new Blob(chunks, { type: mimeType });
    if (rawBlob.size === 0) {
      this.lastError = this.lastError ?? 'empty_recording';
      this.lastDurationMs = null;
      return new Blob([], { type: 'audio/wav' });
    }
    try {
      const decoded = await decodeRecordedAudio(await rawBlob.arrayBuffer());
      if (
        decoded.numberOfChannels < 1 ||
        decoded.length === 0 ||
        decoded.sampleRate < 8000 ||
        decoded.sampleRate > 96000
      ) {
        this.lastError = 'unsupported_recording_format';
        this.lastDurationMs = null;
        return new Blob([], { type: 'audio/wav' });
      }
      const wav = encodeMonoPcmWav(decoded);
      if (wav.size > MAX_RECORDED_WAV_BYTES) {
        this.lastError = 'recording_too_large';
        this.lastDurationMs = null;
        return new Blob([], { type: 'audio/wav' });
      }
      this.lastDurationMs = Math.round(
        (decoded.length / decoded.sampleRate) * 1000,
      );
      return wav;
    } catch {
      this.lastError = 'unsupported_recording_format';
      this.lastDurationMs = null;
      return new Blob([], { type: 'audio/wav' });
    }
  }

  cleanup(): void {
    this.startToken += 1;
    if (this.recorder) {
      const recorder = this.recorder;
      recorder.onstop = null;
      recorder.onerror = null;
      recorder.ondataavailable = null;
      this.recorder = null;
      try {
        if (recorder.state !== 'inactive') recorder.stop();
      } catch {
        // The browser may already have released the recorder.
      }
    }
    if (this.stream) {
      for (const track of this.stream.getTracks()) {
        track.stop();
      }
      this.stream = null;
    }
    this.chunks = [];
  }
}

export const m04Client = {
  createActivitySession(
    body: Omit<SessionCreate, 'activityType'>,
    idempotencyKey = makeIdempotencyKey('act'),
  ): Promise<EtagResult<ActivitySession>> {
    return requestJson<ActivitySession>('/api/v1/sessions', {
      method: 'POST',
      headers: { 'idempotency-key': idempotencyKey },
      body: JSON.stringify({ ...body, activityType: 'activity' }),
    });
  },

  getActivitySession(
    sessionSlug: string,
  ): Promise<EtagResult<ActivitySession>> {
    return requestJson<ActivitySession>(
      `/api/v1/sessions/${encodeURIComponent(sessionSlug)}`,
    );
  },

  playQuestionAudio(
    sessionSlug: string,
    position: number,
    etag: string,
  ): Promise<EtagResult<AudioAccess>> {
    return requestJson<AudioAccess>(
      `/api/v1/sessions/${encodeURIComponent(sessionSlug)}/activity/questions/${position}/audio`,
      {
        method: 'POST',
        headers: { 'if-match': etag },
      },
    );
  },

  async submitAnswer(
    sessionSlug: string,
    position: number,
    etag: string,
    audioBlob: Blob,
    idempotencyKey = makeIdempotencyKey('ans'),
    durationMs: number | null = null,
  ): Promise<EtagResult<AnswerSubmission>> {
    const extension = audioBlob.type.includes('wav')
      ? 'wav'
      : audioBlob.type.includes('ogg')
        ? 'ogg'
        : audioBlob.type.includes('mp4')
          ? 'm4a'
          : 'webm';
    const formData = new FormData();
    formData.append('audio', audioBlob, `slot-${position}.${extension}`);
    if (durationMs !== null) {
      formData.append('durationMs', String(Math.round(durationMs)));
    }

    const response = await fetch(
      `/api/v1/sessions/${encodeURIComponent(sessionSlug)}/activity/questions/${position}/answers`,
      {
        method: 'POST',
        credentials: 'same-origin',
        cache: 'no-store',
        headers: {
          'if-match': etag,
          'idempotency-key': idempotencyKey,
        },
        body: formData,
      },
    );

    if (!response.ok) {
      let payload: Partial<Problem> = {};
      try {
        payload = (await response.json()) as Partial<Problem>;
      } catch {
        // Ignore malformed error body
      }
      throw new ApiProblemError({
        ...payload,
        status: response.status,
        message: response.statusText,
      });
    }

    const data = (await response.json()) as AnswerSubmission;
    return {
      data,
      etag: response.headers.get('etag'),
    };
  },

  async submitBooleanAnswer(
    sessionSlug: string,
    position: number,
    etag: string,
    value: boolean,
    idempotencyKey = makeIdempotencyKey('bool'),
  ): Promise<EtagResult<AnswerSubmission>> {
    return requestJson<AnswerSubmission>(
      `/api/v1/sessions/${encodeURIComponent(sessionSlug)}/activity/questions/${position}/answers`,
      {
        method: 'POST',
        headers: {
          'if-match': etag,
          'idempotency-key': idempotencyKey,
          'content-type': 'application/json',
        },
        body: JSON.stringify({ value }),
      },
    );
  },

  async getAnswer(
    sessionSlug: string,
    position: number,
    submissionNo: number,
  ): Promise<AnswerSubmission> {
    const { data } = await requestJson<AnswerSubmission>(
      `/api/v1/sessions/${encodeURIComponent(sessionSlug)}/activity/questions/${position}/answers/${submissionNo}`,
    );
    return data;
  },

  listOwnHistory(params: HistoryQueryParams): Promise<HistoryPage> {
    return m03Client.listHistory(params);
  },

  async lookupAnswer(
    sessionSlug: string,
    position: number,
    idempotencyKey: string,
  ): Promise<AnswerSubmission> {
    const { data } = await requestJson<AnswerSubmission>(
      `/api/v1/sessions/${encodeURIComponent(sessionSlug)}/activity/questions/${position}/answers/lookup`,
      {
        headers: { 'idempotency-key': idempotencyKey },
      },
    );
    return data;
  },

  getSessionStatus: m03Client.getSessionStatus,
  finishSession: m03Client.finishSession,
  cancelSession: m03Client.cancelSession,
};
