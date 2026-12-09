ALTER TABLE "app"."user_profiles" DROP CONSTRAINT "user_profiles_slug_chk";--> statement-breakpoint
ALTER TABLE "app"."practice_sessions" DROP CONSTRAINT "practice_sessions_slug_chk";--> statement-breakpoint
ALTER TABLE "app"."user_profiles" ADD CONSTRAINT "user_profiles_slug_chk" CHECK ("app"."user_profiles"."slug" ~ '^usr-[A-Za-z0-9_-]{22,}$');--> statement-breakpoint
ALTER TABLE "app"."practice_sessions" ADD CONSTRAINT "practice_sessions_slug_chk" CHECK ("app"."practice_sessions"."slug" ~ '^ses-[A-Za-z0-9_-]{22,}$');
--> statement-breakpoint
-- Guard repair: publication pointers must also be validated on direct INSERT,
-- and the deferred seal check must validate the current row, not the queued
-- event-time snapshot.
CREATE OR REPLACE FUNCTION app.guard_unit_update() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF NEW.slug IS DISTINCT FROM OLD.slug AND OLD.slug_locked_at IS NOT NULL THEN
      RAISE EXCEPTION 'unit slug is locked after first publication'
        USING ERRCODE = 'restrict_violation';
    END IF;
    IF OLD.slug_locked_at IS NOT NULL AND NEW.slug_locked_at IS NULL THEN
      RAISE EXCEPTION 'slug_locked_at cannot be reset' USING ERRCODE = 'restrict_violation';
    END IF;
  END IF;

  IF NEW.published_version_id IS NOT NULL THEN
    IF TG_OP = 'INSERT' THEN
      RAISE EXCEPTION 'publication pointer cannot be set on insert; insert the identity, seal the version, then publish by update'
        USING ERRCODE = 'check_violation';
    END IF;
    IF NEW.published_version_id IS DISTINCT FROM OLD.published_version_id THEN
      IF NOT EXISTS (
        SELECT 1 FROM app.learning_unit_versions
         WHERE id = NEW.published_version_id AND unit_id = NEW.id AND sealed_at IS NOT NULL
      ) THEN
        RAISE EXCEPTION 'published unit version must be sealed and belong to the unit'
          USING ERRCODE = 'check_violation';
      END IF;
    END IF;
    NEW.slug_locked_at := COALESCE(NEW.slug_locked_at, now());
  END IF;
  RETURN NEW;
END
$$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION app.guard_scenario_update() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF NEW.unit_id IS DISTINCT FROM OLD.unit_id THEN
      RAISE EXCEPTION 'scenario cannot move between units' USING ERRCODE = 'restrict_violation';
    END IF;
    IF NEW.slug IS DISTINCT FROM OLD.slug AND OLD.slug_locked_at IS NOT NULL THEN
      RAISE EXCEPTION 'scenario slug is locked after first publication'
        USING ERRCODE = 'restrict_violation';
    END IF;
    IF OLD.slug_locked_at IS NOT NULL AND NEW.slug_locked_at IS NULL THEN
      RAISE EXCEPTION 'slug_locked_at cannot be reset' USING ERRCODE = 'restrict_violation';
    END IF;
  END IF;

  IF NEW.published_version_id IS NOT NULL THEN
    IF TG_OP = 'INSERT' THEN
      RAISE EXCEPTION 'publication pointer cannot be set on insert; insert the identity, seal the version, then publish by update'
        USING ERRCODE = 'check_violation';
    END IF;
    IF NEW.published_version_id IS DISTINCT FROM OLD.published_version_id THEN
      IF NOT EXISTS (
        SELECT 1 FROM app.scenario_versions
         WHERE id = NEW.published_version_id AND scenario_id = NEW.id AND sealed_at IS NOT NULL
      ) THEN
        RAISE EXCEPTION 'published scenario version must be sealed and belong to the scenario'
          USING ERRCODE = 'check_violation';
      END IF;
    END IF;
    NEW.slug_locked_at := COALESCE(NEW.slug_locked_at, now());
  END IF;
  RETURN NEW;
