CREATE TABLE "app"."realtime_connection_tickets" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"token_hash" text NOT NULL,
	"session_id" uuid NOT NULL,
	"session_slug" text NOT NULL,
	"student_id" uuid NOT NULL,
	"auth_session_id" text NOT NULL,
	"origin" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"consumed_at" timestamp with time zone,
	"revoked_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "realtime_connection_tickets_token_hash_key" UNIQUE("token_hash"),
	CONSTRAINT "realtime_connection_tickets_id_uuidv7_chk" CHECK ("app"."realtime_connection_tickets"."id"::text ~ '^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'),
	CONSTRAINT "realtime_connection_tickets_token_hash_chk" CHECK (length(btrim("app"."realtime_connection_tickets"."token_hash")) > 0),
	CONSTRAINT "realtime_connection_tickets_session_slug_chk" CHECK (length(btrim("app"."realtime_connection_tickets"."session_slug")) > 0),
	CONSTRAINT "realtime_connection_tickets_auth_session_chk" CHECK (length(btrim("app"."realtime_connection_tickets"."auth_session_id")) > 0),
	CONSTRAINT "realtime_connection_tickets_origin_chk" CHECK (length(btrim("app"."realtime_connection_tickets"."origin")) > 0)
);
--> statement-breakpoint
ALTER TABLE "app"."realtime_connection_tickets" ADD CONSTRAINT "realtime_connection_tickets_session_fk" FOREIGN KEY ("session_id") REFERENCES "app"."practice_sessions"("id") ON DELETE cascade ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."realtime_connection_tickets" ADD CONSTRAINT "realtime_connection_tickets_student_fk" FOREIGN KEY ("student_id") REFERENCES "app"."user_profiles"("id") ON DELETE cascade ON UPDATE restrict;--> statement-breakpoint
CREATE INDEX "realtime_connection_tickets_session_idx" ON "app"."realtime_connection_tickets" USING btree ("session_id");--> statement-breakpoint
CREATE INDEX "realtime_connection_tickets_expires_idx" ON "app"."realtime_connection_tickets" USING btree ("expires_at");