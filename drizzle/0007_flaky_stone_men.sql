ALTER TABLE "app"."lecturer_invitations" ADD COLUMN "delivery_state" text DEFAULT 'delivered' NOT NULL;--> statement-breakpoint
ALTER TABLE "app"."lecturer_invitations" ADD COLUMN "idempotency_hash" text;--> statement-breakpoint
ALTER TABLE "app"."lecturer_invitations" ADD COLUMN "pending_slot" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "app"."lecturer_invitations" ADD COLUMN "continuation_hash" text;--> statement-breakpoint
ALTER TABLE "app"."lecturer_invitations" ADD COLUMN "continuation_expires_at" timestamp with time zone;--> statement-breakpoint
UPDATE "app"."lecturer_invitations"
SET "pending_slot" = true
WHERE "id" IN (
  SELECT DISTINCT ON (lower("email")) "id"
  FROM "app"."lecturer_invitations"
  WHERE "accepted_at" IS NULL
    AND "revoked_at" IS NULL
    AND "delivery_state" = 'delivered'
    AND "expires_at" > now()
  ORDER BY lower("email"), "created_at" DESC
);--> statement-breakpoint
CREATE UNIQUE INDEX "lecturer_invitations_one_pending_email_key" ON "app"."lecturer_invitations" USING btree (lower("email")) WHERE "app"."lecturer_invitations"."pending_slot" = true;--> statement-breakpoint
ALTER TABLE "app"."lecturer_invitations" ADD CONSTRAINT "lecturer_invitations_continuation_hash_key" UNIQUE("continuation_hash");--> statement-breakpoint
ALTER TABLE "app"."lecturer_invitations" ADD CONSTRAINT "lecturer_invitations_delivery_state_chk" CHECK ("app"."lecturer_invitations"."delivery_state" IN ('pending_delivery', 'delivered'));--> statement-breakpoint
ALTER TABLE "app"."lecturer_invitations" ADD CONSTRAINT "lecturer_invitations_continuation_chk" CHECK (("app"."lecturer_invitations"."continuation_hash" IS NULL) = ("app"."lecturer_invitations"."continuation_expires_at" IS NULL));