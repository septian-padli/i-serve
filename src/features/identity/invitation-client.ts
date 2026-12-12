import type {
  Invitation,
  InvitationPage,
  InvitationPreview,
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
 * Stable intent key for an acceptance attempt. The contract requires 16..200
 * characters; two UUIDs keep every generated key well inside that range while
 * remaining unguessable. Reuse the same key when retrying the same intent.
 */
export function createInvitationIdempotencyKey(): string {
  return `invitation-accept-${crypto.randomUUID()}-${crypto.randomUUID()}`;
}

/**
 * Client wrapper for the frozen invitation endpoints. Every call goes through
 * `requestJson`, so failures surface as `ApiProblemError` with the server's
 * problem code and status intact.
 */
export const invitationClient = {
  async list(query: ListInvitationsQuery = {}): Promise<InvitationPage> {
    const { data } = await requestJson<InvitationPage>(
      `/api/v1/invitations${buildQuery({
        page: query.page,
        pageSize: query.pageSize,
        sort: query.sort,
        direction: query.direction,
      })}`,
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

  async accept(token: string, idempotencyKey: string): Promise<Profile> {
    const { data } = await requestJson<Profile>('/api/v1/invitations/accept', {
      method: 'POST',
      headers: { 'idempotency-key': idempotencyKey },
      body: JSON.stringify({ token }),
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
