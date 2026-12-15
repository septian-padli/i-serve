CREATE TABLE "app"."audio_orphan_objects" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"object_key" text NOT NULL,
	"asset_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"state" text DEFAULT 'pending' NOT NULL,
	"cleanup_attempts" integer DEFAULT 0 NOT NULL,
	"last_error" text,
	"resolved_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "audio_orphan_objects_object_key_key" UNIQUE("object_key"),
	CONSTRAINT "audio_orphan_objects_id_uuidv7_chk" CHECK ("app"."audio_orphan_objects"."id"::text ~ '^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'),
	CONSTRAINT "audio_orphan_objects_asset_uuidv7_chk" CHECK ("app"."audio_orphan_objects"."asset_id"::text ~ '^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'),
	CONSTRAINT "audio_orphan_objects_kind_chk" CHECK ("app"."audio_orphan_objects"."kind" IN ('activity_question_audio', 'vocab_example_audio')),
	CONSTRAINT "audio_orphan_objects_state_chk" CHECK ("app"."audio_orphan_objects"."state" IN ('pending', 'cleaned')),
	CONSTRAINT "audio_orphan_objects_scope_chk" CHECK ("app"."audio_orphan_objects"."object_key" LIKE 'tts/questions/%' OR "app"."audio_orphan_objects"."object_key" LIKE 'tts/vocab/%'),
	CONSTRAINT "audio_orphan_objects_attempts_chk" CHECK ("app"."audio_orphan_objects"."cleanup_attempts" >= 0)
);
--> statement-breakpoint
CREATE TABLE "app"."vocab_selection_cycle_references" (
	"cycle_id" uuid NOT NULL,
	"reference_key" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "vocab_selection_cycle_references_pkey" PRIMARY KEY("cycle_id","reference_key"),
	CONSTRAINT "vocab_selection_cycle_references_key_chk" CHECK ("app"."vocab_selection_cycle_references"."reference_key"::text ~ '^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$')
);
--> statement-breakpoint
CREATE TABLE "app"."vocab_selection_cycles" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"student_id" uuid NOT NULL,
	"scenario_id" uuid NOT NULL,
	"cycle_no" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "vocab_selection_cycles_scope_key" UNIQUE("student_id","scenario_id","cycle_no"),
	CONSTRAINT "vocab_selection_cycles_id_uuidv7_chk" CHECK ("app"."vocab_selection_cycles"."id"::text ~ '^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'),
	CONSTRAINT "vocab_selection_cycles_no_chk" CHECK ("app"."vocab_selection_cycles"."cycle_no" > 0)
);
--> statement-breakpoint
ALTER TABLE "app"."ai_usage_records" DROP CONSTRAINT "ai_usage_records_provider_chk";--> statement-breakpoint
ALTER TABLE "app"."activity_answers" ADD COLUMN "audio_sha256" text;--> statement-breakpoint
ALTER TABLE "app"."vocab_item_attempts" ADD COLUMN "audio_sha256" text;--> statement-breakpoint
ALTER TABLE "app"."vocab_session_items" ADD COLUMN "audio_played_count" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "app"."vocab_selection_cycle_references" ADD CONSTRAINT "vocab_selection_cycle_references_cycle_fk" FOREIGN KEY ("cycle_id") REFERENCES "app"."vocab_selection_cycles"("id") ON DELETE cascade ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."vocab_selection_cycles" ADD CONSTRAINT "vocab_selection_cycles_student_fk" FOREIGN KEY ("student_id") REFERENCES "app"."user_profiles"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."vocab_selection_cycles" ADD CONSTRAINT "vocab_selection_cycles_scenario_fk" FOREIGN KEY ("scenario_id") REFERENCES "app"."scenarios"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
CREATE INDEX "audio_orphan_objects_state_created_idx" ON "app"."audio_orphan_objects" USING btree ("state","created_at");--> statement-breakpoint
CREATE INDEX "vocab_selection_cycles_lookup_idx" ON "app"."vocab_selection_cycles" USING btree ("student_id","scenario_id");--> statement-breakpoint
ALTER TABLE "app"."activity_answers" ADD CONSTRAINT "activity_answers_audio_sha_chk" CHECK (("app"."activity_answers"."audio_sha256" IS NULL OR "app"."activity_answers"."audio_sha256" ~ '^[0-9a-f]{64}$')
        AND ("app"."activity_answers"."answer_type" = 'audio' OR "app"."activity_answers"."audio_sha256" IS NULL));--> statement-breakpoint
ALTER TABLE "app"."ai_usage_records" ADD CONSTRAINT "ai_usage_records_provider_chk" CHECK ("app"."ai_usage_records"."provider" IN ('google', 'azure', 'mock-tts'));--> statement-breakpoint
ALTER TABLE "app"."vocab_item_attempts" ADD CONSTRAINT "vocab_item_attempts_audio_sha_chk" CHECK ("app"."vocab_item_attempts"."audio_sha256" IS NULL OR "app"."vocab_item_attempts"."audio_sha256" ~ '^[0-9a-f]{64}$');--> statement-breakpoint
ALTER TABLE "app"."vocab_session_items" ADD CONSTRAINT "vocab_session_items_audio_played_chk" CHECK ("app"."vocab_session_items"."audio_played_count" >= 0);