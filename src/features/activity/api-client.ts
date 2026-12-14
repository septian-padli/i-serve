import type {
  ActivitySession,
  AnswerSubmission,
  AudioAccess,
  Problem,
  SessionCreate,
} from '@/contracts/dto';
import {
  ApiProblemError,
  makeIdempotencyKey,
  requestJson,
  type EtagResult,
} from '@/features/learning-content/api-client';
import { m03Client } from '@/features/conversation/api-client';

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

export class BrowserAudioRecorder {
  private stream: MediaStream | null = null;
  private recorder: MediaRecorder | null = null;
  private chunks: BlobPart[] = [];
  private startedAtMs: number | null = null;
  /** Measured wall-clock duration of the last completed recording. */
  lastDurationMs: number | null = null;

  async start(): Promise<{ ok: true } | { ok: false; reason: string }> {
    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices?.getUserMedia ||
      typeof MediaRecorder === 'undefined'
    ) {
      return {
        ok: false,
        reason: 'Browser MediaRecorder is unavailable in this environment.',
      };
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      this.stream = stream;
      this.chunks = [];
      const recorder = new MediaRecorder(stream);
      this.recorder = recorder;
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) {
          this.chunks.push(ev.data);
        }
      };
      recorder.start();
      this.startedAtMs = Date.now();
      return { ok: true };
    } catch (err) {
      this.cleanup();
      return {
        ok: false,
        reason:
          err instanceof Error
            ? err.message
            : 'Microphone permission denied or unavailable.',
      };
    }
  }

  async stop(): Promise<Blob> {
    const recorder = this.recorder;
    if (!recorder || recorder.state === 'inactive') {
      this.cleanup();
      // An empty blob is rejected by the server; microphone input is never
      // silently replaced with a generated fixture in the normal workflow.
      return new Blob([], { type: 'audio/webm' });
    }

    this.lastDurationMs =
      this.startedAtMs === null
        ? null
        : Math.max(0, Date.now() - this.startedAtMs);

    const mimeType = recorder.mimeType || 'audio/webm';
    const blob = await new Promise<Blob>((resolve) => {
      recorder.onstop = () => {
        resolve(new Blob(this.chunks, { type: mimeType }));
      };
      recorder.stop();
    });
    this.cleanup();
    return blob;
  }

  cleanup(): void {
    if (this.stream) {
      for (const track of this.stream.getTracks()) {
        track.stop();
      }
      this.stream = null;
    }
    this.recorder = null;
    this.chunks = [];
    this.startedAtMs = null;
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
