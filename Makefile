# Local full database seeding is strictly scoped to the loopback Compose DB and
# Garage bucket. Full seed uses mock AI modes and the supplied dummy WAV only.
# `db-reset` confirms before dropping schemas and runs audio/storage preflight
# before the destructive step. It never deletes Docker volumes or purges a bucket.
# `db-reset:staging` remains the separate staging-only workflow.

SHELL := /bin/sh
.DEFAULT_GOAL := help

LOCAL_MOCK_ENV := AI_PROVIDER_MODE=mock AI_LIVE_MODE=mock AI_EVALUATOR_MODE=mock AI_SPEECH_MODE=mock AI_TTS_MODE=mock
SEED_ARGS ?=

TAILSCALE_BIN ?= $(shell command -v tailscale 2>/dev/null || echo /Applications/Tailscale.app/Contents/MacOS/Tailscale)

# Recursive (=) on purpose: resolved only when a Tailscale target uses it.
TS_HOST ?= $(shell "$(TAILSCALE_BIN)" status --json 2>/dev/null | bun -e 'let s="";process.stdin.on("data",(d)=>s+=d).on("end",()=>{try{const j=JSON.parse(s);process.stdout.write((j.Self?.DNSName||"").replace(/\.$$/,""))}catch{}})')

.PHONY: help dev dev\:net db-reset db-reset\:staging db-migrate db-seed db-seed-full db-seed-accounts db-seed-account db-seed-config db-seed-content db-seed-audio db-seed-banners db-seed-legal db-seed-practice db-seed-assessments db-seed-statistics db-seed-operations db-seed-verify db-seed-summary seed-mock seed-mock-execute seed-live seed-live-execute staging-init-plan staging-init staging-reset-plan staging-reset statistics-recompute garage-up garage-verify

help: ## Show available targets
	@grep -E '^[a-zA-Z_\\:-]+:.*?## ' $(MAKEFILE_LIST) | \
		awk 'BEGIN {FS = "[[:space:]]+##[[:space:]]+"}; {match($$1, /^[a-zA-Z_-]+(\\:[a-zA-Z_-]+)?/); name = substr($$1, RSTART, RLENGTH); gsub(/\\/, "", name); printf "  %-20s %s\n", name, $$2}'

dev: ## Run web, realtime and worker in one terminal (localhost origin)
	@scripts/runtime/dev-stack.sh

dev\:net: ## Run the dev stack over this machine's Tailscale Serve origin
	@bin="$(TAILSCALE_BIN)"; \
	host="$(TS_HOST)"; \
	if [ ! -x "$$bin" ]; then \
		echo 'Tailscale CLI not found. Use "make dev" for localhost, or install Tailscale.' >&2; \
		exit 1; \
	fi; \
	if ! "$$bin" status >/dev/null 2>&1; then \
		echo 'Tailscale is not running or not connected. Run "tailscale up" first.' >&2; \
		exit 1; \
	fi; \
	if [ -z "$$host" ]; then \
		echo 'Could not resolve the Tailscale DNS name for this machine. Enable MagicDNS or pass TS_HOST=...' >&2; \
		exit 1; \
	fi; \
	if ! "$$bin" serve status 2>/dev/null | grep -q '127.0.0.1:3002'; then \
		echo 'Tailscale Serve is not exposing the web dev server on :443.' >&2; \
		echo 'Run: tailscale serve --bg --https=443 http://127.0.0.1:3002' >&2; \
		exit 1; \
	fi; \
	if ! "$$bin" serve status 2>/dev/null | grep -q '127.0.0.1:3003'; then \
		echo 'Tailscale Serve is not exposing the realtime gateway on :8443.' >&2; \
		echo 'Run: tailscale serve --bg --https=8443 http://127.0.0.1:3003' >&2; \
		exit 1; \
	fi; \
	$(MAKE) dev \
		BETTER_AUTH_URL="https://$$host" \
		REALTIME_PUBLIC_URL="https://$$host:8443" \
		REALTIME_ALLOWED_ORIGINS="https://$$host"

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

db-reset\:staging: ## Guarded staging reset over SSH (destructive; STAGING_RESET_AUTHORIZED=1, backup+drill required)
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
db-seed-legal: ## Seed the bilingual default legal documents
	$(LOCAL_MOCK_ENV) bun run db:seed:legal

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
seed-mock: ## Preview the mock seed profile without writing DB or bucket
	$(LOCAL_MOCK_ENV) bun run seed:mock
seed-mock-execute: ## Execute the mock seed profile on local loopback Compose targets
	$(LOCAL_MOCK_ENV) bun run seed:mock:execute
seed-live: ## Preview the live seed profile without writing DB or bucket (SEED_ARGS)
	bun run seed:live $(SEED_ARGS)
seed-live-execute: ## Execute the live seed profile (SEED_ARGS="--bootstrap-lecturer" when needed)
	bun run seed:live:execute $(SEED_ARGS)
staging-init-plan: ## Preview guarded staging live initialization (read-only)
	bun scripts/database/staging-init.ts --plan
staging-init: ## Execute guarded staging initialization (FINGERPRINT=<24hex from plan>)
	@if [ -z "$(FINGERPRINT)" ]; then echo 'FINGERPRINT=<24hex from staging-init-plan> is required' >&2; exit 1; fi
	bun scripts/database/staging-init.ts --execute --confirm-fingerprint "$(FINGERPRINT)"
staging-reset-plan: ## Preview guarded destructive staging reset (read-only; requires reset env prerequisites)
	bun scripts/database/staging-reset.ts --plan
staging-reset: ## Execute guarded destructive staging reset (FINGERPRINT=<24hex from plan>)
	@if [ -z "$(FINGERPRINT)" ]; then echo 'FINGERPRINT=<24hex from staging-reset-plan> is required' >&2; exit 1; fi
	bun scripts/database/staging-reset.ts --execute --confirm-fingerprint "$(FINGERPRINT)"
statistics-recompute: ## Recompute persisted student statistics (STATS_ARGS="--all-terminal --staging --dry-run")
	bun scripts/database/recompute-statistics.ts $(STATS_ARGS)

garage-up: ## Start local Garage; native flags create layout, key and bucket
	docker compose up -d --wait garage-dev
	sh deploy/local/garage-bootstrap.sh

garage-verify: ## Verify local Garage health and bucket access (no changes)
	sh deploy/local/garage-bootstrap.sh
