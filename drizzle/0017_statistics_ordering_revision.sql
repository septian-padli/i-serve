CREATE SEQUENCE "app"."assessment_statistics_revision_seq" AS bigint START WITH 1;--> statement-breakpoint
ALTER TABLE "app"."activity_statistics" ADD COLUMN "applied_revision" bigint DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "app"."assessment_results" ADD COLUMN "statistics_revision" bigint;--> statement-breakpoint
ALTER TABLE "app"."assessment_results" ADD COLUMN "statistics_revision_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "app"."scenario_statistics" ADD COLUMN "applied_revision" bigint DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "app"."student_activity_statistics" ADD COLUMN "applied_revision" bigint DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "app"."student_statistics" ADD COLUMN "applied_revision" bigint DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "app"."student_unit_statistics" ADD COLUMN "applied_revision" bigint DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "app"."unit_statistics" ADD COLUMN "applied_revision" bigint DEFAULT 0 NOT NULL;--> statement-breakpoint
CREATE INDEX "assessment_results_statistics_revision_idx" ON "app"."assessment_results" USING btree ("statistics_revision");--> statement-breakpoint
ALTER TABLE "app"."activity_statistics" ADD CONSTRAINT "applied_revision_chk" CHECK ("app"."activity_statistics"."applied_revision" >= 0);--> statement-breakpoint
ALTER TABLE "app"."assessment_results" ADD CONSTRAINT "assessment_results_statistics_revision_chk" CHECK (("app"."assessment_results"."statistics_revision" IS NULL) = ("app"."assessment_results"."statistics_revision_at" IS NULL)
        AND ("app"."assessment_results"."statistics_revision" IS NULL OR "app"."assessment_results"."statistics_revision" > 0)
        AND ("app"."assessment_results"."statistics_revision" IS NULL OR "app"."assessment_results"."assessed_at" IS NOT NULL));--> statement-breakpoint
ALTER TABLE "app"."scenario_statistics" ADD CONSTRAINT "applied_revision_chk" CHECK ("app"."scenario_statistics"."applied_revision" >= 0);--> statement-breakpoint
ALTER TABLE "app"."student_activity_statistics" ADD CONSTRAINT "applied_revision_chk" CHECK ("app"."student_activity_statistics"."applied_revision" >= 0);--> statement-breakpoint
ALTER TABLE "app"."student_statistics" ADD CONSTRAINT "applied_revision_chk" CHECK ("app"."student_statistics"."applied_revision" >= 0);--> statement-breakpoint
ALTER TABLE "app"."student_unit_statistics" ADD CONSTRAINT "applied_revision_chk" CHECK ("app"."student_unit_statistics"."applied_revision" >= 0);--> statement-breakpoint
ALTER TABLE "app"."unit_statistics" ADD CONSTRAINT "applied_revision_chk" CHECK ("app"."unit_statistics"."applied_revision" >= 0);