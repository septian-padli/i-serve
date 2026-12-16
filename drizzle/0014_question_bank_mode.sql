ALTER TABLE "app"."spoken_activity_configurations" ADD COLUMN "question_bank_mode" text DEFAULT 'legacy' NOT NULL;--> statement-breakpoint
UPDATE "app"."spoken_activity_configurations" AS sac
   SET "question_bank_mode" = 'categorized'
 WHERE EXISTS (
   SELECT 1
     FROM "app"."activity_questions" AS q
    WHERE q."configuration_version_id" = sac."configuration_version_id"
      AND q."question_type" IS NOT NULL
 );--> statement-breakpoint
ALTER TABLE "app"."spoken_activity_configurations" ADD CONSTRAINT "spoken_activity_configurations_bank_mode_chk" CHECK ("app"."spoken_activity_configurations"."question_bank_mode" IN ('legacy', 'categorized'));
