'use client';

import { useQuery } from '@tanstack/react-query';
import { useProtectedSession } from '../application/protected-dashboard';
import type { UiLocale } from '../../lib/ui/types';
import type { StudentBannerSlide } from '../dashboard/types';
import { bannersClient } from './api-client';
import { toBannerSlides } from './banner-mappers';
import { CACHE_TTL_MS } from '../../lib/query/query-client';
import { keys } from '../../lib/query/keys';

export type BannersState = 'loading' | 'ready' | 'empty' | 'error';
export interface UseBannersResult {
  state: BannersState;
  slides: StudentBannerSlide[];
  retry: () => void;
}

/**
 * Published banner metadata through the shared query cache. Published content
 * TTL applies (180s); the banner list is account-scoped at the provider
 * boundary and the public endpoint itself is role-filtered server-side.
 */
export function useBanners(locale: UiLocale): UseBannersResult {
  const { profile } = useProtectedSession();
  const result = useQuery({
    queryKey: keys.studentBanners(profile.slug),
    queryFn: ({ signal }) => bannersClient.listPublic({ signal }),
    meta: { ttl: 'publishedContent' as const },
    staleTime: CACHE_TTL_MS.publishedContent,
  });
  const slides = result.data
    ? toBannerSlides(result.data.items, locale)
    : [];
  const retry = () => void result.refetch();
  if (result.isPending) {
    return { state: 'loading', slides: [], retry };
  }
  if (result.isError) {
    return { state: 'error', slides: [], retry };
  }
  return {
    state: slides.length === 0 ? 'empty' : 'ready',
    slides,
    retry,
  };
}
