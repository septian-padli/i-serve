ALTER TABLE "app"."lecturer_invitations" ADD CONSTRAINT "lecturer_invitations_pending_slot_chk" CHECK (NOT "app"."lecturer_invitations"."pending_slot"
        OR ("app"."lecturer_invitations"."accepted_at" IS NULL
          AND "app"."lecturer_invitations"."revoked_at" IS NULL
          AND "app"."lecturer_invitations"."delivery_state" = 'delivered'));