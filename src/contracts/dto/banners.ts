import { z } from 'zod';
import { dateTime, uri } from '../formats';
import { uuidV7Schema } from './session';

export const bannerToneSchema = z.enum([
  'fuchsia',
  'conversation',
  'ai-activity',
  'vocab-focus',
]);

export const bannerRouteSchema = z.enum([
  '/app/learning',
  '/app/history',
  '/app/settings',
]);

const bannerHrefSchema = uri().refine((value) => {
  if (!/^https?:\/\//.test(value)) return false;
  try {
    const parsed = new URL(value);
    return parsed.username === '' && parsed.password === '';
  } catch {
    return false;
  }
}, 'Banner links must use HTTP or HTTPS and must not include credentials');

export const bannerActionSchema = z.discriminatedUnion('kind', [
  z.strictObject({
    kind: z.literal('route'),
    route: bannerRouteSchema,
  }),
  z.strictObject({
    kind: z.literal('custom'),
    href: bannerHrefSchema,
    openInNewTab: z.boolean(),
  }),
]);

export const bannerLocalizedTextSchema = z.strictObject({
  badgeLabel: z.string().max(40),
  title: z.string().max(120),
  description: z.string().max(400),
  actionLabel: z.string().max(80),
  imageAlt: z.string().max(160),
});

export const bannerImageSchema = z.strictObject({
  assetId: uuidV7Schema,
  url: uri(),
  width: z.literal(1200),
  height: z.literal(300),
  contentType: z.literal('image/webp'),
});

export const bannerSchema = z.strictObject({
  id: uuidV7Schema,
  position: z.number().int().min(0).max(4),
  tone: bannerToneSchema,
  action: bannerActionSchema.nullable(),
  locales: z.strictObject({
    en: bannerLocalizedTextSchema,
    id: bannerLocalizedTextSchema,
  }),
  image: bannerImageSchema.nullable(),
});

export const bannerAdminSchema = bannerSchema.extend({
  isActive: z.boolean(),
  imageAssetId: uuidV7Schema.nullable(),
  createdBy: uuidV7Schema,
  updatedBy: uuidV7Schema,
  createdAt: dateTime(),
  updatedAt: dateTime(),
});

export const bannerPublicListSchema = z.strictObject({
  items: z.array(bannerSchema).max(5),
});

export const bannerAdminListSchema = z.strictObject({
  items: z.array(bannerAdminSchema).max(5),
});

export const bannerWriteSchema = z.strictObject({
  isActive: z.boolean(),
  tone: bannerToneSchema,
  action: bannerActionSchema.nullable(),
  locales: z.strictObject({
    en: bannerLocalizedTextSchema,
    id: bannerLocalizedTextSchema,
  }),
});

export const bannerOrderSchema = z
  .strictObject({
    ids: z.array(uuidV7Schema).min(1).max(5),
  })
  .refine((value) => new Set(value.ids).size === value.ids.length, {
    message: 'Banner IDs must be unique',
    path: ['ids'],
  });

export type Banner = z.infer<typeof bannerSchema>;
export type BannerAdmin = z.infer<typeof bannerAdminSchema>;
export type BannerAction = z.infer<typeof bannerActionSchema>;
export type BannerImage = z.infer<typeof bannerImageSchema>;
export type BannerLocalizedText = z.infer<typeof bannerLocalizedTextSchema>;
export type BannerOrder = z.infer<typeof bannerOrderSchema>;
export type BannerPublicList = z.infer<typeof bannerPublicListSchema>;
export type BannerAdminList = z.infer<typeof bannerAdminListSchema>;
export type BannerWrite = z.infer<typeof bannerWriteSchema>;
