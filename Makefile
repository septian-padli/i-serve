# Local full database seeding is strictly scoped to the loopback Compose DB and
# Garage bucket. Full seed uses mock AI modes and the supplied dummy WAV only.
# `db-reset` confirms before dropping schemas and runs audio/storage preflight
# before the destructive step. It never deletes Docker volumes or purges a bucket.
# `db-reset:staging` remains the separate staging-only workflow.

SHELL := /bin/sh
.DEFAULT_GOAL := help

LOCAL_MOCK_ENV := AI_PROVIDER_MODE=mock AI_LIVE_MODE=mock AI_EVALUATOR_MODE=mock AI_SPEECH_MODE=mock AI_TTS_MODE=mock

.PHONY: help db-reset db-reset\:staging db-migrate db-seed db-seed-full db-seed-accounts db-seed-account db-seed-config db-seed-content db-seed-audio db-seed-banners db-seed-practice db-seed-assessments db-seed-statistics db-seed-operations db-seed-verify db-seed-summary garage-up garage-verify

help: ## Show available database targets
	@grep -E '^[a-zA-Z_-]+:.*?## ' $(MAKEFILE_LIST) | \
		awk 'BEGIN {FS = ":.*?## "}; {printf "  %-20s %s\n", $$1, $$2}'

db-reset: ## Reset, migrate, fully seed and verify the local dataset (destructive)
	@if [ "$$FORCE" != "1" ]; then \
		printf 'Drop app, drizzle and pgboss schemas in local development? Type "yes" to continue: '; \
		read answer; \
		if [ "$$answer" != "yes" ]; then echo 'Aborted.'; exit 1; fi; \
	fi
	$(MAKE) garage-up
	docker compose up -d --wait postgres-dev
	$(LOCAL_MOCK_ENV) bun run db:preflight
	bun scripts/database/reset.ts
	$(MAKE) db-seed-full
	$(MAKE) db-seed-verify
	$(MAKE) db-seed-summary
	@echo 'Done: local database reset, fully seeded and verified.'

db-reset\:staging: ## Reset the public staging demo database over SSH (destructive; FORCE=1, BACKUP=1 optional)
	@deploy/scripts/db-reset-staging.sh

db-migrate: ## Apply committed Drizzle migrations
	bun run db:migrate

db-seed: db-seed-content ## Seed basic development content (preserves the legacy draft seed)

db-seed-full: ## Seed the complete local QA dataset without resetting
	$(LOCAL_MOCK_ENV) bun run db:seed:full

db-seed-accounts: ## Seed all 3 Lecturers and 25 local Student fixtures
	bun run db:seed:accounts --dev

db-seed-account: db-seed-accounts ## Alias for db-seed-accounts

db-seed-config: ## Ensure local synthetic rubric and AI configuration versions
	bun run db:seed:config

db-seed-content: ## Seed Unit 2 and Unit 5 using legacy draft content behavior
	bun run db:seed:content

db-seed-audio: garage-up ## Persist per-question and vocabulary dummy audio to Garage
	$(LOCAL_MOCK_ENV) bun run db:seed:audio

db-seed-banners: garage-up ## Seed the three dashboard banners and images
	bun run db:seed:banners:local

db-seed-practice: ## Seed deterministic synthetic practice history
	$(LOCAL_MOCK_ENV) bun run db:seed:practice

db-seed-assessments: ## Seed supported synthetic assessment results
	$(LOCAL_MOCK_ENV) bun run db:seed:assessments

db-seed-statistics: ## Recompute all six persisted statistics aggregates
	bun run db:seed:statistics

db-seed-operations: ## Seed explicitly synthetic local operations examples
	bun run db:seed:operations

db-seed-verify: ## Read-only validation of full seed database and Garage assets
	$(LOCAL_MOCK_ENV) bun run db:seed:verify

db-seed-summary: ## Print dataset and dynamically discovered table coverage counts
	bun run db:seed:summary

garage-up: ## Start local Garage; native flags create layout, key and bucket
	docker compose up -d --wait garage-dev
	sh deploy/local/garage-bootstrap.sh

garage-verify: ## Verify local Garage health and bucket access (no changes)
	sh deploy/local/garage-bootstrap.sh
