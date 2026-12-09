-- Practice subtype rows share their parent practice_sessions id as primary key.
-- Moving one to another session would silently orphan the source session, so the
-- parent identity is immutable.
CREATE FUNCTION app.guard_subtype_session_identity() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.session_id IS DISTINCT FROM OLD.session_id THEN
    RAISE EXCEPTION 'practice subtype cannot move between practice sessions'
      USING ERRCODE = 'restrict_violation';
  END IF;
  RETURN NEW;
END
$$;
--> statement-breakpoint
CREATE TRIGGER conversation_sessions_identity
  BEFORE UPDATE OF session_id ON app.conversation_sessions
  FOR EACH ROW EXECUTE FUNCTION app.guard_subtype_session_identity();
--> statement-breakpoint
CREATE TRIGGER activity_sessions_identity
  BEFORE UPDATE OF session_id ON app.activity_sessions
  FOR EACH ROW EXECUTE FUNCTION app.guard_subtype_session_identity();
--> statement-breakpoint
CREATE TRIGGER vocab_sessions_identity
  BEFORE UPDATE OF session_id ON app.vocab_sessions
  FOR EACH ROW EXECUTE FUNCTION app.guard_subtype_session_identity();
