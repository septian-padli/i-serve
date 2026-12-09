-- Structural guards that Drizzle cannot express: cyclic publication foreign keys,
-- immutability of sealed versions, subtype exactness, session closure, publication
-- readiness and derived-lifecycle protection.

--> statement-breakpoint
-- Cyclic publication pointers (identity <-> current sealed version).
ALTER TABLE app.learning_units
  ADD CONSTRAINT learning_units_published_version_fk
  FOREIGN KEY (id, published_version_id)
  REFERENCES app.learning_unit_versions (unit_id, id)
  ON DELETE RESTRICT ON UPDATE RESTRICT;
--> statement-breakpoint
ALTER TABLE app.scenarios
  ADD CONSTRAINT scenarios_published_version_fk
  FOREIGN KEY (id, published_version_id)
  REFERENCES app.scenario_versions (scenario_id, id)
  ON DELETE RESTRICT ON UPDATE RESTRICT;
--> statement-breakpoint
ALTER TABLE app.activity_configurations
  ADD CONSTRAINT activity_configurations_published_version_fk
  FOREIGN KEY (id, published_version_id)
  REFERENCES app.activity_configuration_versions (configuration_id, id)
  ON DELETE RESTRICT ON UPDATE RESTRICT;
--> statement-breakpoint
-- Selected Vocab attempt must belong to the same item row (composite cycle).
ALTER TABLE app.vocab_session_items
  ADD CONSTRAINT vocab_session_items_selected_attempt_fk
  FOREIGN KEY (id, selected_attempt_id)
  REFERENCES app.vocab_item_attempts (item_id, id)
  ON DELETE RESTRICT ON UPDATE RESTRICT;
--> statement-breakpoint

CREATE FUNCTION app.set_updated_at() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END
$$;
--> statement-breakpoint

-- Blocks any change to a sealed row and optionally pins identity columns.
CREATE FUNCTION app.guard_sealed() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  column_name text;
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.sealed_at IS NOT NULL THEN
      RAISE EXCEPTION 'sealed row in %.% is immutable', TG_TABLE_SCHEMA, TG_TABLE_NAME
        USING ERRCODE = 'restrict_violation';
    END IF;
    RETURN OLD;
  END IF;

  FOREACH column_name IN ARRAY COALESCE(TG_ARGV, '{}') LOOP
    IF (to_jsonb(NEW) -> column_name) IS DISTINCT FROM (to_jsonb(OLD) -> column_name) THEN
      RAISE EXCEPTION '%.% column % is immutable', TG_TABLE_SCHEMA, TG_TABLE_NAME, column_name
        USING ERRCODE = 'restrict_violation';
    END IF;
  END LOOP;

  IF OLD.sealed_at IS NOT NULL THEN
    RAISE EXCEPTION 'sealed row in %.% is immutable', TG_TABLE_SCHEMA, TG_TABLE_NAME
      USING ERRCODE = 'restrict_violation';
  END IF;
  RETURN NEW;
END
$$;
--> statement-breakpoint

-- Blocks insertion, mutation and deletion of subtype rows once the shared
-- activity configuration version is sealed.
CREATE FUNCTION app.guard_subtype_sealed() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  version_id uuid;
  parent_sealed timestamptz;
BEGIN
  IF TG_OP = 'DELETE' THEN
    version_id := OLD.configuration_version_id;
  ELSE
    version_id := NEW.configuration_version_id;
  END IF;

  SELECT sealed_at INTO parent_sealed
    FROM app.activity_configuration_versions
   WHERE id = version_id;
  IF NOT FOUND THEN
    IF TG_OP = 'DELETE' THEN RETURN OLD; ELSE RETURN NEW; END IF;
  END IF;

  IF TG_OP = 'UPDATE' AND NEW.configuration_version_id IS DISTINCT FROM OLD.configuration_version_id THEN
    RAISE EXCEPTION 'subtype configuration_version_id is immutable'
      USING ERRCODE = 'restrict_violation';
  END IF;

  IF parent_sealed IS NOT NULL THEN
    RAISE EXCEPTION '%.% belongs to a sealed configuration version', TG_TABLE_SCHEMA, TG_TABLE_NAME
      USING ERRCODE = 'restrict_violation';
  END IF;

  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END
$$;
--> statement-breakpoint

-- Blocks question/reference mutation once their configuration version is sealed.
CREATE FUNCTION app.guard_config_child_sealed() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  version_id uuid;
  parent_sealed timestamptz;
