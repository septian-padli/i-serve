CREATE SCHEMA "app";
--> statement-breakpoint
-- UUIDv7 shape validator used by generated CHECK constraints. PostgreSQL 18
-- provides uuidv7(); this function only rejects non-v7/non-RFC-4122 values.
CREATE FUNCTION app.uuid_v7_valid(value uuid) RETURNS boolean
LANGUAGE sql IMMUTABLE PARALLEL SAFE
AS $$
  SELECT value::text ~ '^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
$$;
--> statement-breakpoint
CREATE TABLE "app"."accounts" (
	"id" text PRIMARY KEY NOT NULL,
	"accountId" text NOT NULL,
	"providerId" text NOT NULL,
	"userId" text NOT NULL,
	"accessToken" text,
	"refreshToken" text,
	"idToken" text,
	"accessTokenExpiresAt" timestamp with time zone,
	"refreshTokenExpiresAt" timestamp with time zone,
	"scope" text,
	"password" text,
	"createdAt" timestamp with time zone NOT NULL,
	"updatedAt" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "app"."sessions" (
	"id" text PRIMARY KEY NOT NULL,
	"expiresAt" timestamp with time zone NOT NULL,
	"token" text NOT NULL,
	"createdAt" timestamp with time zone NOT NULL,
	"updatedAt" timestamp with time zone NOT NULL,
	"ipAddress" text,
	"userAgent" text,
	"userId" text NOT NULL,
	CONSTRAINT "sessions_token_unique" UNIQUE("token")
);
--> statement-breakpoint
CREATE TABLE "app"."lecturer_invitations" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"issued_by" uuid NOT NULL,
	"accepted_by" uuid,
	"email" text NOT NULL,
	"token_hash" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"accepted_at" timestamp with time zone,
	"revoked_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "lecturer_invitations_token_hash_key" UNIQUE("token_hash"),
	CONSTRAINT "lecturer_invitations_id_uuidv7_chk" CHECK (app.uuid_v7_valid("app"."lecturer_invitations"."id")),
	CONSTRAINT "lecturer_invitations_expiry_chk" CHECK ("app"."lecturer_invitations"."expires_at" > "app"."lecturer_invitations"."created_at"),
	CONSTRAINT "lecturer_invitations_consumption_chk" CHECK (NOT ("app"."lecturer_invitations"."accepted_at" IS NOT NULL AND "app"."lecturer_invitations"."revoked_at" IS NOT NULL)
        AND ("app"."lecturer_invitations"."accepted_at" IS NULL OR "app"."lecturer_invitations"."accepted_at" >= "app"."lecturer_invitations"."created_at")
        AND ("app"."lecturer_invitations"."revoked_at" IS NULL OR "app"."lecturer_invitations"."revoked_at" >= "app"."lecturer_invitations"."created_at")
        AND ("app"."lecturer_invitations"."accepted_by" IS NULL OR "app"."lecturer_invitations"."accepted_at" IS NOT NULL)),
	CONSTRAINT "lecturer_invitations_email_chk" CHECK (length(btrim("app"."lecturer_invitations"."email")) > 3)
);
--> statement-breakpoint
CREATE TABLE "app"."user_profiles" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"auth_user_id" text,
	"slug" text NOT NULL,
	"role" text NOT NULL,
	"status" text NOT NULL,
	"preferred_locale" text,
	"status_changed_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "user_profiles_auth_user_id_key" UNIQUE("auth_user_id"),
	CONSTRAINT "user_profiles_slug_key" UNIQUE("slug"),
	CONSTRAINT "user_profiles_id_uuidv7_chk" CHECK (app.uuid_v7_valid("app"."user_profiles"."id")),
	CONSTRAINT "user_profiles_role_chk" CHECK ("app"."user_profiles"."role" IN ('student', 'lecturer')),
	CONSTRAINT "user_profiles_status_chk" CHECK ("app"."user_profiles"."status" IN ('active', 'inactive')),
	CONSTRAINT "user_profiles_active_link_chk" CHECK ("app"."user_profiles"."status" <> 'active' OR "app"."user_profiles"."auth_user_id" IS NOT NULL),
	CONSTRAINT "user_profiles_locale_chk" CHECK ("app"."user_profiles"."preferred_locale" IS NULL OR "app"."user_profiles"."preferred_locale" IN ('en', 'id')),
	CONSTRAINT "user_profiles_slug_chk" CHECK ("app"."user_profiles"."slug" ~ '^[a-z][a-z0-9_]{15,79}$')
);
--> statement-breakpoint
CREATE TABLE "app"."users" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"email" text NOT NULL,
	"emailVerified" boolean DEFAULT false NOT NULL,
	"image" text,
	"createdAt" timestamp with time zone NOT NULL,
	"updatedAt" timestamp with time zone NOT NULL,
	CONSTRAINT "users_email_unique" UNIQUE("email")
);
--> statement-breakpoint
CREATE TABLE "app"."verifications" (
	"id" text PRIMARY KEY NOT NULL,
	"identifier" text NOT NULL,
	"value" text NOT NULL,
	"expiresAt" timestamp with time zone NOT NULL,
	"createdAt" timestamp with time zone NOT NULL,
	"updatedAt" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "app"."ai_configuration_versions" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"activity_type" text NOT NULL,
	"configuration_key" text NOT NULL,
	"version_no" integer NOT NULL,
	"rubric_version_id" uuid,
	"capabilities" jsonb NOT NULL,
	"config_digest" text NOT NULL,
	"schema_version" integer DEFAULT 1 NOT NULL,
	"source_revision" text,
	"sealed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ai_configuration_versions_type_key_version_key" UNIQUE("activity_type","configuration_key","version_no"),
	CONSTRAINT "ai_configuration_versions_id_activity_key" UNIQUE("id","activity_type"),
	CONSTRAINT "ai_configuration_versions_id_uuidv7_chk" CHECK ("app"."ai_configuration_versions"."id"::text ~ '^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'),
	CONSTRAINT "ai_configuration_versions_activity_type_chk" CHECK ("app"."ai_configuration_versions"."activity_type" IN ('conversation', 'activity', 'vocab_focus')),
	CONSTRAINT "ai_configuration_versions_configuration_key_chk" CHECK (length(btrim("app"."ai_configuration_versions"."configuration_key")) > 0),
	CONSTRAINT "ai_configuration_versions_version_no_chk" CHECK ("app"."ai_configuration_versions"."version_no" > 0),
	CONSTRAINT "ai_configuration_versions_capabilities_chk" CHECK (jsonb_typeof("app"."ai_configuration_versions"."capabilities") = 'object'),
	CONSTRAINT "ai_configuration_versions_config_digest_chk" CHECK ("app"."ai_configuration_versions"."config_digest" ~ '^[0-9a-f]{64}$'),
	CONSTRAINT "ai_configuration_versions_schema_chk" CHECK ("app"."ai_configuration_versions"."schema_version" > 0)
);
--> statement-breakpoint
CREATE TABLE "app"."rubric_criteria" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"rubric_version_id" uuid NOT NULL,
	"criterion_key" text NOT NULL,
	"label" text NOT NULL,
	"description" text,
	"position" integer NOT NULL,
	"required" boolean NOT NULL,
	"rating_min" numeric,
	"rating_max" numeric,
	"rating_step" numeric,
	"weight" numeric,
	"descriptors" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"schema_version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "rubric_criteria_version_key_key" UNIQUE("rubric_version_id","criterion_key"),
	CONSTRAINT "rubric_criteria_version_position_key" UNIQUE("rubric_version_id","position"),
	CONSTRAINT "rubric_criteria_version_id_key" UNIQUE("rubric_version_id","id"),
	CONSTRAINT "rubric_criteria_id_uuidv7_chk" CHECK ("app"."rubric_criteria"."id"::text ~ '^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'),
	CONSTRAINT "rubric_criteria_criterion_key_chk" CHECK (length(btrim("app"."rubric_criteria"."criterion_key")) > 0),
	CONSTRAINT "rubric_criteria_label_chk" CHECK (length(btrim("app"."rubric_criteria"."label")) > 0),
	CONSTRAINT "rubric_criteria_position_chk" CHECK ("app"."rubric_criteria"."position" > 0),
	CONSTRAINT "rubric_criteria_rating_bounds_chk" CHECK (("app"."rubric_criteria"."rating_min" IS NULL) = ("app"."rubric_criteria"."rating_max" IS NULL)
        AND ("app"."rubric_criteria"."rating_min" IS NULL OR ("app"."rubric_criteria"."rating_min" <= "app"."rubric_criteria"."rating_max"
          AND "app"."rubric_criteria"."rating_min"::text NOT IN ('NaN', 'Infinity', '-Infinity')
          AND "app"."rubric_criteria"."rating_max"::text NOT IN ('NaN', 'Infinity', '-Infinity')))),
	CONSTRAINT "rubric_criteria_rating_step_chk" CHECK ("app"."rubric_criteria"."rating_step" IS NULL OR ("app"."rubric_criteria"."rating_min" IS NOT NULL
        AND "app"."rubric_criteria"."rating_step" > 0
        AND "app"."rubric_criteria"."rating_step"::text NOT IN ('NaN', 'Infinity', '-Infinity'))),
	CONSTRAINT "rubric_criteria_weight_chk" CHECK ("app"."rubric_criteria"."weight" IS NULL OR ("app"."rubric_criteria"."weight" >= 0
        AND "app"."rubric_criteria"."weight"::text NOT IN ('NaN', 'Infinity', '-Infinity'))),
	CONSTRAINT "rubric_criteria_descriptors_chk" CHECK (jsonb_typeof("app"."rubric_criteria"."descriptors") = 'object'),
	CONSTRAINT "rubric_criteria_schema_chk" CHECK ("app"."rubric_criteria"."schema_version" > 0)
);
--> statement-breakpoint
CREATE TABLE "app"."rubric_versions" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"activity_type" text NOT NULL,
	"rubric_key" text NOT NULL,
	"version_no" integer NOT NULL,
	"label" text NOT NULL,
	"score_min" numeric,
	"score_max" numeric,
	"formula_key" text,
	"formula_parameters" jsonb,
	"source_reference" text,
	"approval_reference" text,
	"approved_at" timestamp with time zone,
	"schema_version" integer DEFAULT 1 NOT NULL,
	"sealed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "rubric_versions_activity_key_version_key" UNIQUE("activity_type","rubric_key","version_no"),
	CONSTRAINT "rubric_versions_id_activity_key" UNIQUE("id","activity_type"),
	CONSTRAINT "rubric_versions_id_uuidv7_chk" CHECK ("app"."rubric_versions"."id"::text ~ '^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'),
	CONSTRAINT "rubric_versions_activity_type_chk" CHECK ("app"."rubric_versions"."activity_type" IN ('conversation', 'activity', 'vocab_focus')),
	CONSTRAINT "rubric_versions_rubric_key_chk" CHECK (length(btrim("app"."rubric_versions"."rubric_key")) > 0),
	CONSTRAINT "rubric_versions_version_no_chk" CHECK ("app"."rubric_versions"."version_no" > 0),
	CONSTRAINT "rubric_versions_label_chk" CHECK (length(btrim("app"."rubric_versions"."label")) > 0),
	CONSTRAINT "rubric_versions_score_bounds_chk" CHECK (("app"."rubric_versions"."score_min" IS NULL) = ("app"."rubric_versions"."score_max" IS NULL)
        AND ("app"."rubric_versions"."score_min" IS NULL OR ("app"."rubric_versions"."score_min" <= "app"."rubric_versions"."score_max"
          AND "app"."rubric_versions"."score_min"::text NOT IN ('NaN', 'Infinity', '-Infinity')
          AND "app"."rubric_versions"."score_max"::text NOT IN ('NaN', 'Infinity', '-Infinity')))),
	CONSTRAINT "rubric_versions_formula_params_chk" CHECK ("app"."rubric_versions"."formula_parameters" IS NULL OR jsonb_typeof("app"."rubric_versions"."formula_parameters") = 'object'),
	CONSTRAINT "rubric_versions_schema_chk" CHECK ("app"."rubric_versions"."schema_version" > 0),
	CONSTRAINT "rubric_versions_approval_chk" CHECK ("app"."rubric_versions"."approved_at" IS NULL OR ("app"."rubric_versions"."approval_reference" IS NOT NULL
        AND "app"."rubric_versions"."formula_key" IS NOT NULL AND "app"."rubric_versions"."score_min" IS NOT NULL
        AND "app"."rubric_versions"."score_max" IS NOT NULL AND "app"."rubric_versions"."sealed_at" IS NOT NULL))
);
--> statement-breakpoint
CREATE TABLE "app"."learning_asset_links" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"asset_id" uuid NOT NULL,
	"unit_version_id" uuid,
	"scenario_version_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "learning_asset_links_id_uuidv7_chk" CHECK (app.uuid_v7_valid("app"."learning_asset_links"."id")),
	CONSTRAINT "learning_asset_links_single_owner_chk" CHECK (num_nonnulls("app"."learning_asset_links"."unit_version_id", "app"."learning_asset_links"."scenario_version_id") = 1)
);
--> statement-breakpoint
CREATE TABLE "app"."learning_assets" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"object_key" text NOT NULL,
	"kind" text NOT NULL,
	"content_type" text NOT NULL,
	"byte_size" bigint,
	"sha256" text,
	"state" text NOT NULL,
	"verified_at" timestamp with time zone,
	"source_digest" text,
	"ai_configuration_version_id" uuid,
	"generation_metadata" jsonb,
	"reviewed_at" timestamp with time zone,
	"reviewed_by" uuid,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "learning_assets_object_key_key" UNIQUE("object_key"),
	CONSTRAINT "learning_assets_id_uuidv7_chk" CHECK (app.uuid_v7_valid("app"."learning_assets"."id")),
	CONSTRAINT "learning_assets_kind_chk" CHECK ("app"."learning_assets"."kind" IN ('image', 'activity_question_audio', 'vocab_example_audio', 'other_material')),
	CONSTRAINT "learning_assets_state_chk" CHECK ("app"."learning_assets"."state" IN ('pending', 'ready', 'failed', 'deleting')),
	CONSTRAINT "learning_assets_bytes_chk" CHECK ("app"."learning_assets"."byte_size" IS NULL OR "app"."learning_assets"."byte_size" > 0),
	CONSTRAINT "learning_assets_sha_chk" CHECK ("app"."learning_assets"."sha256" IS NULL OR "app"."learning_assets"."sha256" ~ '^[0-9a-f]{64}$'),
	CONSTRAINT "learning_assets_source_digest_chk" CHECK ("app"."learning_assets"."source_digest" IS NULL OR "app"."learning_assets"."source_digest" ~ '^[0-9a-f]{64}$'),
	CONSTRAINT "learning_assets_ready_chk" CHECK ("app"."learning_assets"."state" <> 'ready' OR ("app"."learning_assets"."verified_at" IS NOT NULL
        AND "app"."learning_assets"."byte_size" IS NOT NULL AND "app"."learning_assets"."sha256" IS NOT NULL)),
	CONSTRAINT "learning_assets_audio_provenance_chk" CHECK (NOT ("app"."learning_assets"."kind" IN ('activity_question_audio', 'vocab_example_audio') AND "app"."learning_assets"."state" = 'ready')
        OR ("app"."learning_assets"."source_digest" IS NOT NULL
          AND "app"."learning_assets"."ai_configuration_version_id" IS NOT NULL
          AND "app"."learning_assets"."generation_metadata" IS NOT NULL)),
	CONSTRAINT "learning_assets_review_pair_chk" CHECK (("app"."learning_assets"."reviewed_at" IS NULL) = ("app"."learning_assets"."reviewed_by" IS NULL)),
	CONSTRAINT "learning_assets_reviewed_state_chk" CHECK ("app"."learning_assets"."reviewed_at" IS NULL OR "app"."learning_assets"."state" IN ('ready', 'deleting')),
	CONSTRAINT "learning_assets_generation_metadata_chk" CHECK ("app"."learning_assets"."generation_metadata" IS NULL OR jsonb_typeof("app"."learning_assets"."generation_metadata") = 'object'),
	CONSTRAINT "learning_assets_content_type_chk" CHECK (length(btrim("app"."learning_assets"."content_type")) > 0)
);
--> statement-breakpoint
CREATE TABLE "app"."learning_unit_versions" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"unit_id" uuid NOT NULL,
	"version_no" integer NOT NULL,
	"sealed_at" timestamp with time zone,
	"title" text NOT NULL,
	"summary" text,
	"objectives" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"materials" jsonb NOT NULL,
	"schema_version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "learning_unit_versions_unit_version_key" UNIQUE("unit_id","version_no"),
	CONSTRAINT "learning_unit_versions_unit_id_key" UNIQUE("unit_id","id"),
	CONSTRAINT "learning_unit_versions_id_uuidv7_chk" CHECK (app.uuid_v7_valid("app"."learning_unit_versions"."id")),
	CONSTRAINT "learning_unit_versions_version_no_chk" CHECK ("app"."learning_unit_versions"."version_no" > 0),
	CONSTRAINT "learning_unit_versions_title_chk" CHECK (length(btrim("app"."learning_unit_versions"."title")) > 0),
	CONSTRAINT "learning_unit_versions_objectives_chk" CHECK (jsonb_typeof("app"."learning_unit_versions"."objectives") = 'array'),
	CONSTRAINT "learning_unit_versions_materials_chk" CHECK (jsonb_typeof("app"."learning_unit_versions"."materials") = 'object'),
	CONSTRAINT "learning_unit_versions_schema_chk" CHECK ("app"."learning_unit_versions"."schema_version" > 0)
);
--> statement-breakpoint
CREATE TABLE "app"."learning_units" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"slug" text NOT NULL,
	"published_version_id" uuid,
	"slug_locked_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "learning_units_slug_key" UNIQUE("slug"),
	CONSTRAINT "learning_units_id_uuidv7_chk" CHECK (app.uuid_v7_valid("app"."learning_units"."id")),
	CONSTRAINT "learning_units_slug_chk" CHECK ("app"."learning_units"."slug" ~ '^[a-z0-9]+(-[a-z0-9]+)*$' AND "app"."learning_units"."slug" <> 'create'),
	CONSTRAINT "learning_units_published_lock_chk" CHECK ("app"."learning_units"."published_version_id" IS NULL OR "app"."learning_units"."slug_locked_at" IS NOT NULL)
);
--> statement-breakpoint
CREATE TABLE "app"."scenario_versions" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"scenario_id" uuid NOT NULL,
	"version_no" integer NOT NULL,
	"sealed_at" timestamp with time zone,
	"title" text NOT NULL,
	"summary" text,
	"objectives" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"context" jsonb NOT NULL,
	"materials" jsonb,
	"schema_version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "scenario_versions_scenario_version_key" UNIQUE("scenario_id","version_no"),
	CONSTRAINT "scenario_versions_scenario_id_key" UNIQUE("scenario_id","id"),
	CONSTRAINT "scenario_versions_id_uuidv7_chk" CHECK (app.uuid_v7_valid("app"."scenario_versions"."id")),
	CONSTRAINT "scenario_versions_version_no_chk" CHECK ("app"."scenario_versions"."version_no" > 0),
	CONSTRAINT "scenario_versions_title_chk" CHECK (length(btrim("app"."scenario_versions"."title")) > 0),
	CONSTRAINT "scenario_versions_objectives_chk" CHECK (jsonb_typeof("app"."scenario_versions"."objectives") = 'array'),
	CONSTRAINT "scenario_versions_context_chk" CHECK (jsonb_typeof("app"."scenario_versions"."context") = 'object'),
	CONSTRAINT "scenario_versions_materials_chk" CHECK ("app"."scenario_versions"."materials" IS NULL OR jsonb_typeof("app"."scenario_versions"."materials") = 'object'),
	CONSTRAINT "scenario_versions_schema_chk" CHECK ("app"."scenario_versions"."schema_version" > 0)
);
--> statement-breakpoint
CREATE TABLE "app"."scenarios" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"unit_id" uuid NOT NULL,
	"slug" text NOT NULL,
	"published_version_id" uuid,
	"slug_locked_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "scenarios_unit_slug_key" UNIQUE("unit_id","slug"),
	CONSTRAINT "scenarios_unit_id_key" UNIQUE("unit_id","id"),
	CONSTRAINT "scenarios_id_uuidv7_chk" CHECK (app.uuid_v7_valid("app"."scenarios"."id")),
	CONSTRAINT "scenarios_slug_chk" CHECK ("app"."scenarios"."slug" ~ '^[a-z0-9]+(-[a-z0-9]+)*$' AND "app"."scenarios"."slug" <> 'create'),
	CONSTRAINT "scenarios_published_lock_chk" CHECK ("app"."scenarios"."published_version_id" IS NULL OR "app"."scenarios"."slug_locked_at" IS NOT NULL)
);
--> statement-breakpoint
CREATE TABLE "app"."activity_configuration_versions" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"configuration_id" uuid NOT NULL,
	"version_no" integer NOT NULL,
	"sealed_at" timestamp with time zone,
	"activity_type" text NOT NULL,
	"ai_configuration_version_id" uuid,
	"training_parameters" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"schema_version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "activity_configuration_versions_config_version_key" UNIQUE("configuration_id","version_no"),
	CONSTRAINT "activity_configuration_versions_config_id_key" UNIQUE("configuration_id","id"),
	CONSTRAINT "activity_configuration_versions_id_type_key" UNIQUE("id","activity_type"),
	CONSTRAINT "activity_configuration_versions_id_uuidv7_chk" CHECK ("app"."activity_configuration_versions"."id"::text ~ '^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'),
	CONSTRAINT "activity_configuration_versions_version_no_chk" CHECK ("app"."activity_configuration_versions"."version_no" > 0),
	CONSTRAINT "activity_configuration_versions_activity_type_chk" CHECK ("app"."activity_configuration_versions"."activity_type" IN ('conversation', 'activity', 'vocab_focus')),
	CONSTRAINT "activity_configuration_versions_training_params_chk" CHECK (jsonb_typeof("app"."activity_configuration_versions"."training_parameters") = 'object'),
	CONSTRAINT "activity_configuration_versions_schema_chk" CHECK ("app"."activity_configuration_versions"."schema_version" > 0)
);
--> statement-breakpoint
CREATE TABLE "app"."activity_configurations" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"scenario_id" uuid NOT NULL,
	"activity_type" text NOT NULL,
	"enabled" boolean DEFAULT false NOT NULL,
	"published_version_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "activity_configurations_scenario_type_key" UNIQUE("scenario_id","activity_type"),
	CONSTRAINT "activity_configurations_scenario_id_type_key" UNIQUE("scenario_id","id","activity_type"),
	CONSTRAINT "activity_configurations_id_type_key" UNIQUE("id","activity_type"),
	CONSTRAINT "activity_configurations_id_uuidv7_chk" CHECK ("app"."activity_configurations"."id"::text ~ '^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'),
	CONSTRAINT "activity_configurations_activity_type_chk" CHECK ("app"."activity_configurations"."activity_type" IN ('conversation', 'activity', 'vocab_focus')),
	CONSTRAINT "activity_configurations_enabled_chk" CHECK (NOT "app"."activity_configurations"."enabled" OR "app"."activity_configurations"."published_version_id" IS NOT NULL)
);
--> statement-breakpoint
CREATE TABLE "app"."activity_questions" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"configuration_version_id" uuid NOT NULL,
	"question_key" uuid DEFAULT uuidv7() NOT NULL,
	"question_text" text NOT NULL,
	"reference_answer" text,
	"expected_points" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"eligible" boolean DEFAULT true NOT NULL,
	"position" integer NOT NULL,
	"audio_asset_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "activity_questions_version_key_key" UNIQUE("configuration_version_id","question_key"),
	CONSTRAINT "activity_questions_version_position_key" UNIQUE("configuration_version_id","position"),
	CONSTRAINT "activity_questions_version_id_key" UNIQUE("configuration_version_id","id"),
	CONSTRAINT "activity_questions_id_uuidv7_chk" CHECK ("app"."activity_questions"."id"::text ~ '^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'),
	CONSTRAINT "activity_questions_key_uuidv7_chk" CHECK ("app"."activity_questions"."question_key"::text ~ '^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'),
	CONSTRAINT "activity_questions_position_chk" CHECK ("app"."activity_questions"."position" > 0),
	CONSTRAINT "activity_questions_text_chk" CHECK (length(btrim("app"."activity_questions"."question_text")) > 0),
	CONSTRAINT "activity_questions_points_chk" CHECK (jsonb_typeof("app"."activity_questions"."expected_points") = 'array')
);
--> statement-breakpoint
CREATE TABLE "app"."conversation_configurations" (
	"configuration_version_id" uuid PRIMARY KEY NOT NULL,
	"initiator" text NOT NULL,
	"reference_dialogues" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"guest_profile" jsonb NOT NULL,
	"student_role" text NOT NULL,
	"meaning" text,
	"rules" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"simulation_facts" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"simulation_events" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"adaptive_prompts" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"objective_rules" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"expected_outcome" jsonb,
	"inactivity_limit_ms" bigint,
	"max_duration_ms" bigint,
	"schema_version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "conversation_configurations_initiator_chk" CHECK ("app"."conversation_configurations"."initiator" IN ('student', 'ai')),
	CONSTRAINT "conversation_configurations_role_chk" CHECK (length(btrim("app"."conversation_configurations"."student_role")) > 0),
	CONSTRAINT "conversation_configurations_dialogues_chk" CHECK (jsonb_typeof("app"."conversation_configurations"."reference_dialogues") = 'array'),
	CONSTRAINT "conversation_configurations_guest_chk" CHECK (jsonb_typeof("app"."conversation_configurations"."guest_profile") = 'object'),
	CONSTRAINT "conversation_configurations_rules_chk" CHECK (jsonb_typeof("app"."conversation_configurations"."rules") = 'array'),
	CONSTRAINT "conversation_configurations_facts_chk" CHECK (jsonb_typeof("app"."conversation_configurations"."simulation_facts") = 'object'),
	CONSTRAINT "conversation_configurations_events_chk" CHECK (jsonb_typeof("app"."conversation_configurations"."simulation_events") = 'array'),
	CONSTRAINT "conversation_configurations_adaptive_chk" CHECK (jsonb_typeof("app"."conversation_configurations"."adaptive_prompts") = 'array'),
	CONSTRAINT "conversation_configurations_objectives_chk" CHECK (jsonb_typeof("app"."conversation_configurations"."objective_rules") = 'array'),
	CONSTRAINT "conversation_configurations_outcome_chk" CHECK ("app"."conversation_configurations"."expected_outcome" IS NULL OR jsonb_typeof("app"."conversation_configurations"."expected_outcome") = 'object'),
	CONSTRAINT "conversation_configurations_limits_chk" CHECK (("app"."conversation_configurations"."inactivity_limit_ms" IS NULL OR "app"."conversation_configurations"."inactivity_limit_ms" > 0)
        AND ("app"."conversation_configurations"."max_duration_ms" IS NULL OR "app"."conversation_configurations"."max_duration_ms" > 0)),
	CONSTRAINT "conversation_configurations_schema_chk" CHECK ("app"."conversation_configurations"."schema_version" > 0)
);
--> statement-breakpoint
CREATE TABLE "app"."spoken_activity_configurations" (
	"configuration_version_id" uuid PRIMARY KEY NOT NULL,
	"replay_limit" integer,
	"show_question_text" boolean,
	"max_answer_duration_ms" bigint,
	"max_answer_submissions" integer,
	CONSTRAINT "spoken_activity_configurations_replay_chk" CHECK ("app"."spoken_activity_configurations"."replay_limit" IS NULL OR "app"."spoken_activity_configurations"."replay_limit" >= 0),
	CONSTRAINT "spoken_activity_configurations_duration_chk" CHECK ("app"."spoken_activity_configurations"."max_answer_duration_ms" IS NULL OR "app"."spoken_activity_configurations"."max_answer_duration_ms" > 0),
	CONSTRAINT "spoken_activity_configurations_submissions_chk" CHECK ("app"."spoken_activity_configurations"."max_answer_submissions" IS NULL OR "app"."spoken_activity_configurations"."max_answer_submissions" > 0)
);
--> statement-breakpoint
CREATE TABLE "app"."vocab_configurations" (
	"configuration_version_id" uuid PRIMARY KEY NOT NULL,
	"item_count" integer,
	"minimum_score" numeric,
	"max_academic_attempts" integer,
	"selection_policy" jsonb,
	"progression_policy" jsonb,
	"reference_audio_enabled" boolean,
	"reference_audio_replay_limit" integer,
	"schema_version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "vocab_configurations_item_count_chk" CHECK ("app"."vocab_configurations"."item_count" IS NULL OR "app"."vocab_configurations"."item_count" > 0),
	CONSTRAINT "vocab_configurations_min_score_chk" CHECK ("app"."vocab_configurations"."minimum_score" IS NULL OR ("app"."vocab_configurations"."minimum_score" >= 0
        AND "app"."vocab_configurations"."minimum_score"::text NOT IN ('NaN', 'Infinity', '-Infinity'))),
	CONSTRAINT "vocab_configurations_attempts_chk" CHECK ("app"."vocab_configurations"."max_academic_attempts" IS NULL OR "app"."vocab_configurations"."max_academic_attempts" > 0),
	CONSTRAINT "vocab_configurations_policies_chk" CHECK (("app"."vocab_configurations"."selection_policy" IS NULL OR jsonb_typeof("app"."vocab_configurations"."selection_policy") = 'object')
        AND ("app"."vocab_configurations"."progression_policy" IS NULL OR jsonb_typeof("app"."vocab_configurations"."progression_policy") = 'object')),
	CONSTRAINT "vocab_configurations_replay_chk" CHECK ("app"."vocab_configurations"."reference_audio_replay_limit" IS NULL OR "app"."vocab_configurations"."reference_audio_replay_limit" >= 0),
	CONSTRAINT "vocab_configurations_schema_chk" CHECK ("app"."vocab_configurations"."schema_version" > 0)
);
--> statement-breakpoint
CREATE TABLE "app"."vocab_references" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"configuration_version_id" uuid NOT NULL,
	"reference_key" uuid DEFAULT uuidv7() NOT NULL,
	"reference_text" text NOT NULL,
	"text_kind" text NOT NULL,
	"eligible" boolean DEFAULT true NOT NULL,
	"position" integer NOT NULL,
	"audio_asset_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "vocab_references_version_key_key" UNIQUE("configuration_version_id","reference_key"),
	CONSTRAINT "vocab_references_version_position_key" UNIQUE("configuration_version_id","position"),
	CONSTRAINT "vocab_references_version_id_key" UNIQUE("configuration_version_id","id"),
	CONSTRAINT "vocab_references_id_uuidv7_chk" CHECK ("app"."vocab_references"."id"::text ~ '^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'),
	CONSTRAINT "vocab_references_key_uuidv7_chk" CHECK ("app"."vocab_references"."reference_key"::text ~ '^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'),
	CONSTRAINT "vocab_references_text_chk" CHECK (length(btrim("app"."vocab_references"."reference_text")) > 0),
	CONSTRAINT "vocab_references_kind_chk" CHECK ("app"."vocab_references"."text_kind" IN ('word', 'phrase', 'sentence')),
	CONSTRAINT "vocab_references_position_chk" CHECK ("app"."vocab_references"."position" > 0)
);
--> statement-breakpoint
CREATE TABLE "app"."activity_answers" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"session_question_id" uuid NOT NULL,
	"submission_key" text NOT NULL,
	"submission_no" integer NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"submitted_at" timestamp with time zone DEFAULT now() NOT NULL,
	"accepted_at" timestamp with time zone,
	"duration_ms" bigint,
	"failure_code" text,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "activity_answers_slot_submission_key" UNIQUE("session_question_id","submission_key"),
	CONSTRAINT "activity_answers_slot_submission_no" UNIQUE("session_question_id","submission_no"),
	CONSTRAINT "activity_answers_id_uuidv7_chk" CHECK ("app"."activity_answers"."id"::text ~ '^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'),
	CONSTRAINT "activity_answers_submission_no_chk" CHECK ("app"."activity_answers"."submission_no" > 0),
	CONSTRAINT "activity_answers_status_chk" CHECK ("app"."activity_answers"."status" IN ('pending', 'accepted', 'superseded', 'rejected', 'technical_failed')),
	CONSTRAINT "activity_answers_duration_chk" CHECK ("app"."activity_answers"."duration_ms" IS NULL OR "app"."activity_answers"."duration_ms" >= 0),
	CONSTRAINT "activity_answers_acceptance_chk" CHECK ((("app"."activity_answers"."status" IN ('accepted', 'superseded')) = ("app"."activity_answers"."accepted_at" IS NOT NULL))
        AND ("app"."activity_answers"."accepted_at" IS NULL OR "app"."activity_answers"."accepted_at" >= "app"."activity_answers"."submitted_at")),
	CONSTRAINT "activity_answers_failure_chk" CHECK ("app"."activity_answers"."failure_code" IS NULL
        OR ("app"."activity_answers"."status" IN ('rejected', 'technical_failed') AND length(btrim("app"."activity_answers"."failure_code")) > 0)),
	CONSTRAINT "activity_answers_submission_key_chk" CHECK (length(btrim("app"."activity_answers"."submission_key")) > 0)
);
--> statement-breakpoint
CREATE TABLE "app"."activity_session_questions" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"session_id" uuid NOT NULL,
	"configuration_version_id" uuid NOT NULL,
	"question_id" uuid NOT NULL,
	"position" smallint NOT NULL,
	"played_count" integer DEFAULT 0 NOT NULL,
	"first_played_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "activity_session_questions_session_position_key" UNIQUE("session_id","position"),
	CONSTRAINT "activity_session_questions_session_question_key" UNIQUE("session_id","question_id"),
	CONSTRAINT "activity_session_questions_id_session_key" UNIQUE("id","session_id"),
	CONSTRAINT "activity_session_questions_position_chk" CHECK ("app"."activity_session_questions"."position" BETWEEN 1 AND 5),
	CONSTRAINT "activity_session_questions_played_chk" CHECK ("app"."activity_session_questions"."played_count" >= 0),
	CONSTRAINT "activity_session_questions_first_played_chk" CHECK ("app"."activity_session_questions"."first_played_at" IS NULL OR "app"."activity_session_questions"."first_played_at" >= "app"."activity_session_questions"."created_at")
);
--> statement-breakpoint
CREATE TABLE "app"."activity_sessions" (
	"session_id" uuid PRIMARY KEY NOT NULL,
	"configuration_version_id" uuid NOT NULL,
	"selection_completed_at" timestamp with time zone NOT NULL,
	CONSTRAINT "activity_sessions_session_config_key" UNIQUE("session_id","configuration_version_id")
);
--> statement-breakpoint
CREATE TABLE "app"."conversation_sessions" (
	"session_id" uuid PRIMARY KEY NOT NULL,
	"objective_outcomes" jsonb,
	"objective_schema_version" integer DEFAULT 1 NOT NULL,
	"student_turn_count" integer DEFAULT 0 NOT NULL,
	"interruption_count" integer DEFAULT 0 NOT NULL,
	"resume_count" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "conversation_sessions_counts_chk" CHECK ("app"."conversation_sessions"."student_turn_count" >= 0 AND "app"."conversation_sessions"."interruption_count" >= 0
        AND "app"."conversation_sessions"."resume_count" >= 0),
	CONSTRAINT "conversation_sessions_schema_chk" CHECK ("app"."conversation_sessions"."objective_schema_version" > 0),
	CONSTRAINT "conversation_sessions_outcomes_chk" CHECK ("app"."conversation_sessions"."objective_outcomes" IS NULL OR jsonb_typeof("app"."conversation_sessions"."objective_outcomes") = 'object')
);
--> statement-breakpoint
CREATE TABLE "app"."practice_sessions" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"student_id" uuid NOT NULL,
	"slug" text NOT NULL,
	"unit_version_id" uuid NOT NULL,
	"scenario_version_id" uuid NOT NULL,
	"activity_configuration_version_id" uuid NOT NULL,
	"activity_type" text NOT NULL,
	"ai_configuration_version_id" uuid NOT NULL,
	"creation_key" text NOT NULL,
	"interaction_status" text DEFAULT 'created' NOT NULL,
	"end_reason" text,
	"started_at" timestamp with time zone,
	"ended_at" timestamp with time zone,
	"last_activity_at" timestamp with time zone,
	"state_revision" bigint DEFAULT 0 NOT NULL,
	"synthetic" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "practice_sessions_slug_key" UNIQUE("slug"),
	CONSTRAINT "practice_sessions_student_creation_key" UNIQUE("student_id","creation_key"),
	CONSTRAINT "practice_sessions_id_type_key" UNIQUE("id","activity_type"),
	CONSTRAINT "practice_sessions_id_config_version_key" UNIQUE("id","activity_configuration_version_id"),
	CONSTRAINT "practice_sessions_id_ai_version_key" UNIQUE("id","ai_configuration_version_id"),
	CONSTRAINT "practice_sessions_id_uuidv7_chk" CHECK ("app"."practice_sessions"."id"::text ~ '^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'),
	CONSTRAINT "practice_sessions_slug_chk" CHECK ("app"."practice_sessions"."slug" ~ '^[a-z][a-z0-9_]{15,79}$'),
	CONSTRAINT "practice_sessions_type_chk" CHECK ("app"."practice_sessions"."activity_type" IN ('conversation', 'activity', 'vocab_focus')),
	CONSTRAINT "practice_sessions_status_chk" CHECK ("app"."practice_sessions"."interaction_status" IN ('created', 'active', 'interrupted', 'finished', 'failed', 'cancelled')),
	CONSTRAINT "practice_sessions_end_reason_chk" CHECK ("app"."practice_sessions"."end_reason" IS NULL OR "app"."practice_sessions"."end_reason" IN ('manual_finish', 'objectives_met', 'inactivity', 'duration_limit', 'all_answers', 'vocab_policy', 'cancelled', 'technical_failure')),
	CONSTRAINT "practice_sessions_revision_chk" CHECK ("app"."practice_sessions"."state_revision" >= 0),
	CONSTRAINT "practice_sessions_timestamps_chk" CHECK (("app"."practice_sessions"."started_at" IS NULL OR "app"."practice_sessions"."started_at" >= "app"."practice_sessions"."created_at")
        AND ("app"."practice_sessions"."ended_at" IS NULL OR ("app"."practice_sessions"."ended_at" >= "app"."practice_sessions"."created_at"
          AND ("app"."practice_sessions"."started_at" IS NULL OR "app"."practice_sessions"."ended_at" >= "app"."practice_sessions"."started_at")))
        AND ("app"."practice_sessions"."last_activity_at" IS NULL OR ("app"."practice_sessions"."last_activity_at" >= "app"."practice_sessions"."created_at"
          AND ("app"."practice_sessions"."ended_at" IS NULL OR "app"."practice_sessions"."last_activity_at" <= "app"."practice_sessions"."ended_at")))),
	CONSTRAINT "practice_sessions_terminal_chk" CHECK (("app"."practice_sessions"."interaction_status" IN ('finished', 'failed', 'cancelled'))
        = ("app"."practice_sessions"."ended_at" IS NOT NULL AND "app"."practice_sessions"."end_reason" IS NOT NULL)),
	CONSTRAINT "practice_sessions_started_chk" CHECK ("app"."practice_sessions"."interaction_status" NOT IN ('active', 'interrupted', 'finished')
        OR "app"."practice_sessions"."started_at" IS NOT NULL),
	CONSTRAINT "practice_sessions_creation_key_chk" CHECK (length(btrim("app"."practice_sessions"."creation_key")) > 0)
);
--> statement-breakpoint
CREATE TABLE "app"."vocab_item_attempts" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"item_id" uuid NOT NULL,
	"submission_key" text NOT NULL,
	"submission_no" integer NOT NULL,
	"academic_attempt_no" integer,
	"status" text DEFAULT 'pending' NOT NULL,
	"item_score" numeric,
	"meets_threshold" boolean,
	"feedback" text,
	"submitted_at" timestamp with time zone DEFAULT now() NOT NULL,
	"assessed_at" timestamp with time zone,
	"duration_ms" bigint,
	"failure_code" text,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "vocab_item_attempts_item_submission_key" UNIQUE("item_id","submission_key"),
	CONSTRAINT "vocab_item_attempts_item_submission_no" UNIQUE("item_id","submission_no"),
	CONSTRAINT "vocab_item_attempts_item_id_key" UNIQUE("item_id","id"),
	CONSTRAINT "vocab_item_attempts_id_uuidv7_chk" CHECK ("app"."vocab_item_attempts"."id"::text ~ '^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'),
	CONSTRAINT "vocab_item_attempts_submission_no_chk" CHECK ("app"."vocab_item_attempts"."submission_no" > 0),
	CONSTRAINT "vocab_item_attempts_academic_no_chk" CHECK ("app"."vocab_item_attempts"."academic_attempt_no" IS NULL OR "app"."vocab_item_attempts"."academic_attempt_no" > 0),
	CONSTRAINT "vocab_item_attempts_status_chk" CHECK ("app"."vocab_item_attempts"."status" IN ('pending', 'processing', 'assessed', 'insufficient', 'technical_failed', 'rejected')),
	CONSTRAINT "vocab_item_attempts_assessed_chk" CHECK (("app"."vocab_item_attempts"."status" = 'assessed') = ("app"."vocab_item_attempts"."item_score" IS NOT NULL)
        AND ("app"."vocab_item_attempts"."status" = 'assessed') = ("app"."vocab_item_attempts"."meets_threshold" IS NOT NULL)
        AND ("app"."vocab_item_attempts"."status" = 'assessed') = ("app"."vocab_item_attempts"."academic_attempt_no" IS NOT NULL)
        AND (("app"."vocab_item_attempts"."status" IN ('assessed', 'insufficient')) = ("app"."vocab_item_attempts"."assessed_at" IS NOT NULL))),
	CONSTRAINT "vocab_item_attempts_failure_chk" CHECK ("app"."vocab_item_attempts"."status" NOT IN ('technical_failed', 'rejected') OR "app"."vocab_item_attempts"."academic_attempt_no" IS NULL),
	CONSTRAINT "vocab_item_attempts_score_chk" CHECK ("app"."vocab_item_attempts"."item_score" IS NULL OR ("app"."vocab_item_attempts"."item_score" >= 0
        AND "app"."vocab_item_attempts"."item_score"::text NOT IN ('NaN', 'Infinity', '-Infinity'))),
	CONSTRAINT "vocab_item_attempts_duration_chk" CHECK ("app"."vocab_item_attempts"."duration_ms" IS NULL OR "app"."vocab_item_attempts"."duration_ms" >= 0),
	CONSTRAINT "vocab_item_attempts_failure_code_chk" CHECK ("app"."vocab_item_attempts"."failure_code" IS NULL
        OR ("app"."vocab_item_attempts"."status" IN ('rejected', 'technical_failed', 'insufficient')
          AND length(btrim("app"."vocab_item_attempts"."failure_code")) > 0)),
	CONSTRAINT "vocab_item_attempts_submitted_chk" CHECK ("app"."vocab_item_attempts"."assessed_at" IS NULL OR "app"."vocab_item_attempts"."assessed_at" >= "app"."vocab_item_attempts"."submitted_at"),
	CONSTRAINT "vocab_item_attempts_submission_key_chk" CHECK (length(btrim("app"."vocab_item_attempts"."submission_key")) > 0)
);
--> statement-breakpoint
CREATE TABLE "app"."vocab_session_items" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"session_id" uuid NOT NULL,
	"configuration_version_id" uuid NOT NULL,
	"reference_id" uuid NOT NULL,
	"position" integer NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"selected_attempt_id" uuid,
	"resolved_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "vocab_session_items_session_position_key" UNIQUE("session_id","position"),
	CONSTRAINT "vocab_session_items_id_session_key" UNIQUE("id","session_id"),
	CONSTRAINT "vocab_session_items_id_uuidv7_chk" CHECK ("app"."vocab_session_items"."id"::text ~ '^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'),
	CONSTRAINT "vocab_session_items_position_chk" CHECK ("app"."vocab_session_items"."position" > 0),
	CONSTRAINT "vocab_session_items_status_chk" CHECK ("app"."vocab_session_items"."status" IN ('pending', 'in_progress', 'passed', 'exhausted', 'failed', 'skipped')),
	CONSTRAINT "vocab_session_items_terminal_chk" CHECK (("app"."vocab_session_items"."status" IN ('passed', 'exhausted', 'failed', 'skipped'))
        = ("app"."vocab_session_items"."resolved_at" IS NOT NULL)),
	CONSTRAINT "vocab_session_items_selected_chk" CHECK ("app"."vocab_session_items"."selected_attempt_id" IS NULL
        OR "app"."vocab_session_items"."status" IN ('passed', 'exhausted'))
);
--> statement-breakpoint
CREATE TABLE "app"."vocab_sessions" (
	"session_id" uuid PRIMARY KEY NOT NULL,
	"configuration_version_id" uuid NOT NULL,
	"target_item_count" integer NOT NULL,
	CONSTRAINT "vocab_sessions_session_config_key" UNIQUE("session_id","configuration_version_id"),
	CONSTRAINT "vocab_sessions_target_count_chk" CHECK ("app"."vocab_sessions"."target_item_count" > 0)
);
--> statement-breakpoint
CREATE TABLE "app"."assessment_dimension_results" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"result_id" uuid NOT NULL,
	"rubric_version_id" uuid NOT NULL,
	"criterion_id" uuid NOT NULL,
	"evidence_status" text NOT NULL,
	"rating" numeric,
	"weighted_score" numeric,
	"feedback" text,
	"evidence_details" jsonb,
	"schema_version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "assessment_dimension_results_result_criterion_key" UNIQUE("result_id","criterion_id"),
	CONSTRAINT "assessment_dimension_results_id_uuidv7_chk" CHECK ("app"."assessment_dimension_results"."id"::text ~ '^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'),
	CONSTRAINT "assessment_dimension_results_evidence_chk" CHECK ("app"."assessment_dimension_results"."evidence_status" IN ('rated', 'ne', 'not_applicable')),
	CONSTRAINT "assessment_dimension_results_rating_chk" CHECK (("app"."assessment_dimension_results"."evidence_status" = 'rated') = ("app"."assessment_dimension_results"."rating" IS NOT NULL)
        AND ("app"."assessment_dimension_results"."evidence_status" = 'rated' OR "app"."assessment_dimension_results"."weighted_score" IS NULL)
        AND ("app"."assessment_dimension_results"."rating" IS NULL OR ("app"."assessment_dimension_results"."rating" >= 0
          AND "app"."assessment_dimension_results"."rating"::text NOT IN ('NaN', 'Infinity', '-Infinity')))
        AND ("app"."assessment_dimension_results"."weighted_score" IS NULL OR ("app"."assessment_dimension_results"."weighted_score" >= 0
          AND "app"."assessment_dimension_results"."weighted_score"::text NOT IN ('NaN', 'Infinity', '-Infinity')))),
	CONSTRAINT "assessment_dimension_results_details_chk" CHECK ("app"."assessment_dimension_results"."evidence_details" IS NULL OR jsonb_typeof("app"."assessment_dimension_results"."evidence_details") = 'object'),
	CONSTRAINT "assessment_dimension_results_schema_chk" CHECK ("app"."assessment_dimension_results"."schema_version" > 0)
);
--> statement-breakpoint
CREATE TABLE "app"."assessment_results" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"session_id" uuid NOT NULL,
	"rubric_version_id" uuid NOT NULL,
	"ai_configuration_version_id" uuid NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"final_score" numeric,
	"weighted_mean" numeric,
	"cefr_level" text,
	"feedback_status" text DEFAULT 'pending' NOT NULL,
	"feedback" text,
	"feedback_language" text,
	"score_details" jsonb,
	"score_schema_version" integer DEFAULT 1 NOT NULL,
	"assessed_at" timestamp with time zone,
	"feedback_at" timestamp with time zone,
	"failure_code" text,
	"processing_revision" bigint DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "assessment_results_session_key" UNIQUE("session_id"),
	CONSTRAINT "assessment_results_id_rubric_key" UNIQUE("id","rubric_version_id"),
	CONSTRAINT "assessment_results_id_uuidv7_chk" CHECK ("app"."assessment_results"."id"::text ~ '^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'),
	CONSTRAINT "assessment_results_status_chk" CHECK ("app"."assessment_results"."status" IN ('pending', 'processing', 'completed', 'withheld', 'failed', 'not_applicable')),
	CONSTRAINT "assessment_results_feedback_status_chk" CHECK ("app"."assessment_results"."feedback_status" IN ('pending', 'processing', 'completed', 'failed', 'not_applicable')),
	CONSTRAINT "assessment_results_score_presence_chk" CHECK (("app"."assessment_results"."status" = 'completed') = ("app"."assessment_results"."final_score" IS NOT NULL)
        AND ("app"."assessment_results"."status" = 'completed' OR ("app"."assessment_results"."final_score" IS NULL
          AND "app"."assessment_results"."weighted_mean" IS NULL AND "app"."assessment_results"."cefr_level" IS NULL))),
	CONSTRAINT "assessment_results_score_chk" CHECK (("app"."assessment_results"."final_score" IS NULL OR ("app"."assessment_results"."final_score" >= 0
          AND "app"."assessment_results"."final_score"::text NOT IN ('NaN', 'Infinity', '-Infinity')))
        AND ("app"."assessment_results"."weighted_mean" IS NULL OR ("app"."assessment_results"."weighted_mean" >= 0
          AND "app"."assessment_results"."weighted_mean"::text NOT IN ('NaN', 'Infinity', '-Infinity')))),
	CONSTRAINT "assessment_results_cefr_chk" CHECK (("app"."assessment_results"."cefr_level" IS NULL OR "app"."assessment_results"."cefr_level" IN ('A1', 'A2', 'B1', 'B2', 'C1', 'C2'))
        AND (("app"."assessment_results"."cefr_level" IS NULL) = ("app"."assessment_results"."weighted_mean" IS NULL))),
	CONSTRAINT "assessment_results_terminal_chk" CHECK (("app"."assessment_results"."status" IN ('completed', 'withheld', 'failed', 'not_applicable'))
        = ("app"."assessment_results"."assessed_at" IS NOT NULL)),
	CONSTRAINT "assessment_results_feedback_chk" CHECK (("app"."assessment_results"."feedback_status" = 'completed') = ("app"."assessment_results"."feedback" IS NOT NULL
          AND "app"."assessment_results"."feedback_at" IS NOT NULL)
        AND ("app"."assessment_results"."feedback_status" NOT IN ('failed', 'not_applicable')
          OR "app"."assessment_results"."feedback_at" IS NOT NULL)
        AND ("app"."assessment_results"."feedback_status" NOT IN ('pending', 'processing')
          OR "app"."assessment_results"."feedback_at" IS NULL)
        AND ("app"."assessment_results"."feedback" IS NULL OR "app"."assessment_results"."feedback_status" = 'completed')),
	CONSTRAINT "assessment_results_schema_chk" CHECK ("app"."assessment_results"."score_schema_version" > 0 AND "app"."assessment_results"."processing_revision" >= 0),
	CONSTRAINT "assessment_results_details_chk" CHECK ("app"."assessment_results"."score_details" IS NULL OR jsonb_typeof("app"."assessment_results"."score_details") = 'object'),
	CONSTRAINT "assessment_results_failure_chk" CHECK ("app"."assessment_results"."failure_code" IS NULL OR ("app"."assessment_results"."status" = 'failed'
        AND length(btrim("app"."assessment_results"."failure_code")) > 0))
);
--> statement-breakpoint
CREATE TABLE "app"."speech_assessments" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"conversation_session_id" uuid,
	"activity_answer_id" uuid,
	"vocab_attempt_id" uuid,
	"ai_configuration_version_id" uuid NOT NULL,
	"segment_no" integer NOT NULL,
	"request_key" text NOT NULL,
	"status" text NOT NULL,
	"provider" text DEFAULT 'azure' NOT NULL,
	"actual_model" text,
	"locale" text NOT NULL,
	"assessment_mode" text NOT NULL,
	"accuracy_score" numeric,
	"fluency_score" numeric,
	"completeness_score" numeric,
	"prosody_score" numeric,
	"pronunciation_score" numeric,
	"audio_duration_ms" bigint,
	"segment_start_ms" bigint,
	"segment_end_ms" bigint,
	"metrics_details" jsonb,
	"schema_version" integer DEFAULT 1 NOT NULL,
	"assessed_at" timestamp with time zone DEFAULT now() NOT NULL,
	"failure_code" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "speech_assessments_request_key" UNIQUE("request_key"),
	CONSTRAINT "speech_assessments_id_uuidv7_chk" CHECK ("app"."speech_assessments"."id"::text ~ '^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'),
	CONSTRAINT "speech_assessments_source_chk" CHECK (num_nonnulls("app"."speech_assessments"."conversation_session_id", "app"."speech_assessments"."activity_answer_id", "app"."speech_assessments"."vocab_attempt_id") = 1),
	CONSTRAINT "speech_assessments_segment_chk" CHECK ("app"."speech_assessments"."segment_no" > 0),
	CONSTRAINT "speech_assessments_status_chk" CHECK ("app"."speech_assessments"."status" IN ('valid', 'insufficient', 'technical_failed')),
	CONSTRAINT "speech_assessments_provider_chk" CHECK ("app"."speech_assessments"."provider" = 'azure'),
	CONSTRAINT "speech_assessments_locale_chk" CHECK (length(btrim("app"."speech_assessments"."locale")) > 0),
	CONSTRAINT "speech_assessments_mode_chk" CHECK (length(btrim("app"."speech_assessments"."assessment_mode")) > 0),
	CONSTRAINT "speech_assessments_accuracy_chk" CHECK ("app"."speech_assessments"."accuracy_score" IS NULL OR ("app"."speech_assessments"."accuracy_score" >= 0 AND "app"."speech_assessments"."accuracy_score" <= 100
    AND "app"."speech_assessments"."accuracy_score"::text NOT IN ('NaN', 'Infinity', '-Infinity'))),
	CONSTRAINT "speech_assessments_fluency_chk" CHECK ("app"."speech_assessments"."fluency_score" IS NULL OR ("app"."speech_assessments"."fluency_score" >= 0 AND "app"."speech_assessments"."fluency_score" <= 100
    AND "app"."speech_assessments"."fluency_score"::text NOT IN ('NaN', 'Infinity', '-Infinity'))),
	CONSTRAINT "speech_assessments_completeness_chk" CHECK ("app"."speech_assessments"."completeness_score" IS NULL OR ("app"."speech_assessments"."completeness_score" >= 0 AND "app"."speech_assessments"."completeness_score" <= 100
    AND "app"."speech_assessments"."completeness_score"::text NOT IN ('NaN', 'Infinity', '-Infinity'))),
	CONSTRAINT "speech_assessments_prosody_chk" CHECK ("app"."speech_assessments"."prosody_score" IS NULL OR ("app"."speech_assessments"."prosody_score" >= 0 AND "app"."speech_assessments"."prosody_score" <= 100
    AND "app"."speech_assessments"."prosody_score"::text NOT IN ('NaN', 'Infinity', '-Infinity'))),
	CONSTRAINT "speech_assessments_pronunciation_chk" CHECK ("app"."speech_assessments"."pronunciation_score" IS NULL OR ("app"."speech_assessments"."pronunciation_score" >= 0 AND "app"."speech_assessments"."pronunciation_score" <= 100
    AND "app"."speech_assessments"."pronunciation_score"::text NOT IN ('NaN', 'Infinity', '-Infinity'))),
	CONSTRAINT "speech_assessments_technical_chk" CHECK ("app"."speech_assessments"."status" <> 'technical_failed' OR ("app"."speech_assessments"."accuracy_score" IS NULL
        AND "app"."speech_assessments"."fluency_score" IS NULL AND "app"."speech_assessments"."completeness_score" IS NULL
        AND "app"."speech_assessments"."prosody_score" IS NULL AND "app"."speech_assessments"."pronunciation_score" IS NULL
        AND "app"."speech_assessments"."metrics_details" IS NULL)),
	CONSTRAINT "speech_assessments_duration_chk" CHECK (("app"."speech_assessments"."audio_duration_ms" IS NULL OR "app"."speech_assessments"."audio_duration_ms" >= 0)
        AND ("app"."speech_assessments"."segment_start_ms" IS NULL OR "app"."speech_assessments"."segment_start_ms" >= 0)
        AND ("app"."speech_assessments"."segment_end_ms" IS NULL OR "app"."speech_assessments"."segment_end_ms" >= 0)
        AND (("app"."speech_assessments"."segment_start_ms" IS NULL) = ("app"."speech_assessments"."segment_end_ms" IS NULL))
        AND ("app"."speech_assessments"."segment_start_ms" IS NULL OR "app"."speech_assessments"."segment_end_ms" >= "app"."speech_assessments"."segment_start_ms")),
	CONSTRAINT "speech_assessments_details_chk" CHECK ("app"."speech_assessments"."metrics_details" IS NULL OR jsonb_typeof("app"."speech_assessments"."metrics_details") = 'object'),
	CONSTRAINT "speech_assessments_schema_chk" CHECK ("app"."speech_assessments"."schema_version" > 0),
	CONSTRAINT "speech_assessments_failure_chk" CHECK ("app"."speech_assessments"."failure_code" IS NULL OR ("app"."speech_assessments"."status" <> 'valid'
        AND length(btrim("app"."speech_assessments"."failure_code")) > 0))
);
--> statement-breakpoint
CREATE TABLE "app"."activity_statistics" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"activity_type" text NOT NULL,
	"definition_version" text NOT NULL,
	"source_session_count" bigint DEFAULT 0 NOT NULL,
	"scored_session_count" bigint DEFAULT 0 NOT NULL,
	"status_counts" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"activity_breakdown" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"score_series" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"metric_details" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"schema_version" integer DEFAULT 1 NOT NULL,
	"calculated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "activity_statistics_type_key" UNIQUE("activity_type"),
	CONSTRAINT "activity_statistics_id_uuidv7_chk" CHECK ("app"."activity_statistics"."id"::text ~ '^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'),
	CONSTRAINT "activity_statistics_type_chk" CHECK ("app"."activity_statistics"."activity_type" IN ('conversation', 'activity', 'vocab_focus')),
	CONSTRAINT "stats_definition_version_chk" CHECK (length(btrim("app"."activity_statistics"."definition_version")) > 0),
	CONSTRAINT "stats_counts_chk" CHECK ("app"."activity_statistics"."source_session_count" >= 0 AND "app"."activity_statistics"."scored_session_count" >= 0
      AND "app"."activity_statistics"."scored_session_count" <= "app"."activity_statistics"."source_session_count"),
	CONSTRAINT "stats_status_counts_chk" CHECK (jsonb_typeof("app"."activity_statistics"."status_counts") = 'object'),
	CONSTRAINT "stats_activity_breakdown_chk" CHECK (jsonb_typeof("app"."activity_statistics"."activity_breakdown") = 'object'),
	CONSTRAINT "stats_score_series_chk" CHECK (jsonb_typeof("app"."activity_statistics"."score_series") = 'array'),
	CONSTRAINT "stats_metric_details_chk" CHECK (jsonb_typeof("app"."activity_statistics"."metric_details") = 'object'),
	CONSTRAINT "stats_schema_chk" CHECK ("app"."activity_statistics"."schema_version" > 0)
);
--> statement-breakpoint
CREATE TABLE "app"."scenario_statistics" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"scenario_id" uuid NOT NULL,
	"definition_version" text NOT NULL,
	"source_session_count" bigint DEFAULT 0 NOT NULL,
	"scored_session_count" bigint DEFAULT 0 NOT NULL,
	"status_counts" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"activity_breakdown" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"score_series" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"metric_details" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"schema_version" integer DEFAULT 1 NOT NULL,
	"calculated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "scenario_statistics_scenario_key" UNIQUE("scenario_id"),
	CONSTRAINT "scenario_statistics_id_uuidv7_chk" CHECK ("app"."scenario_statistics"."id"::text ~ '^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'),
	CONSTRAINT "stats_definition_version_chk" CHECK (length(btrim("app"."scenario_statistics"."definition_version")) > 0),
	CONSTRAINT "stats_counts_chk" CHECK ("app"."scenario_statistics"."source_session_count" >= 0 AND "app"."scenario_statistics"."scored_session_count" >= 0
      AND "app"."scenario_statistics"."scored_session_count" <= "app"."scenario_statistics"."source_session_count"),
	CONSTRAINT "stats_status_counts_chk" CHECK (jsonb_typeof("app"."scenario_statistics"."status_counts") = 'object'),
	CONSTRAINT "stats_activity_breakdown_chk" CHECK (jsonb_typeof("app"."scenario_statistics"."activity_breakdown") = 'object'),
	CONSTRAINT "stats_score_series_chk" CHECK (jsonb_typeof("app"."scenario_statistics"."score_series") = 'array'),
	CONSTRAINT "stats_metric_details_chk" CHECK (jsonb_typeof("app"."scenario_statistics"."metric_details") = 'object'),
	CONSTRAINT "stats_schema_chk" CHECK ("app"."scenario_statistics"."schema_version" > 0)
);
--> statement-breakpoint
CREATE TABLE "app"."student_activity_statistics" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"student_id" uuid NOT NULL,
	"activity_type" text NOT NULL,
	"definition_version" text NOT NULL,
	"source_session_count" bigint DEFAULT 0 NOT NULL,
	"scored_session_count" bigint DEFAULT 0 NOT NULL,
	"status_counts" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"activity_breakdown" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"score_series" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"metric_details" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"schema_version" integer DEFAULT 1 NOT NULL,
	"calculated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "student_activity_statistics_student_type_key" UNIQUE("student_id","activity_type"),
	CONSTRAINT "student_activity_statistics_id_uuidv7_chk" CHECK ("app"."student_activity_statistics"."id"::text ~ '^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'),
	CONSTRAINT "student_activity_statistics_type_chk" CHECK ("app"."student_activity_statistics"."activity_type" IN ('conversation', 'activity', 'vocab_focus')),
	CONSTRAINT "stats_definition_version_chk" CHECK (length(btrim("app"."student_activity_statistics"."definition_version")) > 0),
	CONSTRAINT "stats_counts_chk" CHECK ("app"."student_activity_statistics"."source_session_count" >= 0 AND "app"."student_activity_statistics"."scored_session_count" >= 0
      AND "app"."student_activity_statistics"."scored_session_count" <= "app"."student_activity_statistics"."source_session_count"),
	CONSTRAINT "stats_status_counts_chk" CHECK (jsonb_typeof("app"."student_activity_statistics"."status_counts") = 'object'),
	CONSTRAINT "stats_activity_breakdown_chk" CHECK (jsonb_typeof("app"."student_activity_statistics"."activity_breakdown") = 'object'),
	CONSTRAINT "stats_score_series_chk" CHECK (jsonb_typeof("app"."student_activity_statistics"."score_series") = 'array'),
	CONSTRAINT "stats_metric_details_chk" CHECK (jsonb_typeof("app"."student_activity_statistics"."metric_details") = 'object'),
	CONSTRAINT "stats_schema_chk" CHECK ("app"."student_activity_statistics"."schema_version" > 0)
);
--> statement-breakpoint
CREATE TABLE "app"."student_statistics" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"student_id" uuid NOT NULL,
	"definition_version" text NOT NULL,
	"source_session_count" bigint DEFAULT 0 NOT NULL,
	"scored_session_count" bigint DEFAULT 0 NOT NULL,
	"status_counts" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"activity_breakdown" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"score_series" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"metric_details" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"schema_version" integer DEFAULT 1 NOT NULL,
	"calculated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "student_statistics_student_key" UNIQUE("student_id"),
	CONSTRAINT "student_statistics_id_uuidv7_chk" CHECK ("app"."student_statistics"."id"::text ~ '^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'),
	CONSTRAINT "stats_definition_version_chk" CHECK (length(btrim("app"."student_statistics"."definition_version")) > 0),
	CONSTRAINT "stats_counts_chk" CHECK ("app"."student_statistics"."source_session_count" >= 0 AND "app"."student_statistics"."scored_session_count" >= 0
      AND "app"."student_statistics"."scored_session_count" <= "app"."student_statistics"."source_session_count"),
	CONSTRAINT "stats_status_counts_chk" CHECK (jsonb_typeof("app"."student_statistics"."status_counts") = 'object'),
	CONSTRAINT "stats_activity_breakdown_chk" CHECK (jsonb_typeof("app"."student_statistics"."activity_breakdown") = 'object'),
	CONSTRAINT "stats_score_series_chk" CHECK (jsonb_typeof("app"."student_statistics"."score_series") = 'array'),
	CONSTRAINT "stats_metric_details_chk" CHECK (jsonb_typeof("app"."student_statistics"."metric_details") = 'object'),
	CONSTRAINT "stats_schema_chk" CHECK ("app"."student_statistics"."schema_version" > 0)
);
--> statement-breakpoint
CREATE TABLE "app"."student_unit_statistics" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"student_id" uuid NOT NULL,
	"unit_id" uuid NOT NULL,
	"definition_version" text NOT NULL,
	"source_session_count" bigint DEFAULT 0 NOT NULL,
	"scored_session_count" bigint DEFAULT 0 NOT NULL,
	"status_counts" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"activity_breakdown" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"score_series" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"metric_details" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"schema_version" integer DEFAULT 1 NOT NULL,
	"calculated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "student_unit_statistics_student_unit_key" UNIQUE("student_id","unit_id"),
	CONSTRAINT "student_unit_statistics_id_uuidv7_chk" CHECK ("app"."student_unit_statistics"."id"::text ~ '^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'),
	CONSTRAINT "stats_definition_version_chk" CHECK (length(btrim("app"."student_unit_statistics"."definition_version")) > 0),
	CONSTRAINT "stats_counts_chk" CHECK ("app"."student_unit_statistics"."source_session_count" >= 0 AND "app"."student_unit_statistics"."scored_session_count" >= 0
      AND "app"."student_unit_statistics"."scored_session_count" <= "app"."student_unit_statistics"."source_session_count"),
	CONSTRAINT "stats_status_counts_chk" CHECK (jsonb_typeof("app"."student_unit_statistics"."status_counts") = 'object'),
	CONSTRAINT "stats_activity_breakdown_chk" CHECK (jsonb_typeof("app"."student_unit_statistics"."activity_breakdown") = 'object'),
	CONSTRAINT "stats_score_series_chk" CHECK (jsonb_typeof("app"."student_unit_statistics"."score_series") = 'array'),
	CONSTRAINT "stats_metric_details_chk" CHECK (jsonb_typeof("app"."student_unit_statistics"."metric_details") = 'object'),
	CONSTRAINT "stats_schema_chk" CHECK ("app"."student_unit_statistics"."schema_version" > 0)
);
--> statement-breakpoint
CREATE TABLE "app"."unit_statistics" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"unit_id" uuid NOT NULL,
	"definition_version" text NOT NULL,
	"source_session_count" bigint DEFAULT 0 NOT NULL,
	"scored_session_count" bigint DEFAULT 0 NOT NULL,
	"status_counts" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"activity_breakdown" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"score_series" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"metric_details" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"schema_version" integer DEFAULT 1 NOT NULL,
	"calculated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "unit_statistics_unit_key" UNIQUE("unit_id"),
	CONSTRAINT "unit_statistics_id_uuidv7_chk" CHECK ("app"."unit_statistics"."id"::text ~ '^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'),
	CONSTRAINT "stats_definition_version_chk" CHECK (length(btrim("app"."unit_statistics"."definition_version")) > 0),
	CONSTRAINT "stats_counts_chk" CHECK ("app"."unit_statistics"."source_session_count" >= 0 AND "app"."unit_statistics"."scored_session_count" >= 0
      AND "app"."unit_statistics"."scored_session_count" <= "app"."unit_statistics"."source_session_count"),
	CONSTRAINT "stats_status_counts_chk" CHECK (jsonb_typeof("app"."unit_statistics"."status_counts") = 'object'),
	CONSTRAINT "stats_activity_breakdown_chk" CHECK (jsonb_typeof("app"."unit_statistics"."activity_breakdown") = 'object'),
	CONSTRAINT "stats_score_series_chk" CHECK (jsonb_typeof("app"."unit_statistics"."score_series") = 'array'),
	CONSTRAINT "stats_metric_details_chk" CHECK (jsonb_typeof("app"."unit_statistics"."metric_details") = 'object'),
	CONSTRAINT "stats_schema_chk" CHECK ("app"."unit_statistics"."schema_version" > 0)
);
--> statement-breakpoint
CREATE TABLE "app"."ai_usage_records" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"session_id" uuid,
	"asset_id" uuid,
	"ai_configuration_version_id" uuid NOT NULL,
	"operation_key" text NOT NULL,
	"capability" text NOT NULL,
	"provider" text NOT NULL,
	"actual_model" text,
	"provider_request_id" text,
	"status" text DEFAULT 'started' NOT NULL,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"ended_at" timestamp with time zone,
	"usage_metrics" jsonb,
	"estimated_cost" numeric,
	"currency" text,
	"pricing_reference" text,
	"schema_version" integer DEFAULT 1 NOT NULL,
	"failure_code" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ai_usage_records_operation_key" UNIQUE("operation_key"),
	CONSTRAINT "ai_usage_records_id_uuidv7_chk" CHECK ("app"."ai_usage_records"."id"::text ~ '^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'),
	CONSTRAINT "ai_usage_records_capability_chk" CHECK ("app"."ai_usage_records"."capability" IN ('live', 'evaluator', 'speech_assessment', 'tts', 'vocab_feedback')),
	CONSTRAINT "ai_usage_records_provider_chk" CHECK ("app"."ai_usage_records"."provider" IN ('google', 'azure')),
	CONSTRAINT "ai_usage_records_status_chk" CHECK ("app"."ai_usage_records"."status" IN ('started', 'succeeded', 'failed', 'uncertain')),
	CONSTRAINT "ai_usage_records_source_chk" CHECK (num_nonnulls("app"."ai_usage_records"."session_id", "app"."ai_usage_records"."asset_id") <= 1),
	CONSTRAINT "ai_usage_records_terminal_chk" CHECK (("app"."ai_usage_records"."status" = 'started') = ("app"."ai_usage_records"."ended_at" IS NULL)
        AND ("app"."ai_usage_records"."ended_at" IS NULL OR "app"."ai_usage_records"."ended_at" >= "app"."ai_usage_records"."started_at")),
	CONSTRAINT "ai_usage_records_cost_chk" CHECK ("app"."ai_usage_records"."estimated_cost" IS NULL OR ("app"."ai_usage_records"."estimated_cost" >= 0
        AND "app"."ai_usage_records"."estimated_cost"::text NOT IN ('NaN', 'Infinity', '-Infinity'))),
	CONSTRAINT "ai_usage_records_cost_basis_chk" CHECK (("app"."ai_usage_records"."estimated_cost" IS NULL) = ("app"."ai_usage_records"."currency" IS NULL)
        AND ("app"."ai_usage_records"."estimated_cost" IS NULL) = ("app"."ai_usage_records"."pricing_reference" IS NULL)
        AND ("app"."ai_usage_records"."currency" IS NULL OR "app"."ai_usage_records"."currency" ~ '^[A-Z]{3}$')),
	CONSTRAINT "ai_usage_records_metrics_chk" CHECK ("app"."ai_usage_records"."usage_metrics" IS NULL OR jsonb_typeof("app"."ai_usage_records"."usage_metrics") = 'object'),
	CONSTRAINT "ai_usage_records_schema_chk" CHECK ("app"."ai_usage_records"."schema_version" > 0),
	CONSTRAINT "ai_usage_records_operation_key_chk" CHECK (length(btrim("app"."ai_usage_records"."operation_key")) > 0),
	CONSTRAINT "ai_usage_records_failure_chk" CHECK ("app"."ai_usage_records"."failure_code" IS NULL OR ("app"."ai_usage_records"."status" IN ('failed', 'uncertain')
        AND length(btrim("app"."ai_usage_records"."failure_code")) > 0))
);
--> statement-breakpoint
CREATE TABLE "app"."temporary_evidence_refs" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"session_id" uuid NOT NULL,
	"activity_answer_id" uuid,
	"vocab_attempt_id" uuid,
	"kind" text NOT NULL,
	"locator" text NOT NULL,
	"state" text DEFAULT 'pending' NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"byte_size" bigint,
	"content_type" text,
	"cleanup_attempts" integer DEFAULT 0 NOT NULL,
	"last_cleanup_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "temporary_evidence_refs_locator_key" UNIQUE("locator"),
	CONSTRAINT "temporary_evidence_refs_id_uuidv7_chk" CHECK ("app"."temporary_evidence_refs"."id"::text ~ '^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'),
	CONSTRAINT "temporary_evidence_refs_kind_chk" CHECK ("app"."temporary_evidence_refs"."kind" IN ('student_audio', 'transient_transcript', 'conversation_timeline', 'runtime_state')),
	CONSTRAINT "temporary_evidence_refs_state_chk" CHECK ("app"."temporary_evidence_refs"."state" IN ('pending', 'available', 'deleting')),
	CONSTRAINT "temporary_evidence_refs_source_chk" CHECK (num_nonnulls("app"."temporary_evidence_refs"."activity_answer_id", "app"."temporary_evidence_refs"."vocab_attempt_id") <= 1),
	CONSTRAINT "temporary_evidence_refs_expiry_chk" CHECK ("app"."temporary_evidence_refs"."expires_at" > "app"."temporary_evidence_refs"."created_at"),
	CONSTRAINT "temporary_evidence_refs_size_chk" CHECK (("app"."temporary_evidence_refs"."byte_size" IS NULL OR "app"."temporary_evidence_refs"."byte_size" >= 0)
        AND "app"."temporary_evidence_refs"."cleanup_attempts" >= 0
        AND ("app"."temporary_evidence_refs"."last_cleanup_at" IS NULL OR "app"."temporary_evidence_refs"."last_cleanup_at" >= "app"."temporary_evidence_refs"."created_at")),
	CONSTRAINT "temporary_evidence_refs_locator_chk" CHECK (length(btrim("app"."temporary_evidence_refs"."locator")) > 0)
);
--> statement-breakpoint
ALTER TABLE "app"."accounts" ADD CONSTRAINT "accounts_user_id_fk" FOREIGN KEY ("userId") REFERENCES "app"."users"("id") ON DELETE cascade ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."sessions" ADD CONSTRAINT "sessions_user_id_fk" FOREIGN KEY ("userId") REFERENCES "app"."users"("id") ON DELETE cascade ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."lecturer_invitations" ADD CONSTRAINT "lecturer_invitations_issued_by_fk" FOREIGN KEY ("issued_by") REFERENCES "app"."user_profiles"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."lecturer_invitations" ADD CONSTRAINT "lecturer_invitations_accepted_by_fk" FOREIGN KEY ("accepted_by") REFERENCES "app"."user_profiles"("id") ON DELETE set null ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."user_profiles" ADD CONSTRAINT "user_profiles_auth_user_id_fk" FOREIGN KEY ("auth_user_id") REFERENCES "app"."users"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."ai_configuration_versions" ADD CONSTRAINT "ai_configuration_versions_rubric_fk" FOREIGN KEY ("rubric_version_id","activity_type") REFERENCES "app"."rubric_versions"("id","activity_type") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."rubric_criteria" ADD CONSTRAINT "rubric_criteria_rubric_version_fk" FOREIGN KEY ("rubric_version_id") REFERENCES "app"."rubric_versions"("id") ON DELETE cascade ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."learning_asset_links" ADD CONSTRAINT "learning_asset_links_asset_id_fk" FOREIGN KEY ("asset_id") REFERENCES "app"."learning_assets"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."learning_asset_links" ADD CONSTRAINT "learning_asset_links_unit_version_fk" FOREIGN KEY ("unit_version_id") REFERENCES "app"."learning_unit_versions"("id") ON DELETE cascade ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."learning_asset_links" ADD CONSTRAINT "learning_asset_links_scenario_version_fk" FOREIGN KEY ("scenario_version_id") REFERENCES "app"."scenario_versions"("id") ON DELETE cascade ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."learning_assets" ADD CONSTRAINT "learning_assets_ai_config_fk" FOREIGN KEY ("ai_configuration_version_id") REFERENCES "app"."ai_configuration_versions"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."learning_assets" ADD CONSTRAINT "learning_assets_reviewed_by_fk" FOREIGN KEY ("reviewed_by") REFERENCES "app"."user_profiles"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."learning_assets" ADD CONSTRAINT "learning_assets_created_by_fk" FOREIGN KEY ("created_by") REFERENCES "app"."user_profiles"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."learning_unit_versions" ADD CONSTRAINT "learning_unit_versions_unit_id_fk" FOREIGN KEY ("unit_id") REFERENCES "app"."learning_units"("id") ON DELETE cascade ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."scenario_versions" ADD CONSTRAINT "scenario_versions_scenario_id_fk" FOREIGN KEY ("scenario_id") REFERENCES "app"."scenarios"("id") ON DELETE cascade ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."scenarios" ADD CONSTRAINT "scenarios_unit_id_fk" FOREIGN KEY ("unit_id") REFERENCES "app"."learning_units"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."activity_configuration_versions" ADD CONSTRAINT "activity_configuration_versions_config_fk" FOREIGN KEY ("configuration_id","activity_type") REFERENCES "app"."activity_configurations"("id","activity_type") ON DELETE cascade ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."activity_configuration_versions" ADD CONSTRAINT "activity_configuration_versions_ai_config_fk" FOREIGN KEY ("ai_configuration_version_id","activity_type") REFERENCES "app"."ai_configuration_versions"("id","activity_type") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."activity_configurations" ADD CONSTRAINT "activity_configurations_scenario_fk" FOREIGN KEY ("scenario_id") REFERENCES "app"."scenarios"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."activity_questions" ADD CONSTRAINT "activity_questions_version_fk" FOREIGN KEY ("configuration_version_id") REFERENCES "app"."spoken_activity_configurations"("configuration_version_id") ON DELETE cascade ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."activity_questions" ADD CONSTRAINT "activity_questions_audio_fk" FOREIGN KEY ("audio_asset_id") REFERENCES "app"."learning_assets"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."conversation_configurations" ADD CONSTRAINT "conversation_configurations_version_fk" FOREIGN KEY ("configuration_version_id") REFERENCES "app"."activity_configuration_versions"("id") ON DELETE cascade ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."spoken_activity_configurations" ADD CONSTRAINT "spoken_activity_configurations_version_fk" FOREIGN KEY ("configuration_version_id") REFERENCES "app"."activity_configuration_versions"("id") ON DELETE cascade ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."vocab_configurations" ADD CONSTRAINT "vocab_configurations_version_fk" FOREIGN KEY ("configuration_version_id") REFERENCES "app"."activity_configuration_versions"("id") ON DELETE cascade ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."vocab_references" ADD CONSTRAINT "vocab_references_version_fk" FOREIGN KEY ("configuration_version_id") REFERENCES "app"."vocab_configurations"("configuration_version_id") ON DELETE cascade ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."vocab_references" ADD CONSTRAINT "vocab_references_audio_fk" FOREIGN KEY ("audio_asset_id") REFERENCES "app"."learning_assets"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."activity_answers" ADD CONSTRAINT "activity_answers_slot_fk" FOREIGN KEY ("session_question_id") REFERENCES "app"."activity_session_questions"("id") ON DELETE cascade ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."activity_session_questions" ADD CONSTRAINT "activity_session_questions_session_fk" FOREIGN KEY ("session_id") REFERENCES "app"."activity_sessions"("session_id") ON DELETE cascade ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."activity_session_questions" ADD CONSTRAINT "activity_session_questions_config_fk" FOREIGN KEY ("configuration_version_id") REFERENCES "app"."spoken_activity_configurations"("configuration_version_id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."activity_session_questions" ADD CONSTRAINT "activity_session_questions_question_fk" FOREIGN KEY ("question_id") REFERENCES "app"."activity_questions"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."activity_session_questions" ADD CONSTRAINT "activity_session_questions_session_config_fk" FOREIGN KEY ("session_id","configuration_version_id") REFERENCES "app"."activity_sessions"("session_id","configuration_version_id") ON DELETE cascade ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."activity_session_questions" ADD CONSTRAINT "activity_session_questions_config_question_fk" FOREIGN KEY ("configuration_version_id","question_id") REFERENCES "app"."activity_questions"("configuration_version_id","id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."activity_sessions" ADD CONSTRAINT "activity_sessions_session_fk" FOREIGN KEY ("session_id") REFERENCES "app"."practice_sessions"("id") ON DELETE cascade ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."activity_sessions" ADD CONSTRAINT "activity_sessions_config_fk" FOREIGN KEY ("configuration_version_id") REFERENCES "app"."spoken_activity_configurations"("configuration_version_id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."activity_sessions" ADD CONSTRAINT "activity_sessions_pinned_config_fk" FOREIGN KEY ("session_id","configuration_version_id") REFERENCES "app"."practice_sessions"("id","activity_configuration_version_id") ON DELETE cascade ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."conversation_sessions" ADD CONSTRAINT "conversation_sessions_session_fk" FOREIGN KEY ("session_id") REFERENCES "app"."practice_sessions"("id") ON DELETE cascade ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."practice_sessions" ADD CONSTRAINT "practice_sessions_student_fk" FOREIGN KEY ("student_id") REFERENCES "app"."user_profiles"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."practice_sessions" ADD CONSTRAINT "practice_sessions_unit_version_fk" FOREIGN KEY ("unit_version_id") REFERENCES "app"."learning_unit_versions"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."practice_sessions" ADD CONSTRAINT "practice_sessions_scenario_version_fk" FOREIGN KEY ("scenario_version_id") REFERENCES "app"."scenario_versions"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."practice_sessions" ADD CONSTRAINT "practice_sessions_config_type_fk" FOREIGN KEY ("activity_configuration_version_id","activity_type") REFERENCES "app"."activity_configuration_versions"("id","activity_type") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."practice_sessions" ADD CONSTRAINT "practice_sessions_ai_version_fk" FOREIGN KEY ("ai_configuration_version_id") REFERENCES "app"."ai_configuration_versions"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."vocab_item_attempts" ADD CONSTRAINT "vocab_item_attempts_item_fk" FOREIGN KEY ("item_id") REFERENCES "app"."vocab_session_items"("id") ON DELETE cascade ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."vocab_session_items" ADD CONSTRAINT "vocab_session_items_session_fk" FOREIGN KEY ("session_id") REFERENCES "app"."vocab_sessions"("session_id") ON DELETE cascade ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."vocab_session_items" ADD CONSTRAINT "vocab_session_items_config_fk" FOREIGN KEY ("configuration_version_id") REFERENCES "app"."vocab_configurations"("configuration_version_id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."vocab_session_items" ADD CONSTRAINT "vocab_session_items_reference_fk" FOREIGN KEY ("reference_id") REFERENCES "app"."vocab_references"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."vocab_session_items" ADD CONSTRAINT "vocab_session_items_session_config_fk" FOREIGN KEY ("session_id","configuration_version_id") REFERENCES "app"."vocab_sessions"("session_id","configuration_version_id") ON DELETE cascade ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."vocab_session_items" ADD CONSTRAINT "vocab_session_items_config_reference_fk" FOREIGN KEY ("configuration_version_id","reference_id") REFERENCES "app"."vocab_references"("configuration_version_id","id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."vocab_sessions" ADD CONSTRAINT "vocab_sessions_session_fk" FOREIGN KEY ("session_id") REFERENCES "app"."practice_sessions"("id") ON DELETE cascade ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."vocab_sessions" ADD CONSTRAINT "vocab_sessions_config_fk" FOREIGN KEY ("configuration_version_id") REFERENCES "app"."vocab_configurations"("configuration_version_id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."vocab_sessions" ADD CONSTRAINT "vocab_sessions_pinned_config_fk" FOREIGN KEY ("session_id","configuration_version_id") REFERENCES "app"."practice_sessions"("id","activity_configuration_version_id") ON DELETE cascade ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."assessment_dimension_results" ADD CONSTRAINT "assessment_dimension_results_result_fk" FOREIGN KEY ("result_id") REFERENCES "app"."assessment_results"("id") ON DELETE cascade ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."assessment_dimension_results" ADD CONSTRAINT "assessment_dimension_results_rubric_fk" FOREIGN KEY ("rubric_version_id") REFERENCES "app"."rubric_versions"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."assessment_dimension_results" ADD CONSTRAINT "assessment_dimension_results_criterion_fk" FOREIGN KEY ("criterion_id") REFERENCES "app"."rubric_criteria"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."assessment_dimension_results" ADD CONSTRAINT "assessment_dimension_results_result_rubric_fk" FOREIGN KEY ("result_id","rubric_version_id") REFERENCES "app"."assessment_results"("id","rubric_version_id") ON DELETE cascade ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."assessment_dimension_results" ADD CONSTRAINT "assessment_dimension_results_rubric_criterion_fk" FOREIGN KEY ("rubric_version_id","criterion_id") REFERENCES "app"."rubric_criteria"("rubric_version_id","id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."assessment_results" ADD CONSTRAINT "assessment_results_session_fk" FOREIGN KEY ("session_id") REFERENCES "app"."practice_sessions"("id") ON DELETE cascade ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."assessment_results" ADD CONSTRAINT "assessment_results_rubric_fk" FOREIGN KEY ("rubric_version_id") REFERENCES "app"."rubric_versions"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."assessment_results" ADD CONSTRAINT "assessment_results_ai_version_fk" FOREIGN KEY ("ai_configuration_version_id") REFERENCES "app"."ai_configuration_versions"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."assessment_results" ADD CONSTRAINT "assessment_results_session_ai_version_fk" FOREIGN KEY ("session_id","ai_configuration_version_id") REFERENCES "app"."practice_sessions"("id","ai_configuration_version_id") ON DELETE cascade ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."speech_assessments" ADD CONSTRAINT "speech_assessments_conversation_fk" FOREIGN KEY ("conversation_session_id") REFERENCES "app"."conversation_sessions"("session_id") ON DELETE cascade ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."speech_assessments" ADD CONSTRAINT "speech_assessments_answer_fk" FOREIGN KEY ("activity_answer_id") REFERENCES "app"."activity_answers"("id") ON DELETE cascade ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."speech_assessments" ADD CONSTRAINT "speech_assessments_vocab_attempt_fk" FOREIGN KEY ("vocab_attempt_id") REFERENCES "app"."vocab_item_attempts"("id") ON DELETE cascade ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."speech_assessments" ADD CONSTRAINT "speech_assessments_ai_version_fk" FOREIGN KEY ("ai_configuration_version_id") REFERENCES "app"."ai_configuration_versions"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."scenario_statistics" ADD CONSTRAINT "scenario_statistics_scenario_fk" FOREIGN KEY ("scenario_id") REFERENCES "app"."scenarios"("id") ON DELETE cascade ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."student_activity_statistics" ADD CONSTRAINT "student_activity_statistics_student_fk" FOREIGN KEY ("student_id") REFERENCES "app"."user_profiles"("id") ON DELETE cascade ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."student_statistics" ADD CONSTRAINT "student_statistics_student_fk" FOREIGN KEY ("student_id") REFERENCES "app"."user_profiles"("id") ON DELETE cascade ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."student_unit_statistics" ADD CONSTRAINT "student_unit_statistics_student_fk" FOREIGN KEY ("student_id") REFERENCES "app"."user_profiles"("id") ON DELETE cascade ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."student_unit_statistics" ADD CONSTRAINT "student_unit_statistics_unit_fk" FOREIGN KEY ("unit_id") REFERENCES "app"."learning_units"("id") ON DELETE cascade ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."unit_statistics" ADD CONSTRAINT "unit_statistics_unit_fk" FOREIGN KEY ("unit_id") REFERENCES "app"."learning_units"("id") ON DELETE cascade ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."ai_usage_records" ADD CONSTRAINT "ai_usage_records_session_fk" FOREIGN KEY ("session_id") REFERENCES "app"."practice_sessions"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."ai_usage_records" ADD CONSTRAINT "ai_usage_records_asset_fk" FOREIGN KEY ("asset_id") REFERENCES "app"."learning_assets"("id") ON DELETE set null ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."ai_usage_records" ADD CONSTRAINT "ai_usage_records_ai_version_fk" FOREIGN KEY ("ai_configuration_version_id") REFERENCES "app"."ai_configuration_versions"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."temporary_evidence_refs" ADD CONSTRAINT "temporary_evidence_refs_session_fk" FOREIGN KEY ("session_id") REFERENCES "app"."practice_sessions"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."temporary_evidence_refs" ADD CONSTRAINT "temporary_evidence_refs_answer_fk" FOREIGN KEY ("activity_answer_id") REFERENCES "app"."activity_answers"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."temporary_evidence_refs" ADD CONSTRAINT "temporary_evidence_refs_vocab_fk" FOREIGN KEY ("vocab_attempt_id") REFERENCES "app"."vocab_item_attempts"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
CREATE INDEX "accounts_user_id_idx" ON "app"."accounts" USING btree ("userId");--> statement-breakpoint
CREATE INDEX "sessions_user_id_idx" ON "app"."sessions" USING btree ("userId");--> statement-breakpoint
CREATE INDEX "sessions_expires_at_idx" ON "app"."sessions" USING btree ("expiresAt");--> statement-breakpoint
CREATE INDEX "lecturer_invitations_email_expires_idx" ON "app"."lecturer_invitations" USING btree ("email","expires_at");--> statement-breakpoint
CREATE INDEX "lecturer_invitations_expires_idx" ON "app"."lecturer_invitations" USING btree ("expires_at");--> statement-breakpoint
CREATE INDEX "lecturer_invitations_issued_by_idx" ON "app"."lecturer_invitations" USING btree ("issued_by");--> statement-breakpoint
CREATE INDEX "lecturer_invitations_accepted_by_idx" ON "app"."lecturer_invitations" USING btree ("accepted_by");--> statement-breakpoint
CREATE INDEX "user_profiles_role_status_id_idx" ON "app"."user_profiles" USING btree ("role","status","id");--> statement-breakpoint
CREATE INDEX "verifications_identifier_idx" ON "app"."verifications" USING btree ("identifier");--> statement-breakpoint
CREATE INDEX "verifications_expires_at_idx" ON "app"."verifications" USING btree ("expiresAt");--> statement-breakpoint
CREATE INDEX "ai_configuration_versions_rubric_idx" ON "app"."ai_configuration_versions" USING btree ("rubric_version_id");--> statement-breakpoint
CREATE UNIQUE INDEX "learning_asset_links_unit_asset_key" ON "app"."learning_asset_links" USING btree ("unit_version_id","asset_id") WHERE "app"."learning_asset_links"."unit_version_id" IS NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "learning_asset_links_scenario_asset_key" ON "app"."learning_asset_links" USING btree ("scenario_version_id","asset_id") WHERE "app"."learning_asset_links"."scenario_version_id" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "learning_asset_links_asset_idx" ON "app"."learning_asset_links" USING btree ("asset_id");--> statement-breakpoint
CREATE INDEX "learning_asset_links_unit_version_idx" ON "app"."learning_asset_links" USING btree ("unit_version_id");--> statement-breakpoint
CREATE INDEX "learning_asset_links_scenario_version_idx" ON "app"."learning_asset_links" USING btree ("scenario_version_id");--> statement-breakpoint
CREATE INDEX "learning_assets_state_created_idx" ON "app"."learning_assets" USING btree ("state","created_at");--> statement-breakpoint
CREATE INDEX "learning_assets_ai_config_idx" ON "app"."learning_assets" USING btree ("ai_configuration_version_id");--> statement-breakpoint
CREATE INDEX "learning_assets_reviewed_by_idx" ON "app"."learning_assets" USING btree ("reviewed_by");--> statement-breakpoint
CREATE INDEX "learning_assets_created_by_idx" ON "app"."learning_assets" USING btree ("created_by");--> statement-breakpoint
CREATE UNIQUE INDEX "learning_unit_versions_one_draft_idx" ON "app"."learning_unit_versions" USING btree ("unit_id") WHERE "app"."learning_unit_versions"."sealed_at" IS NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "scenario_versions_one_draft_idx" ON "app"."scenario_versions" USING btree ("scenario_id") WHERE "app"."scenario_versions"."sealed_at" IS NULL;--> statement-breakpoint
CREATE INDEX "scenarios_unit_published_idx" ON "app"."scenarios" USING btree ("unit_id","published_version_id");--> statement-breakpoint
CREATE UNIQUE INDEX "activity_configuration_versions_one_draft_idx" ON "app"."activity_configuration_versions" USING btree ("configuration_id") WHERE "app"."activity_configuration_versions"."sealed_at" IS NULL;--> statement-breakpoint
CREATE INDEX "activity_questions_version_eligible_idx" ON "app"."activity_questions" USING btree ("configuration_version_id","eligible");--> statement-breakpoint
CREATE INDEX "activity_questions_audio_idx" ON "app"."activity_questions" USING btree ("audio_asset_id");--> statement-breakpoint
CREATE INDEX "vocab_references_version_eligible_idx" ON "app"."vocab_references" USING btree ("configuration_version_id","eligible");--> statement-breakpoint
CREATE INDEX "vocab_references_audio_idx" ON "app"."vocab_references" USING btree ("audio_asset_id");--> statement-breakpoint
CREATE UNIQUE INDEX "activity_answers_one_accepted_idx" ON "app"."activity_answers" USING btree ("session_question_id") WHERE "app"."activity_answers"."status" = 'accepted';--> statement-breakpoint
CREATE INDEX "activity_session_questions_question_idx" ON "app"."activity_session_questions" USING btree ("question_id");--> statement-breakpoint
CREATE INDEX "activity_session_questions_config_idx" ON "app"."activity_session_questions" USING btree ("configuration_version_id");--> statement-breakpoint
CREATE INDEX "practice_sessions_student_created_idx" ON "app"."practice_sessions" USING btree ("student_id","created_at" DESC NULLS LAST,"id");--> statement-breakpoint
CREATE INDEX "practice_sessions_created_idx" ON "app"."practice_sessions" USING btree ("created_at" DESC NULLS LAST,"id");--> statement-breakpoint
CREATE INDEX "practice_sessions_type_created_idx" ON "app"."practice_sessions" USING btree ("activity_type","created_at" DESC NULLS LAST,"id");--> statement-breakpoint
CREATE INDEX "practice_sessions_unit_version_created_idx" ON "app"."practice_sessions" USING btree ("unit_version_id","created_at" DESC NULLS LAST,"id");--> statement-breakpoint
CREATE INDEX "practice_sessions_scenario_version_created_idx" ON "app"."practice_sessions" USING btree ("scenario_version_id","created_at" DESC NULLS LAST,"id");--> statement-breakpoint
CREATE INDEX "practice_sessions_config_version_created_idx" ON "app"."practice_sessions" USING btree ("activity_configuration_version_id","created_at" DESC NULLS LAST,"id");--> statement-breakpoint
CREATE INDEX "practice_sessions_status_updated_idx" ON "app"."practice_sessions" USING btree ("interaction_status","updated_at");--> statement-breakpoint
CREATE INDEX "practice_sessions_ai_version_idx" ON "app"."practice_sessions" USING btree ("ai_configuration_version_id");--> statement-breakpoint
CREATE UNIQUE INDEX "vocab_item_attempts_item_academic_no_key" ON "app"."vocab_item_attempts" USING btree ("item_id","academic_attempt_no") WHERE "app"."vocab_item_attempts"."academic_attempt_no" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "vocab_session_items_reference_idx" ON "app"."vocab_session_items" USING btree ("reference_id");--> statement-breakpoint
CREATE INDEX "vocab_session_items_config_idx" ON "app"."vocab_session_items" USING btree ("configuration_version_id");--> statement-breakpoint
CREATE INDEX "vocab_session_items_selected_attempt_idx" ON "app"."vocab_session_items" USING btree ("selected_attempt_id");--> statement-breakpoint
CREATE INDEX "assessment_dimension_results_criterion_idx" ON "app"."assessment_dimension_results" USING btree ("criterion_id");--> statement-breakpoint
CREATE INDEX "assessment_dimension_results_rubric_idx" ON "app"."assessment_dimension_results" USING btree ("rubric_version_id");--> statement-breakpoint
CREATE INDEX "assessment_results_status_updated_idx" ON "app"."assessment_results" USING btree ("status","updated_at");--> statement-breakpoint
CREATE INDEX "assessment_results_rubric_idx" ON "app"."assessment_results" USING btree ("rubric_version_id");--> statement-breakpoint
CREATE INDEX "assessment_results_ai_version_idx" ON "app"."assessment_results" USING btree ("ai_configuration_version_id");--> statement-breakpoint
CREATE INDEX "assessment_results_assessed_idx" ON "app"."assessment_results" USING btree ("assessed_at" DESC NULLS LAST,"id");--> statement-breakpoint
CREATE UNIQUE INDEX "speech_assessments_conversation_valid_key" ON "app"."speech_assessments" USING btree ("conversation_session_id","segment_no") WHERE "app"."speech_assessments"."conversation_session_id" IS NOT NULL AND "app"."speech_assessments"."status" = 'valid';--> statement-breakpoint
CREATE UNIQUE INDEX "speech_assessments_answer_valid_key" ON "app"."speech_assessments" USING btree ("activity_answer_id","segment_no") WHERE "app"."speech_assessments"."activity_answer_id" IS NOT NULL AND "app"."speech_assessments"."status" = 'valid';--> statement-breakpoint
CREATE UNIQUE INDEX "speech_assessments_vocab_valid_key" ON "app"."speech_assessments" USING btree ("vocab_attempt_id","segment_no") WHERE "app"."speech_assessments"."vocab_attempt_id" IS NOT NULL AND "app"."speech_assessments"."status" = 'valid';--> statement-breakpoint
CREATE INDEX "speech_assessments_conversation_idx" ON "app"."speech_assessments" USING btree ("conversation_session_id");--> statement-breakpoint
CREATE INDEX "speech_assessments_answer_idx" ON "app"."speech_assessments" USING btree ("activity_answer_id");--> statement-breakpoint
CREATE INDEX "speech_assessments_vocab_idx" ON "app"."speech_assessments" USING btree ("vocab_attempt_id");--> statement-breakpoint
CREATE INDEX "speech_assessments_ai_version_idx" ON "app"."speech_assessments" USING btree ("ai_configuration_version_id");--> statement-breakpoint
CREATE INDEX "student_activity_statistics_type_student_idx" ON "app"."student_activity_statistics" USING btree ("activity_type","student_id");--> statement-breakpoint
CREATE INDEX "student_unit_statistics_unit_student_idx" ON "app"."student_unit_statistics" USING btree ("unit_id","student_id");--> statement-breakpoint
CREATE INDEX "ai_usage_records_provider_started_idx" ON "app"."ai_usage_records" USING btree ("provider","started_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "ai_usage_records_session_started_idx" ON "app"."ai_usage_records" USING btree ("session_id","started_at");--> statement-breakpoint
CREATE INDEX "ai_usage_records_asset_idx" ON "app"."ai_usage_records" USING btree ("asset_id");--> statement-breakpoint
CREATE INDEX "ai_usage_records_ai_version_idx" ON "app"."ai_usage_records" USING btree ("ai_configuration_version_id");--> statement-breakpoint
CREATE INDEX "ai_usage_records_status_started_idx" ON "app"."ai_usage_records" USING btree ("status","started_at");--> statement-breakpoint
CREATE INDEX "temporary_evidence_refs_expiry_state_idx" ON "app"."temporary_evidence_refs" USING btree ("expires_at","state");--> statement-breakpoint
CREATE INDEX "temporary_evidence_refs_session_state_idx" ON "app"."temporary_evidence_refs" USING btree ("session_id","state");--> statement-breakpoint
CREATE INDEX "temporary_evidence_refs_answer_idx" ON "app"."temporary_evidence_refs" USING btree ("activity_answer_id");--> statement-breakpoint
CREATE INDEX "temporary_evidence_refs_vocab_idx" ON "app"."temporary_evidence_refs" USING btree ("vocab_attempt_id");