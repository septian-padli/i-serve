CREATE TABLE "app"."ws_connection_tickets" (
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
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ws_connection_tickets_token_hash_key" UNIQUE("token_hash"),
	CONSTRAINT "ws_connection_tickets_id_uuidv7_chk" CHECK ("app"."ws_connection_tickets"."id"::text ~ '^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'),
	CONSTRAINT "ws_connection_tickets_token_hash_chk" CHECK ("app"."ws_connection_tickets"."token_hash" ~ '^[0-9a-f]{64}$'),
	CONSTRAINT "ws_connection_tickets_session_slug_chk" CHECK (length(btrim("app"."ws_connection_tickets"."session_slug")) > 0),
	CONSTRAINT "ws_connection_tickets_auth_session_chk" CHECK (length(btrim("app"."ws_connection_tickets"."auth_session_id")) > 0),
	CONSTRAINT "ws_connection_tickets_origin_chk" CHECK (length(btrim("app"."ws_connection_tickets"."origin")) > 0),
	CONSTRAINT "ws_connection_tickets_expiry_chk" CHECK ("app"."ws_connection_tickets"."expires_at" > "app"."ws_connection_tickets"."created_at"),
	CONSTRAINT "ws_connection_tickets_terminal_chk" CHECK (("app"."ws_connection_tickets"."consumed_at" IS NULL OR "app"."ws_connection_tickets"."revoked_at" IS NULL)
        AND ("app"."ws_connection_tickets"."consumed_at" IS NULL OR "app"."ws_connection_tickets"."consumed_at" >= "app"."ws_connection_tickets"."created_at")
        AND ("app"."ws_connection_tickets"."revoked_at" IS NULL OR "app"."ws_connection_tickets"."revoked_at" >= "app"."ws_connection_tickets"."created_at"))
);
--> statement-breakpoint
ALTER TABLE "app"."ws_connection_tickets" ADD CONSTRAINT "ws_connection_tickets_session_fk" FOREIGN KEY ("session_id") REFERENCES "app"."practice_sessions"("id") ON DELETE cascade ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."ws_connection_tickets" ADD CONSTRAINT "ws_connection_tickets_student_fk" FOREIGN KEY ("student_id") REFERENCES "app"."user_profiles"("id") ON DELETE cascade ON UPDATE restrict;--> statement-breakpoint
CREATE INDEX "ws_connection_tickets_session_idx" ON "app"."ws_connection_tickets" USING btree ("session_id");--> statement-breakpoint
CREATE INDEX "ws_connection_tickets_student_idx" ON "app"."ws_connection_tickets" USING btree ("student_id");--> statement-breakpoint
CREATE INDEX "ws_connection_tickets_expires_idx" ON "app"."ws_connection_tickets" USING btree ("expires_at");--> statement-breakpoint
CREATE TRIGGER ws_connection_tickets_updated_at BEFORE UPDATE ON "app"."ws_connection_tickets"
  FOR EACH ROW EXECUTE FUNCTION app.set_updated_at();