BEGIN
  IF TG_OP = 'DELETE' THEN
    version_id := OLD.configuration_version_id;
  ELSE
    version_id := NEW.configuration_version_id;
  END IF;

  SELECT sealed_at INTO parent_sealed
    FROM app.activity_configuration_versions
   WHERE id = version_id;
  IF NOT FOUND THEN
    IF TG_OP = 'DELETE' THEN RETURN OLD; ELSE RETURN NEW; END IF;
  END IF;

  IF TG_OP = 'UPDATE' AND NEW.configuration_version_id IS DISTINCT FROM OLD.configuration_version_id THEN
    RAISE EXCEPTION 'configuration_version_id is immutable'
      USING ERRCODE = 'restrict_violation';
  END IF;

  IF parent_sealed IS NOT NULL THEN
    RAISE EXCEPTION '%.% belongs to a sealed configuration version', TG_TABLE_SCHEMA, TG_TABLE_NAME
      USING ERRCODE = 'restrict_violation';
  END IF;

  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END
$$;
--> statement-breakpoint

-- Blocks asset-link changes once the owning content version is sealed.
CREATE FUNCTION app.guard_asset_link_sealed() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  sealed timestamptz;
BEGIN
  IF TG_OP = 'DELETE' THEN
    sealed := NULL;
    IF OLD.unit_version_id IS NOT NULL THEN
      SELECT sealed_at INTO sealed FROM app.learning_unit_versions WHERE id = OLD.unit_version_id;
    ELSE
      SELECT sealed_at INTO sealed FROM app.scenario_versions WHERE id = OLD.scenario_version_id;
    END IF;
    IF sealed IS NOT NULL THEN
      RAISE EXCEPTION 'asset links of a sealed version are immutable'
        USING ERRCODE = 'restrict_violation';
    END IF;
    RETURN OLD;
  END IF;

  IF TG_OP = 'UPDATE' AND (NEW.unit_version_id IS DISTINCT FROM OLD.unit_version_id
      OR NEW.scenario_version_id IS DISTINCT FROM OLD.scenario_version_id
      OR NEW.asset_id IS DISTINCT FROM OLD.asset_id) THEN
    RAISE EXCEPTION 'asset link owner is immutable'
      USING ERRCODE = 'restrict_violation';
  END IF;

  sealed := NULL;
  IF NEW.unit_version_id IS NOT NULL THEN
    SELECT sealed_at INTO sealed FROM app.learning_unit_versions WHERE id = NEW.unit_version_id;
  ELSE
    SELECT sealed_at INTO sealed FROM app.scenario_versions WHERE id = NEW.scenario_version_id;
  END IF;
  IF sealed IS NOT NULL THEN
    RAISE EXCEPTION 'asset links of a sealed version are immutable'
      USING ERRCODE = 'restrict_violation';
  END IF;
  RETURN NEW;
END
$$;
--> statement-breakpoint

-- Unit identity: stable slug after first publication, sealed same-identity pointer.
CREATE FUNCTION app.guard_unit_update() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.slug IS DISTINCT FROM OLD.slug AND OLD.slug_locked_at IS NOT NULL THEN
    RAISE EXCEPTION 'unit slug is locked after first publication'
      USING ERRCODE = 'restrict_violation';
  END IF;
  IF OLD.slug_locked_at IS NOT NULL AND NEW.slug_locked_at IS NULL THEN
    RAISE EXCEPTION 'slug_locked_at cannot be reset' USING ERRCODE = 'restrict_violation';
  END IF;

  IF NEW.published_version_id IS DISTINCT FROM OLD.published_version_id
     AND NEW.published_version_id IS NOT NULL THEN
    IF NOT EXISTS (
      SELECT 1 FROM app.learning_unit_versions
       WHERE id = NEW.published_version_id AND unit_id = NEW.id AND sealed_at IS NOT NULL
    ) THEN
      RAISE EXCEPTION 'published unit version must be sealed and belong to the unit'
        USING ERRCODE = 'check_violation';
    END IF;
    NEW.slug_locked_at := COALESCE(NEW.slug_locked_at, now());
  END IF;
  RETURN NEW;
END
$$;
--> statement-breakpoint

CREATE FUNCTION app.guard_scenario_update() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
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

  IF NEW.published_version_id IS DISTINCT FROM OLD.published_version_id
     AND NEW.published_version_id IS NOT NULL THEN
    IF NOT EXISTS (
      SELECT 1 FROM app.scenario_versions
       WHERE id = NEW.published_version_id AND scenario_id = NEW.id AND sealed_at IS NOT NULL
    ) THEN
      RAISE EXCEPTION 'published scenario version must be sealed and belong to the scenario'
        USING ERRCODE = 'check_violation';
    END IF;
    NEW.slug_locked_at := COALESCE(NEW.slug_locked_at, now());
  END IF;
  RETURN NEW;
