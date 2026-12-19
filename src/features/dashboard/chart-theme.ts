'use client';

import * as React from 'react';
import type { ActivityType } from './types';

export type DashboardAppearance = 'light' | 'dark';

export interface DashboardChartPalette {
  appearance: DashboardAppearance;
  foreground: string;
  muted: string;
  grid: string;
  surface: string;
  primary: string;
  secondary: string;
  activities: Record<ActivityType, string>;
  statuses: {
    scored: string;
    pending: string;
    withheld: string;
    failedOrCancelled: string;
    otherUnscored: string;
  };
}

/**
 * Chart colors strictly derived from `src/app/globals.css` editorial tokens
 * (Light `:root` and Dark `[data-appearance="dark"]`).
 */
const LIGHT_PALETTE: DashboardChartPalette = {
  appearance: 'light',
  foreground: '#211730', // --ink
  muted: '#5c5169', // --ink-muted
  grid: 'rgba(33, 23, 48, 0.12)', // --line
  surface: '#fffdf8', // --paper-white
  primary: '#a800b7', // --brand-fuchsia
  secondary: '#155dfc', // --brand-blue (blue-600)
  activities: {
    conversation: '#634583', // --activity-lavender-dark (plum/lavender contrast on light paper)
    activity: '#35664f', // --activity-mint-dark (mint/sage contrast on light paper)
    vocab_focus: '#805638', // --activity-peach-dark (terracotta/peach contrast on light paper)
  },
  statuses: {
    scored: '#15803d', // --success (green-700)
    pending: '#1d4ed8', // --info (blue-700)
    withheld: '#92400e', // --warning (amber-800)
    failedOrCancelled: '#dc2626', // --destructive (red-600)
    otherUnscored: '#5c5169', // --ink-muted
  },
};

const DARK_PALETTE: DashboardChartPalette = {
  appearance: 'dark',
  foreground: '#f8f2e8', // --night-ink
  muted: '#c7bad8', // --night-muted
  grid: 'rgba(248, 242, 232, 0.14)', // --night-line
  surface: '#221830', // --night-raised
  primary: '#f0abfc', // --night-fuchsia
  secondary: '#51a2ff', // dark --secondary (blue-400)
  activities: {
    conversation: '#a986d4', // --activity-lavender-dark-line
    activity: '#78b89b', // --activity-mint-dark-line
    vocab_focus: '#d7a170', // --activity-peach-dark-line
  },
  statuses: {
    scored: '#8fe6c0', // dark --success
    pending: '#a9bcff', // dark --info
    withheld: '#f7c873', // dark --warning
    failedOrCancelled: '#ff9d9d', // dark --destructive
    otherUnscored: '#a99cc0', // --night-soft
  },
};

function readDomAppearance(): DashboardAppearance {
  if (typeof document === 'undefined') return 'light';
  const node = document.querySelector('[data-appearance]');
  return node?.getAttribute('data-appearance') === 'dark' ? 'dark' : 'light';
}

function subscribeAppearance(onStoreChange: () => void): () => void {
  if (typeof document === 'undefined') return () => {};
  const observer = new MutationObserver(onStoreChange);
  observer.observe(document.documentElement, {
    attributes: true,
    subtree: true,
    attributeFilter: ['data-appearance'],
  });
  return () => observer.disconnect();
}

export function useDashboardChartPalette(): DashboardChartPalette {
  const appearance = React.useSyncExternalStore(
    subscribeAppearance,
    readDomAppearance,
    () => 'light',
  );

  return appearance === 'dark' ? DARK_PALETTE : LIGHT_PALETTE;
}
