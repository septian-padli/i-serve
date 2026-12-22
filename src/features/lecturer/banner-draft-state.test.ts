import { describe, expect, test } from 'bun:test';
import { decideBannerHydration } from './banner-draft-state';

describe('banner draft hydration', () => {
  test('unsaved draft edits are never clobbered by a background refresh', () => {
    expect(
      decideBannerHydration({
        alreadyHydrated: false,
        hasUnsavedChanges: true,
        skipRequested: false,
      }),
    ).toBe('skip-dirty');
    expect(
      decideBannerHydration({
        alreadyHydrated: false,
        hasUnsavedChanges: true,
        skipRequested: true,
      }),
    ).toBe('skip-dirty');
  });

  test('a one-shot skip keeps expansion state after an explicit refresh', () => {
    expect(
      decideBannerHydration({
        alreadyHydrated: false,
        hasUnsavedChanges: false,
        skipRequested: true,
      }),
    ).toBe('skip-once');
  });

  test('already hydrated data and clean data are handled distinctly', () => {
    expect(
      decideBannerHydration({
        alreadyHydrated: true,
        hasUnsavedChanges: false,
        skipRequested: false,
      }),
    ).toBe('already-hydrated');
    expect(
      decideBannerHydration({
        alreadyHydrated: false,
        hasUnsavedChanges: false,
        skipRequested: false,
      }),
    ).toBe('hydrate');
  });
});