END
$$;
--> statement-breakpoint

CREATE FUNCTION app.guard_activity_configuration_update() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  eligible_questions integer;
BEGIN
  IF NEW.scenario_id IS DISTINCT FROM OLD.scenario_id THEN
    RAISE EXCEPTION 'activity configuration cannot move between scenarios'
      USING ERRCODE = 'restrict_violation';
  END IF;
  IF NEW.activity_type IS DISTINCT FROM OLD.activity_type THEN
    RAISE EXCEPTION 'activity configuration type is immutable'
      USING ERRCODE = 'restrict_violation';
  END IF;

  IF NEW.published_version_id IS DISTINCT FROM OLD.published_version_id
     AND NEW.published_version_id IS NOT NULL THEN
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

  IF NEW.published_version_id IS NULL THEN
    NEW.enabled := false;
  END IF;
  RETURN NEW;
END
$$;
--> statement-breakpoint

CREATE FUNCTION app.guard_practice_session_update() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.student_id IS DISTINCT FROM OLD.student_id
     OR NEW.slug IS DISTINCT FROM OLD.slug
     OR NEW.unit_version_id IS DISTINCT FROM OLD.unit_version_id
     OR NEW.scenario_version_id IS DISTINCT FROM OLD.scenario_version_id
     OR NEW.activity_configuration_version_id IS DISTINCT FROM OLD.activity_configuration_version_id
     OR NEW.activity_type IS DISTINCT FROM OLD.activity_type
     OR NEW.ai_configuration_version_id IS DISTINCT FROM OLD.ai_configuration_version_id
     OR NEW.creation_key IS DISTINCT FROM OLD.creation_key
     OR NEW.synthetic IS DISTINCT FROM OLD.synthetic THEN
    RAISE EXCEPTION 'practice session identity and pinned versions are immutable'
      USING ERRCODE = 'restrict_violation';
  END IF;
  IF OLD.started_at IS NOT NULL AND NEW.started_at IS DISTINCT FROM OLD.started_at THEN
    RAISE EXCEPTION 'started_at is set once' USING ERRCODE = 'restrict_violation';
  END IF;
  IF OLD.ended_at IS NOT NULL AND NEW.ended_at IS DISTINCT FROM OLD.ended_at THEN
    RAISE EXCEPTION 'ended_at is set once' USING ERRCODE = 'restrict_violation';
  END IF;
  IF NEW.state_revision < OLD.state_revision THEN
    RAISE EXCEPTION 'state_revision cannot decrease' USING ERRCODE = 'restrict_violation';
  END IF;
  RETURN NEW;
END
$$;
--> statement-breakpoint

-- Activity progress: five selected slots before activation, five accepted answers before finish.
CREATE FUNCTION app.guard_activity_progress() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  slot_count integer;
  accepted_count integer;
BEGIN
  IF NEW.activity_type <> 'activity' OR OLD.interaction_status = NEW.interaction_status THEN
    RETURN NEW;
  END IF;

  IF NEW.interaction_status = 'active' THEN
    SELECT count(*) INTO slot_count
      FROM app.activity_session_questions WHERE session_id = NEW.id;
    IF slot_count <> 5 THEN
      RAISE EXCEPTION 'activity session requires exactly five selected questions before activation'
        USING ERRCODE = 'check_violation';
    END IF;
  END IF;

  IF NEW.interaction_status = 'finished' THEN
    SELECT count(*) INTO accepted_count
      FROM app.activity_session_questions q
      JOIN app.activity_answers a
        ON a.session_question_id = q.id AND a.status = 'accepted'
     WHERE q.session_id = NEW.id;
    IF accepted_count <> 5 THEN
      RAISE EXCEPTION 'activity session requires five accepted answers before finishing'
        USING ERRCODE = 'check_violation';
    END IF;
  END IF;
  RETURN NEW;
END
$$;
--> statement-breakpoint

CREATE FUNCTION app.guard_assessment_result() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.assessed_at IS NOT NULL THEN
      RAISE EXCEPTION 'assessed result is immutable; use a controlled correction path'
        USING ERRCODE = 'restrict_violation';
    END IF;
    RETURN OLD;
  END IF;

  IF OLD.assessed_at IS NOT NULL THEN
    IF NEW.session_id IS DISTINCT FROM OLD.session_id
       OR NEW.rubric_version_id IS DISTINCT FROM OLD.rubric_version_id
       OR NEW.ai_configuration_version_id IS DISTINCT FROM OLD.ai_configuration_version_id
       OR NEW.status IS DISTINCT FROM OLD.status
       OR NEW.final_score IS DISTINCT FROM OLD.final_score
       OR NEW.weighted_mean IS DISTINCT FROM OLD.weighted_mean
       OR NEW.cefr_level IS DISTINCT FROM OLD.cefr_level
       OR NEW.score_details IS DISTINCT FROM OLD.score_details
       OR NEW.assessed_at IS DISTINCT FROM OLD.assessed_at THEN
      RAISE EXCEPTION 'assessed result score fields are immutable'
        USING ERRCODE = 'restrict_violation';
    END IF;
  END IF;
  RETURN NEW;
