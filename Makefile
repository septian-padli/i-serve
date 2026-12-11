# Local development database helpers.
#
# The destructive `db-reset` target is loopback-only, refuses test-named and
# production targets in scripts/database/reset.ts, and asks for confirmation
# unless FORCE=1 is set. It never touches the Docker volume or container.
#
#   make db-reset           # drop schemas, migrate, seed content and accounts
#   FORCE=1 make db-reset   # same, without the confirmation prompt

SHELL := /bin/sh
.DEFAULT_GOAL := help

.PHONY: help db-reset db-migrate db-seed db-seed-accounts

help: ## Show available database targets
	@grep -E '^[a-zA-Z_-]+:.*?## ' $(MAKEFILE_LIST) | \
		awk 'BEGIN {FS = ":.*?## "}; {printf "  %-20s %s\n", $$1, $$2}'

db-reset: ## Reset local dev database, then migrate and seed (destructive)
	@if [ "$$FORCE" != "1" ]; then \
		printf 'DROP app, drizzle and pgboss schemas in the local development database? Type "yes" to continue: '; \
		read answer; \
		if [ "$$answer" != "yes" ]; then echo 'Aborted.'; exit 1; fi; \
	fi
	bun scripts/database/reset.ts
	bun run db:seed --dev
	bun run db:seed:accounts --dev
	@echo 'Done: database reset, migrated and seeded.'

db-migrate: ## Apply committed Drizzle migrations
	bun run db:migrate

db-seed: ## Seed development content (idempotent by Unit slug)
	bun run db:seed --dev

db-seed-accounts: ## Seed synthetic local accounts (dosen@ / mahasiswa@)
	bun run db:seed:accounts --dev
