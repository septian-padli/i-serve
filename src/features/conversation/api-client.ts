import type {
  ConnectionTicket,
  ConversationSession,
  HistoryPage,
  ResultDetail,
  SessionCreate,
  SessionStatus,
} from '@/contracts/dto';
import {
  ApiProblemError,
  buildQuery,
  makeIdempotencyKey,
  requestJson,
  type EtagResult,
} from '@/features/learning-content/api-client';

export { ApiProblemError, type EtagResult };

export interface HistoryQueryParams {
  unitSlug?: string;
  scenarioSlug?: string;
  search?: string;
  activityType?: SessionStatus['activityType'];
  interactionStatus?: SessionStatus['interactionStatus'];
  assessmentStatus?: NonNullable<SessionStatus['assessmentStatus']>;
  from?: string;
  to?: string;
  cursor?: string;
  limit?: number;
}

export const m03Client = {
  createSession(
    body: SessionCreate,
    idempotencyKey = makeIdempotencyKey('ses'),
  ): Promise<EtagResult<ConversationSession>> {
    return requestJson<ConversationSession>('/api/v1/sessions', {
      method: 'POST',
      headers: { 'idempotency-key': idempotencyKey },
      body: JSON.stringify(body),
    });
  },

  getSession(
    sessionSlug: string,
    init?: { signal?: AbortSignal },
  ): Promise<EtagResult<ConversationSession>> {
    return requestJson<ConversationSession>(
      `/api/v1/sessions/${encodeURIComponent(sessionSlug)}`,
      { signal: init?.signal },
    );
  },
  getSessionStatus(
    sessionSlug: string,
    init?: { signal?: AbortSignal },
  ): Promise<EtagResult<SessionStatus>> {
    return requestJson<SessionStatus>(
      `/api/v1/sessions/${encodeURIComponent(sessionSlug)}/status`,
      { signal: init?.signal },
    );
  },

  async issueTicket(sessionSlug: string): Promise<ConnectionTicket> {
    const { data } = await requestJson<ConnectionTicket>(
      `/api/v1/sessions/${encodeURIComponent(sessionSlug)}/conversation/ticket`,
      { method: 'POST' },
    );
    return data;
  },

  finishSession(
    sessionSlug: string,
    etag: string,
  ): Promise<EtagResult<SessionStatus>> {
    return requestJson<SessionStatus>(
      `/api/v1/sessions/${encodeURIComponent(sessionSlug)}/finish`,
      {
        method: 'POST',
        headers: { 'if-match': etag },
        body: JSON.stringify({}),
      },
    );
  },

  cancelSession(
    sessionSlug: string,
    etag: string,
  ): Promise<EtagResult<SessionStatus>> {
    return requestJson<SessionStatus>(
      `/api/v1/sessions/${encodeURIComponent(sessionSlug)}/cancel`,
      {
        method: 'POST',
        headers: { 'if-match': etag },
      },
    );
  },

  resumeSession(
    sessionSlug: string,
    etag: string,
  ): Promise<EtagResult<ConversationSession>> {
    return requestJson<ConversationSession>(
      `/api/v1/sessions/${encodeURIComponent(sessionSlug)}/resume`,
      {
        method: 'POST',
        headers: { 'if-match': etag },
      },
    );
  },

  async listHistory(
    params?: HistoryQueryParams,
    init?: { signal?: AbortSignal },
  ): Promise<HistoryPage> {
    const { data } = await requestJson<HistoryPage>(
      `/api/v1/sessions${buildQuery((params ?? {}) as Record<string, string | number | undefined>)}`,
      { signal: init?.signal },
    );
    return data;
  },
  async getResult(
    sessionSlug: string,
    init?: { signal?: AbortSignal },
  ): Promise<ResultDetail> {
    const { data } = await requestJson<ResultDetail>(
      `/api/v1/sessions/${encodeURIComponent(sessionSlug)}/result`,
      { signal: init?.signal },
    );
    return data;
  },
};
