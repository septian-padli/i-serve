CREATE TABLE "app"."synthetic_provenance" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"activity_type" text NOT NULL,
	"unit_version_id" uuid NOT NULL,
	"scenario_version_id" uuid NOT NULL,
	"configuration_version_id" uuid NOT NULL,
	"ai_configuration_version_id" uuid NOT NULL,
	"rubric_version_id" uuid NOT NULL,
	"bundle_digest" text,
	"registration_source" text NOT NULL,
	"registered_by" text NOT NULL,
	"registered_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "synthetic_provenance_version_tuple_key" UNIQUE("activity_type","unit_version_id","scenario_version_id","configuration_version_id","ai_configuration_version_id","rubric_version_id"),
	CONSTRAINT "synthetic_provenance_id_uuidv7_chk" CHECK ("app"."synthetic_provenance"."id"::text ~ '^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'),
	CONSTRAINT "synthetic_provenance_activity_type_chk" CHECK ("app"."synthetic_provenance"."activity_type" IN ('conversation', 'activity', 'vocab_focus')),
	CONSTRAINT "synthetic_provenance_unit_uuidv7_chk" CHECK ("app"."synthetic_provenance"."unit_version_id"::text ~ '^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'),
	CONSTRAINT "synthetic_provenance_scenario_uuidv7_chk" CHECK ("app"."synthetic_provenance"."scenario_version_id"::text ~ '^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'),
	CONSTRAINT "synthetic_provenance_config_uuidv7_chk" CHECK ("app"."synthetic_provenance"."configuration_version_id"::text ~ '^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'),
	CONSTRAINT "synthetic_provenance_ai_config_uuidv7_chk" CHECK ("app"."synthetic_provenance"."ai_configuration_version_id"::text ~ '^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'),
	CONSTRAINT "synthetic_provenance_rubric_uuidv7_chk" CHECK ("app"."synthetic_provenance"."rubric_version_id"::text ~ '^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'),
	CONSTRAINT "synthetic_provenance_bundle_digest_chk" CHECK ("app"."synthetic_provenance"."bundle_digest" IS NULL OR "app"."synthetic_provenance"."bundle_digest" ~ '^[0-9a-f]{64}$'),
	CONSTRAINT "synthetic_provenance_registration_source_chk" CHECK ("app"."synthetic_provenance"."registration_source" IN ('trusted_fixture_registration', 'migration_verified_bundle')),
	CONSTRAINT "synthetic_provenance_registered_by_chk" CHECK (length(btrim("app"."synthetic_provenance"."registered_by")) > 0)
);
--> statement-breakpoint
ALTER TABLE "app"."synthetic_provenance" ADD CONSTRAINT "synthetic_provenance_unit_fk" FOREIGN KEY ("unit_version_id") REFERENCES "app"."learning_unit_versions"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."synthetic_provenance" ADD CONSTRAINT "synthetic_provenance_scenario_fk" FOREIGN KEY ("scenario_version_id") REFERENCES "app"."scenario_versions"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."synthetic_provenance" ADD CONSTRAINT "synthetic_provenance_config_fk" FOREIGN KEY ("configuration_version_id","activity_type") REFERENCES "app"."activity_configuration_versions"("id","activity_type") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."synthetic_provenance" ADD CONSTRAINT "synthetic_provenance_ai_config_fk" FOREIGN KEY ("ai_configuration_version_id","activity_type") REFERENCES "app"."ai_configuration_versions"("id","activity_type") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."synthetic_provenance" ADD CONSTRAINT "synthetic_provenance_rubric_fk" FOREIGN KEY ("rubric_version_id","activity_type") REFERENCES "app"."rubric_versions"("id","activity_type") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
CREATE INDEX "synthetic_provenance_unit_version_idx" ON "app"."synthetic_provenance" USING btree ("unit_version_id");
--> statement-breakpoint
-- Provenance rows are immutable once written. Only trusted server code may
-- insert them; neither publication nor editing can grant synthetic authority.
CREATE FUNCTION app.guard_synthetic_provenance_immutable() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'synthetic provenance is immutable'
    USING ERRCODE = 'restrict_violation';
END
$$;
--> statement-breakpoint
CREATE TRIGGER synthetic_provenance_immutable
  BEFORE UPDATE OR DELETE ON "app"."synthetic_provenance"
  FOR EACH ROW EXECUTE FUNCTION app.guard_synthetic_provenance_immutable();
--> statement-breakpoint
CREATE EXTENSION IF NOT EXISTS pgcrypto;
--> statement-breakpoint
-- Backfill ONLY cryptographically/structurally trustworthy sealed synthetic
-- bundles created by resolveOrEnsureSyntheticAiConfig. Never infer from
-- learning_unit_versions.title, rubric_versions.source_reference, or
-- capabilities JSONB. Historical sessions whose tuple cannot be matched here
-- require explicit trusted re-registration; ambiguous real sessions gain
-- no synthetic privileges.
INSERT INTO "app"."synthetic_provenance" (
  id, activity_type, unit_version_id, scenario_version_id,
  configuration_version_id, ai_configuration_version_id, rubric_version_id,
  bundle_digest, registration_source, registered_by
)
SELECT
  gen_random_uuid(),
  acv.activity_type,
  lu.published_version_id,
  s.published_version_id,
  acv.id,
  acv.ai_configuration_version_id,
  aiv.rubric_version_id,
  aiv.config_digest,
  'migration_verified_bundle',
  'migration:0017_synthetic_provenance'
FROM "app"."activity_configuration_versions" acv
JOIN "app"."activity_configurations" ac ON ac.id = acv.configuration_id
JOIN "app"."scenarios" s ON s.id = ac.scenario_id
JOIN "app"."learning_units" lu ON lu.id = s.unit_id
JOIN "app"."ai_configuration_versions" aiv
  ON aiv.id = acv.ai_configuration_version_id
JOIN "app"."rubric_versions" rv ON rv.id = aiv.rubric_version_id
WHERE ac.published_version_id = acv.id
  AND acv.sealed_at IS NOT NULL
  AND lu.published_version_id IS NOT NULL
  AND s.published_version_id IS NOT NULL
  AND aiv.sealed_at IS NOT NULL
  AND rv.sealed_at IS NOT NULL
  AND acv.activity_type IN ('conversation', 'activity', 'vocab_focus')
  AND aiv.activity_type = acv.activity_type
  AND rv.activity_type = acv.activity_type
  AND aiv.configuration_key = 'synthetic-default-' || acv.activity_type || '-bundle'
  AND rv.rubric_key = 'synthetic-default-' || acv.activity_type || '-rubric'
  AND rv.source_reference = 'synthetic-default-m02'
  AND aiv.source_revision = 'synthetic-m02-default'
  AND aiv.config_digest = encode(
    digest('synthetic:' || acv.activity_type || ':v1:' || aiv.rubric_version_id::text, 'sha256'),
    'hex'
  )
ON CONFLICT DO NOTHING;