END
$$;
--> statement-breakpoint

CREATE FUNCTION app.guard_dimension_result() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  result_assessed timestamptz;
BEGIN
  IF TG_OP = 'DELETE' THEN
    SELECT assessed_at INTO result_assessed FROM app.assessment_results WHERE id = OLD.result_id;
    IF result_assessed IS NOT NULL THEN
      RAISE EXCEPTION 'dimension rows of an assessed result are immutable'
        USING ERRCODE = 'restrict_violation';
    END IF;
    RETURN OLD;
  END IF;

  SELECT assessed_at INTO result_assessed FROM app.assessment_results WHERE id = NEW.result_id;
  IF result_assessed IS NOT NULL THEN
    RAISE EXCEPTION 'dimension rows of an assessed result are immutable'
      USING ERRCODE = 'restrict_violation';
  END IF;
  RETURN NEW;
END
$$;
--> statement-breakpoint

CREATE FUNCTION app.guard_asset_update() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.state = 'ready' THEN
    IF NEW.object_key IS DISTINCT FROM OLD.object_key
       OR NEW.kind IS DISTINCT FROM OLD.kind
       OR NEW.content_type IS DISTINCT FROM OLD.content_type
       OR NEW.byte_size IS DISTINCT FROM OLD.byte_size
       OR NEW.sha256 IS DISTINCT FROM OLD.sha256
       OR NEW.source_digest IS DISTINCT FROM OLD.source_digest
       OR NEW.ai_configuration_version_id IS DISTINCT FROM OLD.ai_configuration_version_id
       OR NEW.generation_metadata IS DISTINCT FROM OLD.generation_metadata THEN
      RAISE EXCEPTION 'ready asset content is immutable; create a new object instead'
        USING ERRCODE = 'restrict_violation';
    END IF;
  END IF;
  RETURN NEW;
END
$$;
--> statement-breakpoint

CREATE FUNCTION app.guard_invitation_update() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.token_hash IS DISTINCT FROM OLD.token_hash
     OR NEW.issued_by IS DISTINCT FROM OLD.issued_by
     OR NEW.email IS DISTINCT FROM OLD.email
     OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
    RAISE EXCEPTION 'invitation identity is immutable' USING ERRCODE = 'restrict_violation';
  END IF;
  IF OLD.accepted_at IS NOT NULL AND NEW.accepted_at IS DISTINCT FROM OLD.accepted_at THEN
    RAISE EXCEPTION 'invitation acceptance is final' USING ERRCODE = 'restrict_violation';
  END IF;
  IF OLD.revoked_at IS NOT NULL AND NEW.revoked_at IS DISTINCT FROM OLD.revoked_at THEN
    RAISE EXCEPTION 'invitation revocation is final' USING ERRCODE = 'restrict_violation';
  END IF;
  RETURN NEW;
END
$$;
--> statement-breakpoint

CREATE FUNCTION app.guard_activity_session_question() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  session_status text;
BEGIN
  IF TG_OP = 'INSERT' THEN
    SELECT interaction_status INTO session_status
      FROM app.practice_sessions WHERE id = NEW.session_id;
    IF FOUND AND session_status <> 'created' THEN
      RAISE EXCEPTION 'questions can only be selected before session activation'
        USING ERRCODE = 'check_violation';
    END IF;
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    IF NEW.session_id IS DISTINCT FROM OLD.session_id
       OR NEW.configuration_version_id IS DISTINCT FROM OLD.configuration_version_id
       OR NEW.question_id IS DISTINCT FROM OLD.question_id
       OR NEW.position IS DISTINCT FROM OLD.position THEN
      RAISE EXCEPTION 'selected question identity and position are immutable'
        USING ERRCODE = 'restrict_violation';
    END IF;
    RETURN NEW;
  END IF;

  SELECT interaction_status INTO session_status
    FROM app.practice_sessions WHERE id = OLD.session_id;
  IF FOUND AND session_status <> 'created' THEN
    RAISE EXCEPTION 'selected questions cannot be deleted after activation'
      USING ERRCODE = 'restrict_violation';
  END IF;
  RETURN OLD;
