import { describe, expect, test } from 'bun:test';
import type { Banner, BannerAdmin } from '../../src/contracts/dto';
import {
  toBannerDraft,
  toBannerSlide,
  toBannerWrite,
} from '../../src/features/banners/banner-mappers';
import { computeBannerAdminEtag } from '../../src/features/lecturer/banner-helpers';
import { computeEntityEtag } from '../../src/features/learning-content/etag';

const image = {
  assetId: '01900000-0000-7000-8000-000000000002',
  url: 'https://example.test/banner.webp',
  width: 1200 as const,
  height: 300 as const,
  contentType: 'image/webp' as const,
};

function banner(overrides: Partial<Banner> = {}): Banner {
  return {
    id: '01900000-0000-7000-8000-000000000001',
    position: 0,
    tone: 'fuchsia',
    action: { kind: 'route', route: '/app/learning' },
    locales: {
      en: {
        badgeLabel: 'Featured',
        title: 'English title',
        description: 'English description',
        actionLabel: 'Open learning',
        imageAlt: 'English alt',
      },
      id: {
        badgeLabel: 'Sorotan',
        title: 'Judul Indonesia',
        description: 'Deskripsi Indonesia',
        actionLabel: 'Buka pembelajaran',
        imageAlt: 'Alt Indonesia',
      },
    },
    image,
    ...overrides,
  };
}

function admin(overrides: Partial<BannerAdmin> = {}): BannerAdmin {
  return {
    ...banner(),
    isActive: true,
    imageAssetId: image.assetId,
    createdBy: '01900000-0000-7000-8000-000000000004',
    updatedBy: '01900000-0000-7000-8000-000000000004',
    createdAt: '2026-12-12T00:00:00Z',
    updatedAt: '2026-12-12T00:00:00Z',
    ...overrides,
  };
}

describe('banner mappers', () => {
  test('maps a localized slide with an internal action', () => {
    const slide = toBannerSlide(banner(), 'en');
    expect(slide.title).toBe('English title');
    expect(slide.action).toEqual({
      kind: 'route',
      label: 'Open learning',
      route: '/app/learning',
    });
    expect(slide.image?.src).toBe(image.url);
  });

  test('falls back to the other locale for empty copy', () => {
    const input = banner();
    input.locales.en.title = '';
    input.locales.en.actionLabel = '';
    const slide = toBannerSlide(input, 'en');
    expect(slide.title).toBe('Judul Indonesia');
    expect(slide.action?.label).toBe('Buka pembelajaran');
  });

  test('maps a custom action without a label to no action', () => {
    const input = banner({
      action: {
        kind: 'custom',
        href: 'https://example.test/guide',
        openInNewTab: true,
      },
    });
    input.locales.en.actionLabel = '';
    input.locales.id.actionLabel = '';
    expect(toBannerSlide(input, 'en').action).toBeUndefined();
  });

  test('round-trips an admin banner through the editor draft', () => {
    const draft = toBannerDraft(admin());
    expect(draft.isActive).toBe(true);
    expect(draft.image?.src).toBe(image.url);
    expect(toBannerWrite(draft)).toEqual({
      isActive: true,
      tone: 'fuchsia',
      action: { kind: 'route', route: '/app/learning' },
      locales: admin().locales,
    });
  });

  test('client etag mirrors the server banner validator', async () => {
    const routeBanner = admin();
    expect(await computeBannerAdminEtag(routeBanner)).toBe(
      computeEntityEtag('banner:v1', [
        routeBanner.id,
        routeBanner.position,
        routeBanner.isActive,
        routeBanner.tone,
        'route',
        '/app/learning',
        null,
        true,
        routeBanner.imageAssetId,
        routeBanner.updatedAt,
      ]),
    );

    const customBanner = admin({
      action: {
        kind: 'custom',
        href: 'https://example.test/guide',
        openInNewTab: false,
      },
    });
    expect(await computeBannerAdminEtag(customBanner)).toBe(
      computeEntityEtag('banner:v1', [
        customBanner.id,
        customBanner.position,
        customBanner.isActive,
        customBanner.tone,
        'custom',
        null,
        'https://example.test/guide',
        false,
        customBanner.imageAssetId,
        customBanner.updatedAt,
      ]),
    );
  });

  test('drops an unsafe custom href when writing', () => {
    const draft = toBannerDraft(
      admin({
        action: {
          kind: 'custom',
          href: 'https://example.test/guide',
          openInNewTab: true,
        },
      }),
    );
    const unsafe = { ...draft, actionCustomHref: 'javascript:alert(1)' };
    expect(toBannerWrite(unsafe).action).toBeNull();
  });
});
