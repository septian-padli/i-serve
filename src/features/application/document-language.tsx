'use client';

import { useEffect } from 'react';
import type { UiLocale } from '@/lib/ui/types';

export function DocumentLanguage({ locale }: { locale: UiLocale }) {
  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);
  return null;
}
