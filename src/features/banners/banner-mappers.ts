import type { Banner, BannerAdmin, BannerWrite } from '../../contracts/dto';
import {
  normalizeBannerCustomHref,
  type StudentBannerDraft,
  type StudentBannerSlide,
  type StudentBannerRoute,
} from '../dashboard/types';
import type { UiLocale } from '../../lib/ui/types';

function fallbackLocale(locale: UiLocale): UiLocale {
  return locale === 'en' ? 'id' : 'en';
}

function localizedValue(
  banner: Banner,
  locale: UiLocale,
  key: keyof Banner['locales']['en'],
): string {
  const primary = banner.locales[locale][key].trim();
  if (primary) return primary;
  return banner.locales[fallbackLocale(locale)][key].trim();
}

export function toBannerSlide(
  banner: Banner,
  locale: UiLocale,
): StudentBannerSlide {
  const actionLabel = localizedValue(banner, locale, 'actionLabel');
  const imageAlt = localizedValue(banner, locale, 'imageAlt');

  const action = (() => {
    if (!banner.action || !actionLabel) return undefined;
    if (banner.action.kind === 'route') {
      return {
        kind: 'route' as const,
        label: actionLabel,
        route: banner.action.route,
      };
    }
    return {
      kind: 'custom' as const,
      label: actionLabel,
      href: banner.action.href,
      openInNewTab: banner.action.openInNewTab,
    };
  })();

  return {
    id: banner.id,
    tone: banner.tone,
    badgeLabel: localizedValue(banner, locale, 'badgeLabel') || undefined,
    title:
      localizedValue(banner, locale, 'title') ||
      (locale === 'id' ? 'Banner tanpa judul' : 'Untitled banner'),
    description: localizedValue(banner, locale, 'description'),
    action,
    image: banner.image
      ? {
          src: banner.image.url,
          alt: imageAlt,
          width: banner.image.width,
          height: banner.image.height,
        }
      : undefined,
  };
}

export function toBannerSlides(
  banners: readonly Banner[],
  locale: UiLocale,
): StudentBannerSlide[] {
  return banners.map((banner) => toBannerSlide(banner, locale));
}

export function toBannerDraft(banner: BannerAdmin): StudentBannerDraft {
  const image = banner.image;
  const actionKind = banner.action?.kind ?? 'route';
  return {
    id: banner.id,
    isActive: banner.isActive,
    tone: banner.tone,
    actionEnabled: banner.action !== null,
    actionKind,
    actionRoute:
      banner.action?.kind === 'route'
        ? banner.action.route
        : ('/app/learning' as StudentBannerRoute),
    actionCustomHref:
      banner.action?.kind === 'custom' ? banner.action.href : '',
    actionOpenInNewTab:
      banner.action?.kind === 'custom' ? banner.action.openInNewTab : true,
    image: image
      ? {
          src: image.url,
          alt: banner.locales.en.imageAlt,
          width: image.width,
          height: image.height,
          originalSrc: image.url,
        }
      : undefined,
    locales: {
      en: { ...banner.locales.en },
      id: { ...banner.locales.id },
    },
  };
}

export function toBannerDrafts(
  banners: readonly BannerAdmin[],
): StudentBannerDraft[] {
  return banners.map(toBannerDraft);
}

export function toBannerWrite(draft: StudentBannerDraft): BannerWrite {
  const action = (() => {
    if (!draft.actionEnabled) return null;
    if (draft.actionKind === 'route') {
      return { kind: 'route' as const, route: draft.actionRoute };
    }
    const href = normalizeBannerCustomHref(draft.actionCustomHref);
    if (!href) return null;
    return {
      kind: 'custom' as const,
      href,
      openInNewTab: draft.actionOpenInNewTab,
    };
  })();

  return {
    isActive: draft.isActive,
    tone: draft.tone,
    action,
    locales: {
      en: { ...draft.locales.en },
      id: { ...draft.locales.id },
    },
  };
}
