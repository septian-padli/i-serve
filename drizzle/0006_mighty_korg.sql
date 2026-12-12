CREATE TABLE "app"."banner_audit_events" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"banner_id" uuid NOT NULL,
	"action" text NOT NULL,
	"actor_profile_id" uuid NOT NULL,
	"snapshot" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "banner_audit_events_id_uuidv7_chk" CHECK (app.uuid_v7_valid("app"."banner_audit_events"."id")),
	CONSTRAINT "banner_audit_events_action_chk" CHECK ("app"."banner_audit_events"."action" IN ('created', 'updated', 'reordered', 'image_replaced', 'image_removed', 'deleted')),
	CONSTRAINT "banner_audit_events_snapshot_chk" CHECK (jsonb_typeof("app"."banner_audit_events"."snapshot") = 'object')
);
--> statement-breakpoint
CREATE TABLE "app"."banner_translations" (
	"banner_id" uuid NOT NULL,
	"locale" text NOT NULL,
	"badge_label" text DEFAULT '' NOT NULL,
	"title" text DEFAULT '' NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"action_label" text DEFAULT '' NOT NULL,
	"image_alt" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "banner_translations_pk" PRIMARY KEY("banner_id","locale"),
	CONSTRAINT "banner_translations_locale_chk" CHECK ("app"."banner_translations"."locale" IN ('en', 'id'))
);
--> statement-breakpoint
CREATE TABLE "app"."banners" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"position" integer NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"tone" text NOT NULL,
	"action_kind" text DEFAULT 'none' NOT NULL,
	"action_route" text,
	"action_custom_href" text,
	"action_open_in_new_tab" boolean DEFAULT true NOT NULL,
	"image_asset_id" uuid,
	"created_by" uuid NOT NULL,
	"updated_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "banners_id_uuidv7_chk" CHECK (app.uuid_v7_valid("app"."banners"."id")),
	CONSTRAINT "banners_position_chk" CHECK ("app"."banners"."position" >= 0),
	CONSTRAINT "banners_tone_chk" CHECK ("app"."banners"."tone" IN ('fuchsia', 'conversation', 'ai-activity', 'vocab-focus')),
	CONSTRAINT "banners_action_kind_chk" CHECK ("app"."banners"."action_kind" IN ('none', 'route', 'custom')),
	CONSTRAINT "banners_action_shape_chk" CHECK ((
        ("app"."banners"."action_kind" = 'none'
          AND "app"."banners"."action_route" IS NULL
          AND "app"."banners"."action_custom_href" IS NULL)
        OR ("app"."banners"."action_kind" = 'route'
          AND "app"."banners"."action_route" IS NOT NULL
          AND "app"."banners"."action_route" IN ('/app/learning', '/app/history', '/app/settings')
          AND "app"."banners"."action_custom_href" IS NULL)
        OR ("app"."banners"."action_kind" = 'custom'
          AND "app"."banners"."action_route" IS NULL
          AND "app"."banners"."action_custom_href" IS NOT NULL
          AND length(btrim("app"."banners"."action_custom_href")) > 0)
      ))
);
--> statement-breakpoint
ALTER TABLE "app"."banner_audit_events" ADD CONSTRAINT "banner_audit_events_actor_profile_id_fk" FOREIGN KEY ("actor_profile_id") REFERENCES "app"."user_profiles"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."banner_translations" ADD CONSTRAINT "banner_translations_banner_id_fk" FOREIGN KEY ("banner_id") REFERENCES "app"."banners"("id") ON DELETE cascade ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."banners" ADD CONSTRAINT "banners_image_asset_id_fk" FOREIGN KEY ("image_asset_id") REFERENCES "app"."learning_assets"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."banners" ADD CONSTRAINT "banners_created_by_fk" FOREIGN KEY ("created_by") REFERENCES "app"."user_profiles"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."banners" ADD CONSTRAINT "banners_updated_by_fk" FOREIGN KEY ("updated_by") REFERENCES "app"."user_profiles"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
CREATE INDEX "banner_audit_events_banner_created_idx" ON "app"."banner_audit_events" USING btree ("banner_id","created_at");--> statement-breakpoint
CREATE INDEX "banners_position_idx" ON "app"."banners" USING btree ("position","id");--> statement-breakpoint
CREATE INDEX "banners_image_asset_idx" ON "app"."banners" USING btree ("image_asset_id");