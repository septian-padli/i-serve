export type BannerHydrationDecision =
  'already-hydrated' | 'skip-dirty' | 'skip-once' | 'hydrate';

/**
 * Decides whether a server banner list may replace the local draft editor
 * state. Dirty drafts are never clobbered by a background refresh; a one-shot
 * skip lets an explicit authoritative refresh keep its own state.
 */
export function decideBannerHydration(input: {
  alreadyHydrated: boolean;
  hasUnsavedChanges: boolean;
  skipRequested: boolean;
}): BannerHydrationDecision {
  if (input.alreadyHydrated) return 'already-hydrated';
  if (input.hasUnsavedChanges) return 'skip-dirty';
  if (input.skipRequested) return 'skip-once';
  return 'hydrate';
}
