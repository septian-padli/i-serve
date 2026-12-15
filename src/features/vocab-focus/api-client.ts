import type {
  AudioAccess,
  HistoryPage,
  Problem,
  SessionCreate,
  VocabAttempt,
  VocabSession,
} from '@/contracts/dto';
import type { HistoryQueryParams } from '@/features/conversation/api-client';
import {
  BrowserAudioRecorder,
  createSyntheticWavBlob,
} from '@/features/activity/api-client';
import { m03Client } from '@/features/conversation/api-client';
import {
  ApiProblemError,
  makeIdempotencyKey,
  requestJson,
  type EtagResult,
} from '@/features/learning-content/api-client';

export {
  ApiProblemError,
  BrowserAudioRecorder,
  createSyntheticWavBlob,
  type EtagResult,
};

export const m05Client = {
  createVocabSession(
    body: Omit<SessionCreate, 'activityType'>,
    idempotencyKey = makeIdempotencyKey('voc'),
  ): Promise<EtagResult<VocabSession>> {
    return requestJson<VocabSession>('/api/v1/sessions', {
      method: 'POST',
      headers: { 'idempotency-key': idempotencyKey },
      body: JSON.stringify({ ...body, activityType: 'vocab_focus' }),
    });
  },

  getVocabSession(sessionSlug: string): Promise<EtagResult<VocabSession>> {
    return requestJson<VocabSession>(
      `/api/v1/sessions/${encodeURIComponent(sessionSlug)}`,
    );
  },

  playReferenceAudio(
    sessionSlug: string,
    position: number,
    etag: string,
  ): Promise<EtagResult<AudioAccess>> {
    return requestJson<AudioAccess>(
      `/api/v1/sessions/${encodeURIComponent(sessionSlug)}/vocab-focus/items/${position}/audio`,
      {
        method: 'POST',
        headers: { 'if-match': etag },
      },
    );
  },

  async submitVocabAttempt(
    sessionSlug: string,
    position: number,
    etag: string,
    audioBlob: Blob,
    idempotencyKey = makeIdempotencyKey('vat'),
  ): Promise<EtagResult<VocabAttempt>> {
    const formData = new FormData();
    formData.append('audio', audioBlob, `vocab-${position}.wav`);

    const response = await fetch(
      `/api/v1/sessions/${encodeURIComponent(sessionSlug)}/vocab-focus/items/${position}/attempts`,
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

    const data = (await response.json()) as VocabAttempt;
    return {
      data,
      etag: response.headers.get('etag'),
    };
  },

  async getVocabAttempt(
    sessionSlug: string,
    position: number,
    submissionNo: number,
  ): Promise<VocabAttempt> {
    const { data } = await requestJson<VocabAttempt>(
      `/api/v1/sessions/${encodeURIComponent(sessionSlug)}/vocab-focus/items/${position}/attempts/${submissionNo}`,
    );
    return data;
  },

  async lookupVocabAttempt(
    sessionSlug: string,
    position: number,
    idempotencyKey: string,
  ): Promise<VocabAttempt> {
    const { data } = await requestJson<VocabAttempt>(
      `/api/v1/sessions/${encodeURIComponent(sessionSlug)}/vocab-focus/items/${position}/attempts/lookup`,
      {
        headers: { 'idempotency-key': idempotencyKey },
      },
    );
    return data;
  },

  getSessionStatus: m03Client.getSessionStatus,
  finishSession: m03Client.finishSession,
  cancelSession: m03Client.cancelSession,
  listOwnHistory(params?: HistoryQueryParams): Promise<HistoryPage> {
    return m03Client.listHistory(params);
  },
};
