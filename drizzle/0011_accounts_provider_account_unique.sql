DO $$ BEGIN IF EXISTS (SELECT 1 FROM "app"."accounts" GROUP BY "providerId", "accountId" HAVING count(*) > 1) THEN RAISE EXCEPTION 'accounts(providerId, accountId) duplicates must be resolved before migration 0011'; END IF; END $$;--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "accounts_provider_account_key" ON "app"."accounts" USING btree ("providerId","accountId");
