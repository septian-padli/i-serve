'use client';

import * as React from 'react';
import type { UiLocale } from '../../lib/ui/types';
import type { StudentBannerSlide } from '../dashboard/types';
import { bannersClient } from './api-client';
import { toBannerSlides } from './banner-mappers';

export type BannersState = 'loading' | 'ready' | 'empty' | 'error';

export interface UseBannersResult {
  state: BannersState;
  slides: StudentBannerSlide[];
  retry: () => void;
}

interface BannersSnapshot {
  key: string;
  state: Exclude<BannersState, 'loading'>;
  slides: StudentBannerSlide[];
}

export function useBanners(locale: UiLocale): UseBannersResult {
  const [attempt, setAttempt] = React.useState(0);
  const [snapshot, setSnapshot] = React.useState<BannersSnapshot | null>(null);
  const requestKey = `${locale}:${attempt}`;

  React.useEffect(() => {
    let cancelled = false;

    async function load() {
      try {
        const { items } = await bannersClient.listPublic();
        if (cancelled) return;
        const slides = toBannerSlides(items, locale);
        setSnapshot({
          key: requestKey,
          state: slides.length === 0 ? 'empty' : 'ready',
          slides,
        });
      } catch {
        if (cancelled) return;
        setSnapshot({ key: requestKey, state: 'error', slides: [] });
      }
    }

    void load();
    return () => {
      cancelled = true;
    };
  }, [locale, requestKey]);

  const retry = React.useCallback(() => {
    setAttempt((current) => current + 1);
  }, []);

  if (!snapshot || snapshot.key !== requestKey) {
    return { state: 'loading', slides: [], retry };
  }

  return { state: snapshot.state, slides: snapshot.slides, retry };
}
