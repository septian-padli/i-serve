import type {
  AccountStatusPatch,
  Problem,
  Profile,
  ProfilePatch,
  StatisticsView,
  UserPage,
} from '@/contracts/dto';
import {
  ApiProblemError,
  requestJson,
  type EtagResult,
} from '@/features/learning-content/api-client';

export { ApiProblemError };

export interface ListUsersQuery {
  page?: number;
  pageSize?: number;
  sort?: 'createdAt' | 'name' | 'email' | 'status';
  direction?: 'asc' | 'desc';
  role?: 'student' | 'lecturer';
  status?: 'active' | 'inactive';
  search?: string;
}

function buildUsersQueryString(query: ListUsersQuery): string {
  const params = new URLSearchParams();
  if (query.page !== undefined) params.set('page', String(query.page));
  if (query.pageSize !== undefined) {
    params.set('pageSize', String(query.pageSize));
  }
  if (query.sort) params.set('sort', query.sort);
  if (query.direction) params.set('direction', query.direction);
  if (query.role) params.set('role', query.role);
  if (query.status) params.set('status', query.status);
  if (query.search && query.search.trim().length > 0) {
    params.set('search', query.search.trim());
  }
  const qs = params.toString();
  return qs ? `?${qs}` : '';
}

export const identityClient = {
  async getMe(init?: { signal?: AbortSignal }): Promise<EtagResult<Profile>> {
    return requestJson<Profile>('/api/v1/me', { signal: init?.signal });
  },

  async updateMe(
    patch: ProfilePatch,
    etag: string,
  ): Promise<EtagResult<Profile>> {
    return requestJson<Profile>('/api/v1/me', {
      method: 'PATCH',
      headers: { 'If-Match': etag },
      body: JSON.stringify(patch),
    });
  },

  async changePassword(input: {
    currentPassword: string;
    newPassword: string;
    revokeOtherSessions?: boolean;
  }): Promise<void> {
    const response = await fetch('/api/auth/change-password', {
      method: 'POST',
      credentials: 'same-origin',
      cache: 'no-store',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        currentPassword: input.currentPassword,
        newPassword: input.newPassword,
        revokeOtherSessions: input.revokeOtherSessions ?? true,
      }),
    });

    if (!response.ok) {
      let payload: Partial<Problem> & { message?: string } = {};
      try {
        payload = (await response.json()) as Partial<Problem> & {
          message?: string;
        };
      } catch {
        // Ignore malformed error body
      }
      throw new ApiProblemError({
        ...payload,
        status: response.status,
        message: payload.message ?? response.statusText,
      });
    }
  },

  async listUsers(
    query: ListUsersQuery = {},
    init?: { signal?: AbortSignal },
  ): Promise<UserPage> {
    const qs = buildUsersQueryString(query);
    const { data } = await requestJson<UserPage>(`/api/v1/users${qs}`, {
      signal: init?.signal,
    });
    return data;
  },
  async getUser(
    userSlug: string,
    init?: { signal?: AbortSignal },
  ): Promise<EtagResult<Profile>> {
    return requestJson<Profile>(
      `/api/v1/users/${encodeURIComponent(userSlug)}`,
      { signal: init?.signal },
    );
  },

  async setUserStatus(
    userSlug: string,
    status: AccountStatusPatch['status'],
    etag: string,
  ): Promise<EtagResult<Profile>> {
    return requestJson<Profile>(
      `/api/v1/users/${encodeURIComponent(userSlug)}/status`,
      {
        method: 'PATCH',
        headers: { 'If-Match': etag },
        body: JSON.stringify({ status }),
      },
    );
  },

  async getUserStatistics(
    userSlug: string,
    init?: { signal?: AbortSignal },
  ): Promise<StatisticsView> {
    const { data } = await requestJson<StatisticsView>(
      `/api/v1/users/${encodeURIComponent(userSlug)}/statistics`,
      { signal: init?.signal },
    );
    return data;
  },
};