END
$$;
--> statement-breakpoint

CREATE FUNCTION app.guard_vocab_item_position() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  target integer;
BEGIN
  SELECT target_item_count INTO target
    FROM app.vocab_sessions WHERE session_id = NEW.session_id;
  IF FOUND AND NEW.position > target THEN
    RAISE EXCEPTION 'vocab item position exceeds the pinned target item count'
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END
$$;
--> statement-breakpoint

-- Exactly one matching activity subtype at seal, with a sealed compatible AI bundle.
CREATE FUNCTION app.check_activity_version_seal() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  conversation_count integer;
  spoken_count integer;
  vocab_count integer;
  eligible_count integer;
BEGIN
  IF NEW.sealed_at IS NULL THEN
    RETURN NEW;
  END IF;

  IF NEW.ai_configuration_version_id IS NULL OR NOT EXISTS (
    SELECT 1 FROM app.ai_configuration_versions
     WHERE id = NEW.ai_configuration_version_id
       AND sealed_at IS NOT NULL
       AND activity_type = NEW.activity_type
  ) THEN
    RAISE EXCEPTION 'sealed activity configuration requires a sealed matching AI configuration bundle'
      USING ERRCODE = 'check_violation';
  END IF;

  SELECT count(*) INTO conversation_count
    FROM app.conversation_configurations WHERE configuration_version_id = NEW.id;
  SELECT count(*) INTO spoken_count
    FROM app.spoken_activity_configurations WHERE configuration_version_id = NEW.id;
  SELECT count(*) INTO vocab_count
    FROM app.vocab_configurations WHERE configuration_version_id = NEW.id;

  IF NEW.activity_type = 'conversation'
     AND NOT (conversation_count = 1 AND spoken_count = 0 AND vocab_count = 0) THEN
    RAISE EXCEPTION 'conversation configuration requires exactly its matching subtype'
      USING ERRCODE = 'check_violation';
  ELSIF NEW.activity_type = 'activity'
     AND NOT (spoken_count = 1 AND conversation_count = 0 AND vocab_count = 0) THEN
    RAISE EXCEPTION 'activity configuration requires exactly its matching subtype'
      USING ERRCODE = 'check_violation';
  ELSIF NEW.activity_type = 'vocab_focus'
     AND NOT (vocab_count = 1 AND conversation_count = 0 AND spoken_count = 0) THEN
    RAISE EXCEPTION 'vocab configuration requires exactly its matching subtype'
      USING ERRCODE = 'check_violation';
  END IF;

  IF NEW.activity_type = 'activity' THEN
    SELECT count(*) INTO eligible_count
      FROM app.activity_questions q
      JOIN app.learning_assets a ON a.id = q.audio_asset_id
     WHERE q.configuration_version_id = NEW.id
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

-- Exactly one matching practice subtype per practice session at commit time.
CREATE FUNCTION app.check_practice_subtype() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  target_session uuid;
  session_type text;
  conversation_count integer;
  activity_count integer;
  vocab_count integer;
BEGIN
  target_session := COALESCE(
    (to_jsonb(NEW) ->> 'id')::uuid,
    (to_jsonb(OLD) ->> 'id')::uuid,
    (to_jsonb(NEW) ->> 'session_id')::uuid,
    (to_jsonb(OLD) ->> 'session_id')::uuid
  );

  SELECT activity_type INTO session_type
    FROM app.practice_sessions WHERE id = target_session;
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  SELECT count(*) INTO conversation_count
    FROM app.conversation_sessions WHERE session_id = target_session;
  SELECT count(*) INTO activity_count
    FROM app.activity_sessions WHERE session_id = target_session;
  SELECT count(*) INTO vocab_count
    FROM app.vocab_sessions WHERE session_id = target_session;

  IF session_type = 'conversation'
     AND NOT (conversation_count = 1 AND activity_count = 0 AND vocab_count = 0) THEN
    RAISE EXCEPTION 'practice session % requires exactly one matching conversation subtype', target_session
      USING ERRCODE = 'check_violation';
  ELSIF session_type = 'activity'
     AND NOT (activity_count = 1 AND conversation_count = 0 AND vocab_count = 0) THEN
    RAISE EXCEPTION 'practice session % requires exactly one matching activity subtype', target_session
      USING ERRCODE = 'check_violation';
  ELSIF session_type = 'vocab_focus'
     AND NOT (vocab_count = 1 AND conversation_count = 0 AND activity_count = 0) THEN
    RAISE EXCEPTION 'practice session % requires exactly one matching vocab subtype', target_session
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NULL;
END
$$;
--> statement-breakpoint

