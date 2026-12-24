import type {
  BannerAdmin,
  BannerAdminList,
  BannerOrder,
  BannerPublicList,
  BannerWrite,
  Problem,
} from '../../contracts/dto';
import { ApiProblemError, requestJson } from '../learning-content/api-client';

export interface BannerMutationResult {
  banner: BannerAdmin;
  etag: string | null;
}

async function parseError(response: Response): Promise<never> {
  let payload: Partial<Problem> = {};
  try {
    payload = (await response.json()) as Partial<Problem>;
  } catch {
    // Ignore malformed problem payloads.
  }
  throw new ApiProblemError({
    ...payload,
    status: response.status,
    message: response.statusText,
  });
}

export const bannersClient = {
  async listPublic(init?: { signal?: AbortSignal }): Promise<BannerPublicList> {
    const { data } = await requestJson<BannerPublicList>('/api/v1/banners', {
      signal: init?.signal,
    });
    return data;
  },

  async listAdmin(init?: { signal?: AbortSignal }): Promise<BannerAdminList> {
    const { data } = await requestJson<BannerAdminList>('/api/v1/banners', {
      signal: init?.signal,
    });
    return data;
  },

  async create(input: BannerWrite): Promise<BannerMutationResult> {
    const { data, etag } = await requestJson<BannerAdmin>('/api/v1/banners', {
      method: 'POST',
      body: JSON.stringify(input),
    });
    return { banner: data, etag };
  },

  async update(
    bannerId: string,
    input: BannerWrite,
    etag: string,
  ): Promise<BannerMutationResult> {
    const { data, etag: nextEtag } = await requestJson<BannerAdmin>(
      `/api/v1/banners/${encodeURIComponent(bannerId)}`,
      {
        method: 'PUT',
        headers: { 'if-match': etag },
        body: JSON.stringify(input),
      },
    );
    return { banner: data, etag: nextEtag };
  },

  async remove(bannerId: string, etag: string): Promise<void> {
    const response = await fetch(
      `/api/v1/banners/${encodeURIComponent(bannerId)}`,
      {
        method: 'DELETE',
        credentials: 'same-origin',
        cache: 'no-store',
        headers: { 'if-match': etag },
      },
    );
    if (!response.ok) await parseError(response);
  },

  async reorder(ids: readonly string[]): Promise<BannerAdminList> {
    const body: BannerOrder = { ids: [...ids] };
    const { data } = await requestJson<BannerAdminList>(
      '/api/v1/banners/order',
      { method: 'PUT', body: JSON.stringify(body) },
    );
    return data;
  },

  async uploadImage(
    bannerId: string,
    blob: Blob,
    etag: string,
  ): Promise<BannerMutationResult> {
    const response = await fetch(
      `/api/v1/banners/${encodeURIComponent(bannerId)}/image`,
      {
        method: 'PUT',
        credentials: 'same-origin',
        cache: 'no-store',
        headers: {
          'content-type': blob.type || 'image/png',
          'if-match': etag,
        },
        body: blob,
      },
    );
    if (!response.ok) await parseError(response);
    const banner = (await response.json()) as BannerAdmin;
    return { banner, etag: response.headers.get('etag') };
  },

  async removeImage(
    bannerId: string,
    etag: string,
  ): Promise<BannerMutationResult> {
    const response = await fetch(
      `/api/v1/banners/${encodeURIComponent(bannerId)}/image`,
      {
        method: 'DELETE',
        credentials: 'same-origin',
        cache: 'no-store',
        headers: { 'if-match': etag },
      },
    );
    if (!response.ok) await parseError(response);
    const banner = (await response.json()) as BannerAdmin;
    return { banner, etag: response.headers.get('etag') };
  },
};
