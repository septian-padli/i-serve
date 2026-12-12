import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  foreignKey,
  index,
  integer,
  primaryKey,
  text,
  uuid,
} from 'drizzle-orm/pg-core';
import {
  appSchema,
  createdAt,
  isJsonObject,
  jsonColumn,
  oneOf,
  updatedAt,
  uuidPk,
} from './common';
import { learningAssets } from './content';
import { userProfiles } from './identity';

/** Global Student dashboard banner identity and editorial settings. */
export const banners = appSchema.table(
  'banners',
  {
    id: uuidPk(),
    position: integer().notNull(),
    isActive: boolean('is_active').notNull().default(true),
    tone: text().notNull(),
    actionKind: text('action_kind').notNull().default('none'),
    actionRoute: text('action_route'),
    actionCustomHref: text('action_custom_href'),
    actionOpenInNewTab: boolean('action_open_in_new_tab')
      .notNull()
      .default(true),
    imageAssetId: uuid('image_asset_id'),
    createdBy: uuid('created_by').notNull(),
    updatedBy: uuid('updated_by').notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    index('banners_position_idx').on(table.position, table.id),
    index('banners_image_asset_idx').on(table.imageAssetId),
    foreignKey({
      name: 'banners_image_asset_id_fk',
      columns: [table.imageAssetId],
      foreignColumns: [learningAssets.id],
    })
      .onDelete('restrict')
      .onUpdate('restrict'),
    foreignKey({
      name: 'banners_created_by_fk',
      columns: [table.createdBy],
      foreignColumns: [userProfiles.id],
    })
      .onDelete('restrict')
      .onUpdate('restrict'),
    foreignKey({
      name: 'banners_updated_by_fk',
      columns: [table.updatedBy],
      foreignColumns: [userProfiles.id],
    })
      .onDelete('restrict')
      .onUpdate('restrict'),
    check('banners_id_uuidv7_chk', sql`app.uuid_v7_valid(${table.id})`),
    check('banners_position_chk', sql`${table.position} >= 0`),
    check(
      'banners_tone_chk',
      oneOf(table.tone, [
        'fuchsia',
        'conversation',
        'ai-activity',
        'vocab-focus',
      ]),
    ),
    check(
      'banners_action_kind_chk',
      oneOf(table.actionKind, ['none', 'route', 'custom']),
    ),
    check(
      'banners_action_shape_chk',
      sql`(
        (${table.actionKind} = 'none'
          AND ${table.actionRoute} IS NULL
          AND ${table.actionCustomHref} IS NULL)
        OR (${table.actionKind} = 'route'
          AND ${table.actionRoute} IS NOT NULL
          AND ${oneOf(table.actionRoute, [
            '/app/learning',
            '/app/history',
            '/app/settings',
          ])}
          AND ${table.actionCustomHref} IS NULL)
        OR (${table.actionKind} = 'custom'
          AND ${table.actionRoute} IS NULL
          AND ${table.actionCustomHref} IS NOT NULL
          AND length(btrim(${table.actionCustomHref})) > 0)
      )`,
    ),
  ],
);

/** Bilingual copy for one banner. Missing copy falls back at read time. */
export const bannerTranslations = appSchema.table(
  'banner_translations',
  {
    bannerId: uuid('banner_id').notNull(),
    locale: text().notNull(),
    badgeLabel: text('badge_label').notNull().default(''),
    title: text().notNull().default(''),
    description: text().notNull().default(''),
    actionLabel: text('action_label').notNull().default(''),
    imageAlt: text('image_alt').notNull().default(''),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    primaryKey({
      name: 'banner_translations_pk',
      columns: [table.bannerId, table.locale],
    }),
    foreignKey({
      name: 'banner_translations_banner_id_fk',
      columns: [table.bannerId],
      foreignColumns: [banners.id],
    })
      .onDelete('cascade')
      .onUpdate('restrict'),
    check('banner_translations_locale_chk', oneOf(table.locale, ['en', 'id'])),
  ],
);

/** Append-only editorial audit trail. Survives banner deletion by design. */
export const bannerAuditEvents = appSchema.table(
  'banner_audit_events',
  {
    id: uuidPk(),
    bannerId: uuid('banner_id').notNull(),
    action: text().notNull(),
    actorProfileId: uuid('actor_profile_id').notNull(),
    snapshot: jsonColumn().notNull(),
    createdAt: createdAt(),
  },
  (table) => [
    index('banner_audit_events_banner_created_idx').on(
      table.bannerId,
      table.createdAt,
    ),
    foreignKey({
      name: 'banner_audit_events_actor_profile_id_fk',
      columns: [table.actorProfileId],
      foreignColumns: [userProfiles.id],
    })
      .onDelete('restrict')
      .onUpdate('restrict'),
    check(
      'banner_audit_events_id_uuidv7_chk',
      sql`app.uuid_v7_valid(${table.id})`,
    ),
    check(
      'banner_audit_events_action_chk',
      oneOf(table.action, [
        'created',
        'updated',
        'reordered',
        'image_replaced',
        'image_removed',
        'deleted',
      ]),
    ),
    check('banner_audit_events_snapshot_chk', isJsonObject(table.snapshot)),
  ],
);

export type Banner = typeof banners.$inferSelect;
export type BannerTranslation = typeof bannerTranslations.$inferSelect;
export type BannerAuditEvent = typeof bannerAuditEvents.$inferSelect;