-- Blocks rubric criterion mutation once the rubric version is sealed.
CREATE FUNCTION app.guard_criterion_sealed() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  version_id uuid;
  parent_sealed timestamptz;
BEGIN
  IF TG_OP = 'DELETE' THEN
    version_id := OLD.rubric_version_id;
  ELSE
    version_id := NEW.rubric_version_id;
  END IF;

  SELECT sealed_at INTO parent_sealed
    FROM app.rubric_versions WHERE id = version_id;
  IF NOT FOUND THEN
    IF TG_OP = 'DELETE' THEN RETURN OLD; ELSE RETURN NEW; END IF;
  END IF;

  IF TG_OP = 'UPDATE' AND NEW.rubric_version_id IS DISTINCT FROM OLD.rubric_version_id THEN
    RAISE EXCEPTION 'rubric criterion version is immutable' USING ERRCODE = 'restrict_violation';
  END IF;

  IF parent_sealed IS NOT NULL THEN
    RAISE EXCEPTION 'rubric criterion belongs to a sealed rubric version'
      USING ERRCODE = 'restrict_violation';
  END IF;

  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END
$$;
--> statement-breakpoint

-- Session content closure: pinned versions must belong to one scenario/unit.
CREATE FUNCTION app.check_practice_session_closure() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  unit_id_value uuid;
  unit_sealed timestamptz;
  scenario_id_value uuid;
  scenario_sealed timestamptz;
  scenario_unit uuid;
  configuration_scenario uuid;
  configuration_sealed timestamptz;
  ai_sealed timestamptz;
BEGIN
  SELECT unit_id, sealed_at INTO unit_id_value, unit_sealed
    FROM app.learning_unit_versions WHERE id = NEW.unit_version_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'pinned unit version does not exist' USING ERRCODE = 'check_violation';
  END IF;

  SELECT scenario_id, sealed_at INTO scenario_id_value, scenario_sealed
    FROM app.scenario_versions WHERE id = NEW.scenario_version_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'pinned scenario version does not exist' USING ERRCODE = 'check_violation';
  END IF;

  SELECT unit_id INTO scenario_unit FROM app.scenarios WHERE id = scenario_id_value;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'pinned scenario identity does not exist' USING ERRCODE = 'check_violation';
  END IF;

  SELECT ac.scenario_id, acv.sealed_at
    INTO configuration_scenario, configuration_sealed
    FROM app.activity_configuration_versions acv
    JOIN app.activity_configurations ac ON ac.id = acv.configuration_id
   WHERE acv.id = NEW.activity_configuration_version_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'pinned activity configuration version does not exist'
      USING ERRCODE = 'check_violation';
  END IF;

  SELECT sealed_at INTO ai_sealed
    FROM app.ai_configuration_versions WHERE id = NEW.ai_configuration_version_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'pinned AI configuration version does not exist'
      USING ERRCODE = 'check_violation';
  END IF;

  IF unit_id_value IS DISTINCT FROM scenario_unit THEN
    RAISE EXCEPTION 'unit version and scenario version belong to different units'
      USING ERRCODE = 'check_violation';
  END IF;
  IF configuration_scenario IS DISTINCT FROM scenario_id_value THEN
    RAISE EXCEPTION 'activity configuration does not belong to the pinned scenario'
      USING ERRCODE = 'check_violation';
  END IF;
  IF unit_sealed IS NULL OR scenario_sealed IS NULL
     OR configuration_sealed IS NULL OR ai_sealed IS NULL THEN
    RAISE EXCEPTION 'practice session requires sealed pinned versions'
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END
$$;
--> statement-breakpoint

-- Triggers -------------------------------------------------------------------
CREATE TRIGGER learning_units_updated_at BEFORE UPDATE ON app.learning_units
  FOR EACH ROW EXECUTE FUNCTION app.set_updated_at();
--> statement-breakpoint
CREATE TRIGGER learning_units_guard BEFORE UPDATE ON app.learning_units
  FOR EACH ROW EXECUTE FUNCTION app.guard_unit_update();
--> statement-breakpoint
CREATE TRIGGER learning_unit_versions_sealed BEFORE UPDATE OR DELETE ON app.learning_unit_versions
  FOR EACH ROW EXECUTE FUNCTION app.guard_sealed('unit_id', 'version_no');
--> statement-breakpoint
CREATE TRIGGER learning_unit_versions_updated_at BEFORE UPDATE ON app.learning_unit_versions
  FOR EACH ROW EXECUTE FUNCTION app.set_updated_at();
