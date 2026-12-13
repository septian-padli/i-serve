# Local development database helpers.
#
# The destructive `db-reset` target is loopback-only, refuses test-named and
# production targets in scripts/database/reset.ts, and asks for confirmation
# unless FORCE=1 is set. It never removes Docker volumes; banner seeding starts
# the local Garage container and uploads the three seed images.
#
#   make db-reset           # drop schemas, migrate, seed content and accounts
#   FORCE=1 make db-reset   # same, without the confirmation prompt
#
# `db-reset:staging` resets the public VPS staging demo over SSH. The machine
# checks are unchanged (host, Compose project, database target), the command
# asks once unless FORCE=1, seeds the same synthetic accounts as local, and
# keeps no dump unless BACKUP=1.

SHELL := /bin/sh
.DEFAULT_GOAL := help

.PHONY: help db-reset db-reset\:staging db-migrate db-seed db-seed-accounts db-seed-banners garage-up garage-verify

help: ## Show available database targets
	@grep -E '^[a-zA-Z_-]+:.*?## ' $(MAKEFILE_LIST) | \
		awk 'BEGIN {FS = ":.*?## "}; {printf "  %-20s %s\n", $$1, $$2}'

db-reset: ## Reset local dev database, migrate, seed content/accounts and banners (destructive)
	@if [ "$$FORCE" != "1" ]; then \
		printf 'DROP app, drizzle and pgboss schemas in the local development database? Type "yes" to continue: '; \
		read answer; \
		if [ "$$answer" != "yes" ]; then echo 'Aborted.'; exit 1; fi; \
	fi
	bun scripts/database/reset.ts
	bun run db:seed --dev
	bun run db:seed:accounts --dev
	$(MAKE) db-seed-banners
	@echo 'Done: database reset, migrated, content/accounts seeded, banners uploaded to Garage.'

db-reset\:staging: ## Reset the public staging demo database over SSH (destructive; FORCE=1, BACKUP=1 optional)
	@deploy/scripts/db-reset-staging.sh

db-migrate: ## Apply committed Drizzle migrations
	bun run db:migrate

db-seed: ## Seed development content (idempotent by Unit slug)
	bun run db:seed --dev

db-seed-accounts: ## Seed synthetic local accounts (dosen@ / mahasiswa@)
	bun run db:seed:accounts --dev

db-seed-banners: garage-up ## Seed the three development banners and upload them to Garage
	ASSET_STORAGE_DRIVER=s3 bun run db:seed:banners --dev

garage-up: ## Start local Garage; native flags create layout, key and bucket
	docker compose up -d --wait garage-dev
	sh deploy/local/garage-bootstrap.sh

garage-verify: ## Verify local Garage health and bucket access (no changes)
	sh deploy/local/garage-bootstrap.sh
