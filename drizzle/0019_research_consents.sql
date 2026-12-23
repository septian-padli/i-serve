CREATE TABLE "app"."research_consents" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"subject_profile_id" uuid NOT NULL,
	"policy_version" text NOT NULL,
	"scope" text NOT NULL,
	"decision" text NOT NULL,
	"recorded_by" text NOT NULL,
	"recorded_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "research_consents_id_uuidv7_chk" CHECK ("app"."research_consents"."id"::text ~ '^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'),
	CONSTRAINT "research_consents_decision_chk" CHECK ("app"."research_consents"."decision" IN ('granted', 'withdrawn')),
	CONSTRAINT "research_consents_scope_chk" CHECK ("app"."research_consents"."scope" IN ('protected_processing')),
	CONSTRAINT "research_consents_policy_version_chk" CHECK (length(btrim("app"."research_consents"."policy_version")) > 0),
	CONSTRAINT "research_consents_recorded_by_chk" CHECK (length(btrim("app"."research_consents"."recorded_by")) > 0)
);
--> statement-breakpoint
ALTER TABLE "app"."research_consents" ADD CONSTRAINT "research_consents_subject_fk" FOREIGN KEY ("subject_profile_id") REFERENCES "app"."user_profiles"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
CREATE INDEX "research_consents_subject_scope_idx" ON "app"."research_consents" USING btree ("subject_profile_id","scope","recorded_at");
--> statement-breakpoint
-- Consent decisions are append-only events. Withdrawal or a policy change adds
-- a new row; earlier decisions remain traceable and cannot be rewritten or
-- deleted by application code.
CREATE FUNCTION app.guard_research_consents_immutable() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'research consent records are append-only'
    USING ERRCODE = 'restrict_violation';
END
$$;
--> statement-breakpoint
CREATE TRIGGER research_consents_immutable
  BEFORE UPDATE OR DELETE ON "app"."research_consents"
  FOR EACH ROW EXECUTE FUNCTION app.guard_research_consents_immutable();