--> statement-breakpoint
CREATE TRIGGER scenarios_updated_at BEFORE UPDATE ON app.scenarios
  FOR EACH ROW EXECUTE FUNCTION app.set_updated_at();
--> statement-breakpoint
CREATE TRIGGER scenarios_guard BEFORE UPDATE ON app.scenarios
  FOR EACH ROW EXECUTE FUNCTION app.guard_scenario_update();
--> statement-breakpoint
CREATE TRIGGER scenario_versions_sealed BEFORE UPDATE OR DELETE ON app.scenario_versions
  FOR EACH ROW EXECUTE FUNCTION app.guard_sealed('scenario_id', 'version_no');
--> statement-breakpoint
CREATE TRIGGER scenario_versions_updated_at BEFORE UPDATE ON app.scenario_versions
  FOR EACH ROW EXECUTE FUNCTION app.set_updated_at();
--> statement-breakpoint
CREATE TRIGGER learning_assets_updated_at BEFORE UPDATE ON app.learning_assets
  FOR EACH ROW EXECUTE FUNCTION app.set_updated_at();
--> statement-breakpoint
CREATE TRIGGER learning_assets_guard BEFORE UPDATE ON app.learning_assets
  FOR EACH ROW EXECUTE FUNCTION app.guard_asset_update();
--> statement-breakpoint
CREATE TRIGGER learning_asset_links_guard BEFORE INSERT OR UPDATE OR DELETE ON app.learning_asset_links
  FOR EACH ROW EXECUTE FUNCTION app.guard_asset_link_sealed();
--> statement-breakpoint
CREATE TRIGGER activity_configurations_updated_at BEFORE UPDATE ON app.activity_configurations
  FOR EACH ROW EXECUTE FUNCTION app.set_updated_at();
--> statement-breakpoint
CREATE TRIGGER activity_configurations_guard BEFORE UPDATE ON app.activity_configurations
  FOR EACH ROW EXECUTE FUNCTION app.guard_activity_configuration_update();
--> statement-breakpoint
CREATE TRIGGER activity_configuration_versions_sealed BEFORE UPDATE OR DELETE ON app.activity_configuration_versions
  FOR EACH ROW EXECUTE FUNCTION app.guard_sealed('configuration_id', 'version_no', 'activity_type');
--> statement-breakpoint
CREATE TRIGGER activity_configuration_versions_updated_at BEFORE UPDATE ON app.activity_configuration_versions
  FOR EACH ROW EXECUTE FUNCTION app.set_updated_at();
--> statement-breakpoint
CREATE CONSTRAINT TRIGGER activity_configuration_versions_seal_type
  AFTER INSERT OR UPDATE ON app.activity_configuration_versions
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION app.check_activity_version_seal();
--> statement-breakpoint
CREATE TRIGGER conversation_configurations_guard BEFORE INSERT OR UPDATE OR DELETE ON app.conversation_configurations
  FOR EACH ROW EXECUTE FUNCTION app.guard_subtype_sealed();
--> statement-breakpoint
CREATE TRIGGER spoken_activity_configurations_guard BEFORE INSERT OR UPDATE OR DELETE ON app.spoken_activity_configurations
  FOR EACH ROW EXECUTE FUNCTION app.guard_subtype_sealed();
--> statement-breakpoint
CREATE TRIGGER vocab_configurations_guard BEFORE INSERT OR UPDATE OR DELETE ON app.vocab_configurations
  FOR EACH ROW EXECUTE FUNCTION app.guard_subtype_sealed();
--> statement-breakpoint
CREATE TRIGGER activity_questions_guard BEFORE INSERT OR UPDATE OR DELETE ON app.activity_questions
  FOR EACH ROW EXECUTE FUNCTION app.guard_config_child_sealed();
--> statement-breakpoint
CREATE TRIGGER vocab_references_guard BEFORE INSERT OR UPDATE OR DELETE ON app.vocab_references
  FOR EACH ROW EXECUTE FUNCTION app.guard_config_child_sealed();
--> statement-breakpoint
CREATE TRIGGER rubric_versions_sealed BEFORE UPDATE OR DELETE ON app.rubric_versions
  FOR EACH ROW EXECUTE FUNCTION app.guard_sealed('activity_type', 'rubric_key', 'version_no');
--> statement-breakpoint
CREATE TRIGGER rubric_criteria_guard BEFORE INSERT OR UPDATE OR DELETE ON app.rubric_criteria
  FOR EACH ROW EXECUTE FUNCTION app.guard_criterion_sealed();
