ALTER TABLE "app"."activity_questions" ADD COLUMN "question_type" text;--> statement-breakpoint
ALTER TABLE "app"."activity_questions" ADD COLUMN "source_key" text;--> statement-breakpoint
CREATE UNIQUE INDEX "activity_questions_version_source_key_idx" ON "app"."activity_questions" USING btree ("configuration_version_id","source_key") WHERE "app"."activity_questions"."source_key" IS NOT NULL;--> statement-breakpoint
ALTER TABLE "app"."activity_questions" ADD CONSTRAINT "activity_questions_type_chk" CHECK ("app"."activity_questions"."question_type" IS NULL OR "app"."activity_questions"."question_type" IN ('true_false', 'short_answer', 'sentence_completion', 'case_study'));--> statement-breakpoint
ALTER TABLE "app"."activity_questions" ADD CONSTRAINT "activity_questions_source_key_chk" CHECK ("app"."activity_questions"."source_key" IS NULL OR "app"."activity_questions"."source_key" ~ '^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$');