END
$$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION app.guard_activity_configuration_update() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  eligible_questions integer;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF NEW.scenario_id IS DISTINCT FROM OLD.scenario_id THEN
      RAISE EXCEPTION 'activity configuration cannot move between scenarios'
        USING ERRCODE = 'restrict_violation';
    END IF;
    IF NEW.activity_type IS DISTINCT FROM OLD.activity_type THEN
      RAISE EXCEPTION 'activity configuration type is immutable'
        USING ERRCODE = 'restrict_violation';
    END IF;
  END IF;

  IF NEW.published_version_id IS NOT NULL THEN
    IF TG_OP = 'INSERT' THEN
      RAISE EXCEPTION 'publication pointer cannot be set on insert; insert the identity, seal the version, then publish by update'
        USING ERRCODE = 'check_violation';
    END IF;
    IF NEW.published_version_id IS DISTINCT FROM OLD.published_version_id THEN
      IF NOT EXISTS (
        SELECT 1 FROM app.activity_configuration_versions
         WHERE id = NEW.published_version_id
           AND configuration_id = NEW.id
           AND activity_type = NEW.activity_type
           AND sealed_at IS NOT NULL
      ) THEN
        RAISE EXCEPTION 'published activity version must be sealed, matching and belong to the configuration'
          USING ERRCODE = 'check_violation';
      END IF;

      IF NEW.activity_type = 'activity' THEN
        SELECT count(*) INTO eligible_questions
          FROM app.activity_questions q
          JOIN app.learning_assets a ON a.id = q.audio_asset_id
         WHERE q.configuration_version_id = NEW.published_version_id
           AND q.eligible
           AND a.kind = 'activity_question_audio'
           AND a.state = 'ready'
           AND a.reviewed_at IS NOT NULL;
        IF eligible_questions < 5 THEN
          RAISE EXCEPTION 'published activity requires at least five eligible questions with reviewed audio'
            USING ERRCODE = 'check_violation';
        END IF;
      END IF;
    END IF;
  END IF;

  IF NEW.published_version_id IS NULL THEN
    NEW.enabled := false;
  END IF;
  RETURN NEW;
END
$$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION app.check_activity_version_seal() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  current app.activity_configuration_versions%ROWTYPE;
  conversation_count integer;
  spoken_count integer;
  vocab_count integer;
  eligible_count integer;
BEGIN
  SELECT * INTO current FROM app.activity_configuration_versions WHERE id = NEW.id;
  IF NOT FOUND THEN
    RETURN NEW;
  END IF;
  IF current.sealed_at IS NULL THEN
    RETURN NEW;
  END IF;

  IF current.ai_configuration_version_id IS NULL OR NOT EXISTS (
    SELECT 1 FROM app.ai_configuration_versions
     WHERE id = current.ai_configuration_version_id
       AND sealed_at IS NOT NULL
       AND activity_type = current.activity_type
  ) THEN
    RAISE EXCEPTION 'sealed activity configuration requires a sealed matching AI configuration bundle'
      USING ERRCODE = 'check_violation';
  END IF;

  SELECT count(*) INTO conversation_count
    FROM app.conversation_configurations WHERE configuration_version_id = current.id;
  SELECT count(*) INTO spoken_count
    FROM app.spoken_activity_configurations WHERE configuration_version_id = current.id;
  SELECT count(*) INTO vocab_count
    FROM app.vocab_configurations WHERE configuration_version_id = current.id;

  IF current.activity_type = 'conversation'
     AND NOT (conversation_count = 1 AND spoken_count = 0 AND vocab_count = 0) THEN
    RAISE EXCEPTION 'conversation configuration requires exactly its matching subtype'
      USING ERRCODE = 'check_violation';
  ELSIF current.activity_type = 'activity'
     AND NOT (spoken_count = 1 AND conversation_count = 0 AND vocab_count = 0) THEN
    RAISE EXCEPTION 'activity configuration requires exactly its matching subtype'
      USING ERRCODE = 'check_violation';
  ELSIF current.activity_type = 'vocab_focus'
     AND NOT (vocab_count = 1 AND conversation_count = 0 AND spoken_count = 0) THEN
    RAISE EXCEPTION 'vocab configuration requires exactly its matching subtype'
      USING ERRCODE = 'check_violation';
  END IF;

  IF current.activity_type = 'activity' THEN
    SELECT count(*) INTO eligible_count
      FROM app.activity_questions q
      JOIN app.learning_assets a ON a.id = q.audio_asset_id
     WHERE q.configuration_version_id = current.id
       AND q.eligible
       AND a.kind = 'activity_question_audio'
       AND a.state = 'ready'
       AND a.reviewed_at IS NOT NULL;
    IF eligible_count < 5 THEN
      RAISE EXCEPTION 'sealed activity configuration requires at least five eligible questions with reviewed audio'
        USING ERRCODE = 'check_violation';
    END IF;
  END IF;
  RETURN NEW;
END
$$;
--> statement-breakpoint
DROP TRIGGER learning_units_guard ON app.learning_units;
--> statement-breakpoint
CREATE TRIGGER learning_units_guard BEFORE INSERT OR UPDATE ON app.learning_units
  FOR EACH ROW EXECUTE FUNCTION app.guard_unit_update();
--> statement-breakpoint
DROP TRIGGER scenarios_guard ON app.scenarios;
--> statement-breakpoint
CREATE TRIGGER scenarios_guard BEFORE INSERT OR UPDATE ON app.scenarios
  FOR EACH ROW EXECUTE FUNCTION app.guard_scenario_update();
--> statement-breakpoint
DROP TRIGGER activity_configurations_guard ON app.activity_configurations;
--> statement-breakpoint
CREATE TRIGGER activity_configurations_guard BEFORE INSERT OR UPDATE ON app.activity_configurations
  FOR EACH ROW EXECUTE FUNCTION app.guard_activity_configuration_update();