--> statement-breakpoint
CREATE TRIGGER ai_configuration_versions_sealed BEFORE UPDATE OR DELETE ON app.ai_configuration_versions
  FOR EACH ROW EXECUTE FUNCTION app.guard_sealed('activity_type', 'configuration_key', 'version_no');
--> statement-breakpoint
CREATE TRIGGER practice_sessions_updated_at BEFORE UPDATE ON app.practice_sessions
  FOR EACH ROW EXECUTE FUNCTION app.set_updated_at();
--> statement-breakpoint
CREATE TRIGGER practice_sessions_guard BEFORE UPDATE ON app.practice_sessions
  FOR EACH ROW EXECUTE FUNCTION app.guard_practice_session_update();
--> statement-breakpoint
CREATE TRIGGER practice_sessions_progress BEFORE UPDATE OF interaction_status ON app.practice_sessions
  FOR EACH ROW EXECUTE FUNCTION app.guard_activity_progress();
--> statement-breakpoint
CREATE TRIGGER practice_sessions_closure BEFORE INSERT ON app.practice_sessions
  FOR EACH ROW EXECUTE FUNCTION app.check_practice_session_closure();
--> statement-breakpoint
CREATE CONSTRAINT TRIGGER practice_sessions_subtype
  AFTER INSERT OR UPDATE ON app.practice_sessions
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION app.check_practice_subtype();
--> statement-breakpoint
CREATE CONSTRAINT TRIGGER conversation_sessions_subtype
  AFTER INSERT OR UPDATE OR DELETE ON app.conversation_sessions
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION app.check_practice_subtype();
--> statement-breakpoint
CREATE CONSTRAINT TRIGGER activity_sessions_subtype
  AFTER INSERT OR UPDATE OR DELETE ON app.activity_sessions
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION app.check_practice_subtype();
--> statement-breakpoint
CREATE CONSTRAINT TRIGGER vocab_sessions_subtype
  AFTER INSERT OR UPDATE OR DELETE ON app.vocab_sessions
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION app.check_practice_subtype();
--> statement-breakpoint
CREATE TRIGGER activity_session_questions_guard BEFORE INSERT OR UPDATE OR DELETE ON app.activity_session_questions
  FOR EACH ROW EXECUTE FUNCTION app.guard_activity_session_question();
--> statement-breakpoint
CREATE TRIGGER activity_answers_updated_at BEFORE UPDATE ON app.activity_answers
  FOR EACH ROW EXECUTE FUNCTION app.set_updated_at();
--> statement-breakpoint
CREATE TRIGGER vocab_session_items_updated_at BEFORE UPDATE ON app.vocab_session_items
  FOR EACH ROW EXECUTE FUNCTION app.set_updated_at();
--> statement-breakpoint
CREATE TRIGGER vocab_session_items_position BEFORE INSERT OR UPDATE ON app.vocab_session_items
  FOR EACH ROW EXECUTE FUNCTION app.guard_vocab_item_position();
--> statement-breakpoint
CREATE TRIGGER vocab_item_attempts_updated_at BEFORE UPDATE ON app.vocab_item_attempts
  FOR EACH ROW EXECUTE FUNCTION app.set_updated_at();
--> statement-breakpoint
CREATE TRIGGER assessment_results_updated_at BEFORE UPDATE ON app.assessment_results
  FOR EACH ROW EXECUTE FUNCTION app.set_updated_at();
--> statement-breakpoint
CREATE TRIGGER assessment_results_guard BEFORE UPDATE OR DELETE ON app.assessment_results
  FOR EACH ROW EXECUTE FUNCTION app.guard_assessment_result();
--> statement-breakpoint
CREATE TRIGGER assessment_dimension_results_guard BEFORE UPDATE OR DELETE ON app.assessment_dimension_results
  FOR EACH ROW EXECUTE FUNCTION app.guard_dimension_result();
--> statement-breakpoint
CREATE TRIGGER ai_usage_records_updated_at BEFORE UPDATE ON app.ai_usage_records
  FOR EACH ROW EXECUTE FUNCTION app.set_updated_at();
--> statement-breakpoint
CREATE TRIGGER temporary_evidence_refs_updated_at BEFORE UPDATE ON app.temporary_evidence_refs
  FOR EACH ROW EXECUTE FUNCTION app.set_updated_at();
--> statement-breakpoint
CREATE TRIGGER user_profiles_updated_at BEFORE UPDATE ON app.user_profiles
  FOR EACH ROW EXECUTE FUNCTION app.set_updated_at();
--> statement-breakpoint
CREATE TRIGGER lecturer_invitations_guard BEFORE UPDATE ON app.lecturer_invitations
  FOR EACH ROW EXECUTE FUNCTION app.guard_invitation_update();
