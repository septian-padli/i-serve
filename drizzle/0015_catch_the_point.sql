CREATE TABLE "app"."activity_selection_cycle_questions" (
	"cycle_id" uuid NOT NULL,
	"question_key" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "activity_selection_cycle_questions_pkey" PRIMARY KEY("cycle_id","question_key"),
	CONSTRAINT "activity_selection_cycle_questions_key_chk" CHECK ("app"."activity_selection_cycle_questions"."question_key"::text ~ '^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$')
);
--> statement-breakpoint
CREATE TABLE "app"."activity_selection_cycles" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"student_id" uuid NOT NULL,
	"scenario_id" uuid NOT NULL,
	"question_type" text NOT NULL,
	"cycle_no" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "activity_selection_cycles_scope_key" UNIQUE("student_id","scenario_id","question_type","cycle_no"),
	CONSTRAINT "activity_selection_cycles_id_uuidv7_chk" CHECK ("app"."activity_selection_cycles"."id"::text ~ '^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'),
	CONSTRAINT "activity_selection_cycles_type_chk" CHECK ("app"."activity_selection_cycles"."question_type" IN ('true_false', 'short_answer', 'sentence_completion', 'case_study')),
	CONSTRAINT "activity_selection_cycles_no_chk" CHECK ("app"."activity_selection_cycles"."cycle_no" > 0)
);
--> statement-breakpoint
ALTER TABLE "app"."activity_answers" DROP CONSTRAINT "activity_answers_duration_chk";--> statement-breakpoint
ALTER TABLE "app"."activity_answers" ADD COLUMN "answer_type" text DEFAULT 'audio' NOT NULL;--> statement-breakpoint
ALTER TABLE "app"."activity_answers" ADD COLUMN "boolean_value" boolean;--> statement-breakpoint
ALTER TABLE "app"."activity_sessions" ADD COLUMN "prerequisite_conversation_session_id" uuid;--> statement-breakpoint
ALTER TABLE "app"."activity_selection_cycle_questions" ADD CONSTRAINT "activity_selection_cycle_questions_cycle_fk" FOREIGN KEY ("cycle_id") REFERENCES "app"."activity_selection_cycles"("id") ON DELETE cascade ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."activity_selection_cycles" ADD CONSTRAINT "activity_selection_cycles_student_fk" FOREIGN KEY ("student_id") REFERENCES "app"."user_profiles"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."activity_selection_cycles" ADD CONSTRAINT "activity_selection_cycles_scenario_fk" FOREIGN KEY ("scenario_id") REFERENCES "app"."scenarios"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
CREATE INDEX "activity_selection_cycles_lookup_idx" ON "app"."activity_selection_cycles" USING btree ("student_id","scenario_id","question_type");--> statement-breakpoint
ALTER TABLE "app"."activity_sessions" ADD CONSTRAINT "activity_sessions_prerequisite_fk" FOREIGN KEY ("prerequisite_conversation_session_id") REFERENCES "app"."practice_sessions"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
CREATE INDEX "activity_sessions_prerequisite_idx" ON "app"."activity_sessions" USING btree ("prerequisite_conversation_session_id");--> statement-breakpoint
ALTER TABLE "app"."activity_answers" ADD CONSTRAINT "activity_answers_type_chk" CHECK ("app"."activity_answers"."answer_type" IN ('audio', 'boolean'));--> statement-breakpoint
ALTER TABLE "app"."activity_answers" ADD CONSTRAINT "activity_answers_boolean_chk" CHECK (("app"."activity_answers"."answer_type" = 'boolean') = ("app"."activity_answers"."boolean_value" IS NOT NULL));--> statement-breakpoint
ALTER TABLE "app"."activity_answers" ADD CONSTRAINT "activity_answers_duration_chk" CHECK (("app"."activity_answers"."duration_ms" IS NULL OR "app"."activity_answers"."duration_ms" >= 0)
        AND ("app"."activity_answers"."answer_type" = 'audio' OR "app"."activity_answers"."duration_ms" IS NULL));