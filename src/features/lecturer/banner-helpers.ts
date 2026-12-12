import {
  centerCrop,
  convertToPixelCrop,
  makeAspectCrop,
  type PercentCrop,
  type PixelCrop,
} from 'react-image-crop';
import type { BannerAdmin } from '@/contracts/dto';
import { getStudentDashboardCopy } from '@/features/dashboard/student-dashboard-copy';
import {
  normalizeBannerCustomHref,
  type BannerImageDraft,
  type StudentBannerDraft,
  type StudentBannerSlide,
} from '@/features/dashboard/types';
import type { UiLocale } from '@/lib/ui/types';

export const BANNER_ASPECT_RATIO = 4;
export const BANNER_OUTPUT_WIDTH = 1200;
export const BANNER_OUTPUT_HEIGHT = 300;
export const BANNER_MAX_FILE_BYTES = 8 * 1024 * 1024;
export const BANNER_MAX_COUNT = 5;

function extractFileName(src: string): string {
  const clean = src.split('?')[0] ?? src;
  return clean.split('/').pop() || 'banner.webp';
}

export function createInitialBannerDrafts(): StudentBannerDraft[] {
  const enSlides = getStudentDashboardCopy('en').student.bannerSlides;
  const idSlides = getStudentDashboardCopy('id').student.bannerSlides;

  return enSlides.map((enSlide, index) => {
    const idSlide = idSlides.find((item) => item.id === enSlide.id) ?? enSlide;
    const imageDraft: BannerImageDraft | undefined = enSlide.image
      ? {
          src: enSlide.image.src,
          alt: enSlide.image.alt,
          width: enSlide.image.width,
          height: enSlide.image.height,
          originalSrc: enSlide.image.src,
          fileName: extractFileName(enSlide.image.src),
        }
      : undefined;

    const initialRoute =
      enSlide.action?.kind === 'route' ? enSlide.action.route : '/app/learning';
    const initialCustomHref =
      enSlide.action?.kind === 'custom' ? enSlide.action.href : '';

    return {
      id: enSlide.id || `banner-${index + 1}`,
      isActive: true,
      tone: enSlide.tone,
      actionEnabled: Boolean(enSlide.action),
      actionKind: enSlide.action?.kind ?? 'route',
      actionRoute: initialRoute,
      actionCustomHref: initialCustomHref,
      actionOpenInNewTab:
        enSlide.action?.kind === 'custom'
          ? Boolean(enSlide.action.openInNewTab)
          : true,
      image: imageDraft,
      locales: {
        en: {
          badgeLabel: enSlide.badgeLabel ?? '',
          title: enSlide.title,
          description: enSlide.description,
          actionLabel: enSlide.action?.label ?? 'Open learning catalog',
          imageAlt: enSlide.image?.alt ?? '',
        },
        id: {
          badgeLabel: idSlide.badgeLabel ?? '',
          title: idSlide.title,
          description: idSlide.description,
          actionLabel: idSlide.action?.label ?? 'Buka katalog pembelajaran',
          imageAlt: idSlide.image?.alt ?? '',
        },
      },
    };
  });
}

export function createBannerId(): string {
  return `banner-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

function toEtagPart(
  value: string | number | boolean | null | undefined,
): string {
  return String(value ?? 'null');
}

function sha256Base64Url(payload: string): Promise<string> {
  return globalThis.crypto.subtle
    .digest('SHA-256', new TextEncoder().encode(payload))
    .then((digest) => {
      let binary = '';
      for (const byte of new Uint8Array(digest)) {
        binary += String.fromCharCode(byte);
      }
      return btoa(binary)
        .replace(/\+/g, '-')
        .replace(/\//g, '_')
        .replace(/=+$/, '');
    });
}

/**
 * Mirrors the server's banner validator because the admin list projection does
 * not carry a per-banner ETag header. Mutations still replace this value with
 * the authoritative ETag returned by the API.
 */
export async function computeBannerAdminEtag(
  banner: BannerAdmin,
): Promise<string> {
  const action = banner.action;
  const payload = [
    'banner:v1',
    toEtagPart(banner.id),
    toEtagPart(banner.position),
    toEtagPart(banner.isActive),
    toEtagPart(banner.tone),
    toEtagPart(action?.kind ?? 'none'),
    toEtagPart(action?.kind === 'route' ? action.route : null),
    toEtagPart(action?.kind === 'custom' ? action.href : null),
    toEtagPart(action?.kind === 'custom' ? action.openInNewTab : true),
    toEtagPart(banner.imageAssetId),
    toEtagPart(banner.updatedAt),
  ].join(':');
  return `"${await sha256Base64Url(payload)}"`;
}

export function createEmptyBannerDraft(
  orderNumber: number,
): StudentBannerDraft {
  return {
    id: createBannerId(),
    isActive: true,
    tone: 'fuchsia',
    actionEnabled: true,
    actionKind: 'route',
    actionRoute: '/app/learning',
    actionCustomHref: '',
    actionOpenInNewTab: true,
    locales: {
      en: {
        badgeLabel: 'Featured',
        title: `New banner #${orderNumber}`,
        description:
          'Add a short summary to guide students to this learning highlight.',
        actionLabel: 'Open learning catalog',
        imageAlt: '',
      },
      id: {
        badgeLabel: 'Sorotan',
        title: `Banner baru #${orderNumber}`,
        description:
          'Tambahkan ringkasan singkat untuk mengarahkan mahasiswa ke materi ini.',
        actionLabel: 'Buka katalog pembelajaran',
        imageAlt: '',
      },
    },
  };
}

