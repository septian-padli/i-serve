'use client';

import { useProtectedSession } from '../application/protected-dashboard';
import type { UiLocale } from '../../lib/ui/types';
import type { BannerPublicList } from '../../contracts/dto';
import type { StudentBannerSlide } from '../dashboard/types';
import { bannersClient } from './api-client';
import { toBannerSlides } from './banner-mappers';
import { keys } from '../../lib/query/keys';
import { useAuthorizedQuery } from '../../lib/query/scoped-queries';
import type { AccessRequest } from '../../lib/query/access-client';

export type BannersState = 'loading' | 'ready' | 'empty' | 'error';
export interface UseBannersResult {
  state: BannersState;
  slides: StudentBannerSlide[];
  retry: () => void;
  /** A warm background refresh failed; the previous slides are retained. */
  refreshFailed: boolean;
}

/** Exact access request for the banner identities actually rendered. */
export function bannerAccessRequest(data: BannerPublicList): AccessRequest {
  return { bannerIds: data.items.map((item) => item.id) };
}

/**
 * Published banner metadata through the shared authorized query cache.
 * Published content TTL applies (180s); the key is account-scoped and a fresh
 * access snapshot must confirm every rendered banner before cached slides are
 * shown again.
 */
export function useBanners(locale: UiLocale): UseBannersResult {
  const { profile } = useProtectedSession();
  const result = useAuthorizedQuery<BannerPublicList>({
    profileSlug: profile.slug,
    role: 'student',
    queryKey: keys.studentBanners(profile.slug),
    fetch: ({ signal }) => bannersClient.listPublic({ signal }),
    accessFor: bannerAccessRequest,
    ttl: 'publishedContent',
    enabled: profile.role === 'student',
  });
  const slides = result.data ? toBannerSlides(result.data.items, locale) : [];
  const retry = result.refetch;
  const refreshFailed =
    result.status === 'ready' ? result.refreshError !== null : false;
  if (result.status === 'loading') {
    return { state: 'loading', slides: [], retry, refreshFailed: false };
  }
  if (result.status === 'error') {
    return { state: 'error', slides: [], retry, refreshFailed: false };
  }
  return {
    state: slides.length === 0 ? 'empty' : 'ready',
    slides,
    retry,
    refreshFailed,
  };
}
