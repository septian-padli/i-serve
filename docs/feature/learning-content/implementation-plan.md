# M02 Learning Content & Scenario Management — Implementation Plan

> Version: 1.0 | Baseline: 2026-12-11 | Codename: `i-serve` | Module: M02 Learning Content & Scenario Management
> Authoritative specs: `docs/REQUIREMENTS.md` (`FR-201`–`FR-209`), `docs/DATABASE.md`, `drizzle/0001_guards.sql`, `docs/api-spec.yaml`, `docs/contracts/paths/{learning,content,configuration,assets}.yaml`

---

## 1. Goal & Scope

Deliver **M02 (Learning Content & Scenario Management)** end-to-end across backend and frontend:

1. **Contract-First DTOs:** Canonical Zod schemas mirroring every M02 schema under `docs/contracts/schemas/learning/` and `OffsetMeta`, registered and differential-tested against Ajv 2020.
2. **Infrastructure Ports (`OPEN` `O-11` isolation):** `AssetStoragePort` (`LocalMockAssetStorage`) and `TtsGeneratorPort` (`MockTtsGenerator`) enabling upload, TTS generation, lecturer review, and `activity` publication (`FR-207`) end-to-end without waiting for Cloudflare R2 or Gemini TTS credentials.
3. **Database-Backed REST APIs:**
   - Student learning catalog (`/api/v1/learning/units*`) serving only published, available units/scenarios with private fields redacted.
   - Lecturer unit/scenario lifecycle (`/api/v1/units*`) supporting draft creation, auto-forking drafts from sealed versions, readiness evaluation, publish/unpublish, draft discard, and deletion respecting `drizzle/0001_guards.sql`.
   - Lecturer activity configurations, question bank, and vocab references (`/api/v1/units/.../activities/**`), defaulting to a seeded sealed synthetic `ai_configuration_version` when `aiConfigurationVersionId` is omitted prior to `O-11` approval.
   - Media asset management (`/api/v1/assets/**`) supporting upload reservation, verification, review approval, authorized access URLs, and deletion.
4. **Frontend UI Wiring:** Connect all M02 Student (`/app/learning/**`) and Lecturer (`/admin/learning/**`) pages to the database-backed REST APIs, replacing synthetic prototype content state for M02.
5. **Governance & Documentation:** Record the `implementation-plan.md` + `post-execution.md` practice in `AGENTS.md` and emit `docs/feature/learning-content/post-execution.md` upon completion.

---

## 2. Staged Execution Plan

- **Phase 0:** Update `AGENTS.md`, write this plan, implement all M02 Zod DTOs (`learning.ts`, `content.ts`, `configuration.ts`, `assets.ts`), update `registry.ts`/`index.ts`, add parity cases, and verify `contracts:check`, `contracts:fixtures`, and `contracts:parity`.
- **Phase 1:** Implement `AssetStoragePort`/`LocalMockAssetStorage`, `TtsGeneratorPort`/`MockTtsGenerator`, shared M02 HTTP/ETag helpers (`http.ts`, `etag.ts`), `resolveOrEnsureSyntheticAiConfig`, and `rich-text.ts` asset-link synchronization.
- **Phase 2:** Implement Student catalog (`student-catalog.ts`), readiness evaluator (`readiness.ts`), Unit/Scenario services, Activity Config/Question Bank/Vocab Reference services, Asset service, and all Next.js App Router handlers under `/api/v1/learning/**`, `/api/v1/units/**`, and `/api/v1/assets/**`.
- **Phase 3:** Implement typed M02 API client (`api-client.ts`), wire Student and Lecturer M02 views, and update affected UI unit tests.
- **Phase 4:** Add comprehensive PostgreSQL integration tests under `tests/learning-content/`, run full verification (`contracts`, `learning-content`, `auth`, `conversation`, UI tests, `typecheck`, `lint`, `build`), and write `docs/feature/learning-content/post-execution.md`.

---

## 3. Remaining Open Gates (`OPEN` / Unchanged)

- `O-01`, `O-02`: Researcher-approved initial units, scenarios, question banks, and vocab pools.
- `O-11`: Real Cloudflare R2 storage and live Gemini TTS model/SDK binding.
- `O-12`: Final researcher approval of asset handling policies and feedback language.