export function duplicateBannerDraft(
  source: StudentBannerDraft,
): StudentBannerDraft {
  return {
    ...source,
    id: createBannerId(),
    image: source.image ? { ...source.image } : undefined,
    locales: {
      en: {
        ...source.locales.en,
        title: source.locales.en.title
          ? `${source.locales.en.title} (Copy)`
          : '',
      },
      id: {
        ...source.locales.id,
        title: source.locales.id.title
          ? `${source.locales.id.title} (Salinan)`
          : '',
      },
    },
  };
}

export function toStudentBannerSlide(
  draft: StudentBannerDraft,
  locale: UiLocale,
): StudentBannerSlide {
  const localized = draft.locales[locale];
  const fallback = draft.locales[locale === 'en' ? 'id' : 'en'];
  const hasLocalizedCopy = Boolean(
    localized.title.trim() || localized.description.trim(),
  );

  const badgeLabel = hasLocalizedCopy
    ? localized.badgeLabel.trim()
    : localized.badgeLabel.trim() || fallback.badgeLabel.trim();
  const title = localized.title.trim() || fallback.title.trim();
  const description =
    localized.description.trim() || fallback.description.trim();
  const actionLabel =
    localized.actionLabel.trim() || fallback.actionLabel.trim();
  const imageAlt = localized.imageAlt.trim() || fallback.imageAlt.trim();

  const resolvedAction = (() => {
    if (!draft.actionEnabled || !actionLabel) {
      return undefined;
    }
    if (draft.actionKind === 'custom') {
      const safeHref = normalizeBannerCustomHref(draft.actionCustomHref);
      if (!safeHref) {
        return undefined;
      }
      return {
        kind: 'custom' as const,
        label: actionLabel,
        href: safeHref,
        openInNewTab: draft.actionOpenInNewTab,
      };
    }
    return {
      kind: 'route' as const,
      label: actionLabel,
      route: draft.actionRoute,
    };
  })();

  return {
    id: draft.id,
    tone: draft.tone,
    badgeLabel: badgeLabel || undefined,
    title:
      title || (locale === 'id' ? 'Banner tanpa judul' : 'Untitled banner'),
    description,
    action: resolvedAction,
    image: draft.image
      ? {
          src: draft.image.src,
          alt: imageAlt,
          width: draft.image.width,
          height: draft.image.height,
        }
      : undefined,
  };
}

export function toStudentBannerSlides(
  drafts: readonly StudentBannerDraft[],
  locale: UiLocale,
): StudentBannerSlide[] {
  return drafts
    .filter((draft) => draft.isActive)
    .map((draft) => toStudentBannerSlide(draft, locale));
}

export function createCentered4x1PercentCrop(
  mediaWidth: number,
  mediaHeight: number,
): PercentCrop {
  return centerCrop(
    makeAspectCrop(
      {
        unit: '%',
        width: 100,
      },
      BANNER_ASPECT_RATIO,
      mediaWidth,
      mediaHeight,
    ),
    mediaWidth,
    mediaHeight,
  );
}

export function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Expected data URL string'));
      }
    };
    reader.onerror = () => reject(reader.error ?? new Error('File read error'));
    reader.readAsDataURL(file);
  });
}

export function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new window.Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Image load error'));
    img.src = src;
  });
}

function drawCroppedBanner(
  image: HTMLImageElement,
  crop: PixelCrop,
  displayWidth?: number,
  displayHeight?: number,
): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = BANNER_OUTPUT_WIDTH;
  canvas.height = BANNER_OUTPUT_HEIGHT;

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('2D canvas context is unavailable');
  }

  const refWidth =
    displayWidth && displayWidth > 0 ? displayWidth : image.naturalWidth;
  const refHeight =
    displayHeight && displayHeight > 0 ? displayHeight : image.naturalHeight;
  const scaleX = image.naturalWidth / refWidth;
  const scaleY = image.naturalHeight / refHeight;

  const sx = Math.max(0, Math.round(crop.x * scaleX));
  const sy = Math.max(0, Math.round(crop.y * scaleY));
  const sw = Math.max(1, Math.round(crop.width * scaleX));
  const sh = Math.max(1, Math.round(crop.height * scaleY));

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(
    image,
    sx,
    sy,
    Math.min(sw, image.naturalWidth - sx),
    Math.min(sh, image.naturalHeight - sy),
    0,
    0,
    BANNER_OUTPUT_WIDTH,
    BANNER_OUTPUT_HEIGHT,
  );

  return canvas;
}

export function renderCroppedBannerDataUrl(
  image: HTMLImageElement,
  crop: PixelCrop,
  displayWidth?: number,
  displayHeight?: number,
): string {
  const canvas = drawCroppedBanner(image, crop, displayWidth, displayHeight);
  const webp = canvas.toDataURL('image/webp', 0.9);
  if (webp.startsWith('data:image/webp')) {
    return webp;
  }
  return canvas.toDataURL('image/png');
}

export function renderCroppedBannerBlob(
  image: HTMLImageElement,
  crop: PixelCrop,
  displayWidth?: number,
  displayHeight?: number,
): Promise<Blob> {
  const canvas = drawCroppedBanner(image, crop, displayWidth, displayHeight);
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) {
        resolve(blob);
      } else {
        reject(new Error('Could not encode the cropped banner image'));
      }
    }, 'image/png');
  });
}

export async function autoCrop4x1FromSource(
  sourceUrl: string,
): Promise<string> {
  const img = await loadImageElement(sourceUrl);
  const percentCrop = createCentered4x1PercentCrop(
    img.naturalWidth,
    img.naturalHeight,
  );
  const pixelCrop = convertToPixelCrop(
    percentCrop,
    img.naturalWidth,
    img.naturalHeight,
  );
  return renderCroppedBannerDataUrl(img, pixelCrop);
}
