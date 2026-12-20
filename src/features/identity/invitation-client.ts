import type {
  Invitation,
  InvitationPage,
  InvitationPreview,
  InvitationRegistrationResult,
  Profile,
} from '@/contracts/dto';
import {
  buildQuery,
  requestJson,
} from '@/features/learning-content/api-client';

export { ApiProblemError } from '@/features/learning-content/api-client';

export interface ListInvitationsQuery {
  page?: number;
  pageSize?: number;
  sort?: 'createdAt' | 'expiresAt';
  direction?: 'asc' | 'desc';
}

/**
 * Stable intent key for an acceptance/registration attempt. The contract
 * requires 16..200 characters; two UUIDs keep every generated key inside that
 * range while remaining unguessable. Reuse the same key when retrying the same
 * intent, and generate a new one for a new submission.
 */
export function createInvitationIdempotencyKey(): string {
  return `invitation-accept-${crypto.randomUUID()}-${crypto.randomUUID()}`;
}

/**
 * Client wrapper for the invitation endpoints. Every call goes through
 * `requestJson`, so failures surface as `ApiProblemError` with the server's
 * problem code and status intact. The browser sends and receives the HttpOnly
 * continuation cookie automatically; this module never stores a token.
 */
export const invitationClient = {
  async list(
    query: ListInvitationsQuery = {},
    init?: { signal?: AbortSignal },
  ): Promise<InvitationPage> {
    const { data } = await requestJson<InvitationPage>(
      `/api/v1/invitations${buildQuery({
        page: query.page,
        pageSize: query.pageSize,
        sort: query.sort,
        direction: query.direction,
      })}`,
      { signal: init?.signal },
    );
    return data;
  },

  async create(email: string): Promise<Invitation> {
    const { data } = await requestJson<Invitation>('/api/v1/invitations', {
      method: 'POST',
      body: JSON.stringify({ email }),
    });
    return data;
  },

  /**
   * Public preview. Never consumes the invitation; a valid response also sets
   * the HttpOnly continuation cookie used to resume after sign-in.
   */
  async preview(token: string): Promise<InvitationPreview> {
    const { data } = await requestJson<InvitationPreview>(
      '/api/v1/invitations/preview',
      {
        method: 'POST',
        body: JSON.stringify({ token }),
      },
    );
    return data;
  },

  /** Resume an existing continuation without a token in the URL. */
  async getContext(): Promise<InvitationPreview> {
    const { data } = await requestJson<InvitationPreview>(
      '/api/v1/invitations/context',
    );
    return data;
  },

  /** Clear a terminal or completed continuation. */
  async clearContext(): Promise<void> {
    await requestJson<void>('/api/v1/invitations/context', {
      method: 'DELETE',
    });
  },

  /** Create the Lecturer account from the invitation continuation. */
  async register(
    input: { name: string; password: string },
    idempotencyKey: string,
  ): Promise<InvitationRegistrationResult> {
    const { data } = await requestJson<InvitationRegistrationResult>(
      '/api/v1/invitations/register',
      {
        method: 'POST',
        headers: { 'idempotency-key': idempotencyKey },
        body: JSON.stringify(input),
      },
    );
    return data;
  },

  async accept(idempotencyKey: string, token?: string): Promise<Profile> {
    const { data } = await requestJson<Profile>('/api/v1/invitations/accept', {
      method: 'POST',
      headers: { 'idempotency-key': idempotencyKey },
      body: JSON.stringify(token ? { token } : {}),
    });
    return data;
  },

  async revoke(invitationId: string): Promise<Invitation> {
    const { data } = await requestJson<Invitation>(
      `/api/v1/invitations/${encodeURIComponent(invitationId)}/revoke`,
      { method: 'POST' },
    );
    return data;
  },
};
