# Staging End-to-End Verification Runbook (`https://dev.i-serve.web.id`)

> Target Environment: Staging (`https://dev.i-serve.web.id`) | Branch: `staging`
> Audience: Human QA Engineers & Autonomous AI Agents (Browser / HTTP / CLI)
> Scope: Health & Public Smoke (**Suite A**), M01 Auth & RBAC (**Suite B**), M02 Learning Content & Scenario Lifecycle (**Suite C**), M03 Conversation Session & Result Boundaries (**Suite D**), and Execution Protocol (**Suite E**).

---

## 0. Prerequisites, Open Gates & Naming Conventions

1. **Test Accounts (Provisioned via Staging Environment / Registration):**
   - **Student Account:** Register a fresh synthetic account via `/register` or `POST /api/auth/sign-up/email` (e.g. `e2e.student.<suffix>@example.test`). Never reuse a privileged email.
   - **Lecturer Account:** Obtain staging lecturer credentials from environment operator (public self-registration NEVER grants `lecturer` role).
2. **Unique Slug & Key Convention:**
   - Append a run-unique suffix `<run_id>` (e.g. lowercase timestamp/hex like `m9k2p1`) to all created unit slugs (`e2e-unit-<run_id>`), scenario slugs (`e2e-scen-<run_id>`), and `Idempotency-Key` headers (`e2e-<step>-<run_id>`).
   - Prefix created titles with `[E2E SYNTHETIC]` so QA artifacts are identifiable and cleaned up at the end of the run.
3. **Explicit Open Gates in Staging (Expected Current Behavior):**
   - **O-01 / O-02 (Academic Rubric & AI Config Sealing):** Publishing M02 activities without an explicit `aiConfigurationVersionId` deterministically binds a sealed synthetic configuration (`synthetic = true`).
   - **O-11 (Mock Media Storage & Mock TTS):** Uploaded image assets and generated WAV audio use `LocalMockAssetStorage` / `MockTtsGenerator` in memory on the staging container; mock files reset if the container restarts.
   - **O-12 (Research Privacy):** Student voice recording persistence and live transcript persistence remain disabled (`synthetic: true` privacy gate applies to session creation).

---

## 1. Suite A — Health & Public Smoke

| ID       | Check / Action               | Route / Request                                                                 | Expected Result (Human UI & Agent Assertion)                                    |
| -------- | ---------------------------- | ------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| **A-01** | Liveness probe               | `GET https://dev.i-serve.web.id/api/health`                                     | HTTP `200`, JSON indicates live status                                          |
| **A-02** | Readiness probe              | `GET https://dev.i-serve.web.id/api/health/ready`                               | HTTP `200`, PostgreSQL readiness verified                                       |
| **A-03** | Public landing & auth pages  | Open `/`, `/login`, `/register` in browser                                      | Pages render HTTP `200` with zero uncaught console errors or hydration failures |
| **A-04** | Unauthenticated API boundary | `GET /api/v1/me`, `GET /api/v1/units`, `GET /api/v1/learning/units` (no cookie) | HTTP `401` RFC 9457 `application/problem+json`                                  |

---

## 2. Suite B — M01 Auth, RBAC & Session Boundaries

| ID       | Check / Action                         | Method & Target / UI Step                                                                                                      | Expected Result                                                                                                                                         |
| -------- | -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **B-01** | Student public registration            | Submit `/register` (or `POST /api/auth/sign-up/email` with `{ email, password, name }`, optionally forging `role: "lecturer"`) | HTTP `200`; `GET /api/v1/me` returns `role: "student"`, `status: "active"` (forged lecturer role is ignored)                                            |
| **B-02** | Canonical profile headers              | `GET /api/v1/me` with Student cookie                                                                                           | HTTP `200`, `Cache-Control: no-store`, strong quoted `ETag` present                                                                                     |
| **B-03** | Student blocked from Lecturer surfaces | Navigate to `/admin/learning` in UI; call `GET /api/v1/units` with Student cookie                                              | UI redirects/denies access; `GET /api/v1/units` returns HTTP `403`                                                                                      |
| **B-04** | Lecturer login & boundary              | Sign in at `/login` as Lecturer; call `GET /api/v1/learning/units` with Lecturer cookie; visit `/admin/learning`               | `/admin/learning` loads; Lecturer API `GET /api/v1/units` returns HTTP `200`; Student-only `GET /api/v1/learning/units` returns HTTP `403` for Lecturer |
| **B-05** | Logout invalidation                    | Trigger sign-out; reuse old session cookie on `GET /api/v1/me`                                                                 | HTTP `401` after session invalidation                                                                                                                   |

---

## 3. Suite C — M02 Learning Content & Scenario Lifecycle

> **Headers Note:** All mutating requests (`POST`, `PUT`, `PATCH`, `DELETE`) require `Origin: https://dev.i-serve.web.id` and `Content-Type: application/json` (when JSON body present). Capture the returned quoted `ETag` header after every write and pass it back in `If-Match`.

### C.1 Unit Creation, ETag Concurrency & Publish

1. **C-01 (Create Draft Unit without Objectives):**
   - **UI:** Go to `/admin/learning/create`, submit slug `e2e-unit-<run_id>`, title `[E2E SYNTHETIC] Front Desk Welcome`, empty objectives.
   - **API:** `POST /api/v1/units` with `{ "slug": "e2e-unit-<run_id>", "title": "[E2E SYNTHETIC] Front Desk Welcome", "summary": "Greeting guests.", "objectives": [], "materials": { "type": "doc", "content": [{ "type": "paragraph", "content": [{ "type": "text", "text": "Warm greeting protocol." }] }] } }`.
   - **Assert:** HTTP `201`, `status: "draft"`, `slugLocked: false`, `ETag` header returned.
2. **C-02 (Duplicate Slug Guard):**
   - **API:** Repeat `POST /api/v1/units` with the same `slug`.
   - **Assert:** HTTP `409` (`SLUG_CONFLICT`).
3. **C-03 (Readiness Gate Fails Without Objectives):**
   - **API / UI:** `GET /api/v1/units/e2e-unit-<run_id>/readiness`.
   - **Assert:** HTTP `200`, `ready: false`.
4. **C-04 (Optimistic Concurrency Preconditions):**
   - **API:** `PATCH /api/v1/units/e2e-unit-<run_id>` without `If-Match` -> assert HTTP `428`. Repeat with `If-Match: "stale"` -> assert HTTP `412` (`code: "STALE_VERSION"`).
5. **C-05 (Update Objectives & Publish Unit):**
   - **API:** `PATCH /api/v1/units/e2e-unit-<run_id>` with valid `If-Match` adding `"objectives": [{ "key": "greet", "text": "Greet guest within 5 seconds." }]` -> HTTP `200` (capture updated `ETag`).
   - **API / UI:** `POST /api/v1/units/e2e-unit-<run_id>/publish` with latest `If-Match`.
   - **Assert:** HTTP `200`, `status: "published"`, `slugLocked: true`, `published.version: 1`, `draft: null`. Subsequent `PATCH` attempting to rename `slug` returns HTTP `409`.

### C.2 Asset Upload, Review Gate & Material Linking

6. **C-06 (Reserve, Mock Upload, Complete & Access Guard):**
   - **API:** Prepare a minimal 8-byte PNG header buffer, compute lowercase hex SHA-256 (`sha256`), and `POST /api/v1/assets/uploads` with `{ "kind": "image", "contentType": "image/png", "byteSize": "8", "sha256": "<hex>" }` -> assert HTTP `201`, capture `asset.assetId` and `uploadUrl`.
   - **API:** `PUT <uploadUrl>` with `Content-Type: image/png` and the 8 bytes -> assert HTTP `204`.
   - **API:** `POST /api/v1/assets/{assetId}/complete` with `Idempotency-Key: e2e-complete-<run_id>` -> assert HTTP `200`, `state: "ready"`, capture asset `ETag`.
   - **API (Unlinked Security Check):** As Student, `GET /api/v1/assets/{assetId}/access` -> assert HTTP `403`.
7. **C-07 (Link Asset & Delete Guard):**
   - **API / UI:** `PATCH /api/v1/units/e2e-unit-<run_id>` adding `{ "type": "image", "attrs": { "assetId": "<assetId>", "alt": "Lobby" } }` to `materials.content` (auto-forks Unit v2 draft) and `POST .../publish` v2 -> HTTP `200`.
   - **API:** As Lecturer, `DELETE /api/v1/assets/{assetId}` with asset `If-Match` -> assert HTTP `409` (cannot delete referenced asset).
   - **API:** As Student, `GET /api/v1/assets/{assetId}/access` -> assert HTTP `200` (`contentType: "image/png"`), and fetching returned access URL succeeds.

### C.3 Scenario, Activity Configs, FR-207 Question Bank & Vocab Focus

8. **C-08 (Create & Publish Scenario):**
   - **UI:** `/admin/learning/e2e-unit-<run_id>/scenarios/create` or `POST /api/v1/units/e2e-unit-<run_id>/scenarios` with `{ "slug": "e2e-scen-<run_id>", "title": "[E2E SYNTHETIC] Check-In Desk", "summary": "Guest check-in dialogue.", "objectives": [{ "key": "verify", "text": "Verify reservation details." }], "context": { "publicContext": { "setting": "Hotel lobby", "studentRole": "Receptionist" }, "facts": [], "notes": null }, "materials": null }` -> HTTP `201`.
   - **API:** `POST /api/v1/units/e2e-unit-<run_id>/scenarios/e2e-scen-<run_id>/publish` with `If-Match` -> HTTP `200`.
9. **C-09 (Activity Config + `FR-207` 5-Question Reviewed Audio Gate):**
   - **API:** `PUT .../activities/activity` with `If-None-Match: *` and body `{ "activityType": "activity", "configuration": { "replayLimit": 2, "showQuestionText": true, "maxAnswerDurationMs": "30000", "maxAnswerSubmissions": 2 } }` -> assert HTTP `200`.
   - **API:** Attempt `PATCH .../activities/activity/availability` (`{ "enabled": true }`) before publish -> assert HTTP `409`.
   - **API:** Create 5 eligible questions via `POST .../activities/activity/questions` (`position: 1..5`, `eligible: true`, `audioAssetId: null`) -> assert HTTP `201` each.
   - **API:** Attempt `POST .../activities/activity/publish` before TTS generation -> assert HTTP `409` (`FR-207`).
   - **API:** For each `questionKey`, call `POST .../questions/{questionKey}/generate-audio` with `If-Match` and unique `Idempotency-Key` -> assert HTTP `202` and capture `assetId`. Replay question 1 with identical `Idempotency-Key` -> assert HTTP `202` returning identical `assetId`.
   - **API:** As Student, `GET /api/v1/assets/{questionAudioAssetId}/access` -> assert HTTP `403` (generic asset access endpoint blocks activity question audio).
   - **API:** Review 4 of 5 audio assets (`POST /api/v1/assets/{assetId}/review` with asset `If-Match`) -> assert `POST .../activities/activity/publish` still returns HTTP `409`.
   - **API:** Review 5th audio asset -> `POST .../activities/activity/publish` now returns HTTP `200` (`published.aiConfigurationVersionId` populated with synthetic config). Enable via `PATCH .../availability` (`{ "enabled": true }`) -> HTTP `200`.
10. **C-10 (Vocab Focus Reference & Audio):**
    - **API:** `PUT .../activities/vocab_focus` (`If-None-Match: *`) with `{ "activityType": "vocab_focus", "configuration": { "itemCount": 3, "minimumScore": "70", "maxAcademicAttempts": 3, "selectionPolicy": null, "progressionPolicy": null, "referenceAudioEnabled": true, "referenceAudioReplayLimit": 2 } }` -> HTTP `200`.
    - **API:** `POST .../vocab_focus/references` (`{ "referenceText": "reservation confirmation", "textKind": "phrase", "eligible": true, "position": 1, "audioAssetId": null }`) -> HTTP `201`.
    - **API:** `POST .../vocab_focus/references/{referenceKey}/generate-audio` (`If-Match`, `Idempotency-Key`) -> HTTP `202`; publish & enable `vocab_focus` -> HTTP `200`.
11. **C-11 (Student Projection, Auto-Fork & Unpublish Visibility):**
    - **UI / API (Student):** Visit `/app/learning` and `/app/learning/e2e-unit-<run_id>`, and call `GET /api/v1/learning/units/e2e-unit-<run_id>/scenarios/e2e-scen-<run_id>`. Assert Unit & Scenario are visible, `activity` & `vocab_focus` availability flags reflect enabled status, and private lecturer fields/notes are absent.
    - **API (Lecturer Auto-Fork):** Update published Unit or Activity question -> assert HTTP `200` with new draft version created without erasing the published version (`published` stays live while `draft` holds the edit).
    - **API (Unpublish):** Unpublish `e2e-scen-<run_id>` and `e2e-unit-<run_id>` -> verify Student `GET /api/v1/learning/units/e2e-unit-<run_id>` returns HTTP `404`.

---

## 4. Suite D — M03 Conversation & Role-Play Boundaries

> Note: Ensure at least one published unit + scenario with an enabled, published `conversation` configuration (with `synthetic: true` per `O-07`) exists for Student session verification, or keep `e2e-unit-<run_id>`/`e2e-scen-<run_id>` published through Suite D before cleanup.

| ID       | Check / Action                   | Route / Request                                                                                      | Expected Result                                                                                                                                                                                                                                                                                                                                |
| -------- | -------------------------------- | ---------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **D-01** | Privacy gate vs synthetic config | Attempt `POST /api/v1/sessions` on non-synthetic config vs synthetic enabled config                  | Non-synthetic returns HTTP `403` (`PRIVACY_APPROVAL_REQUIRED`); unpublished/disabled returns HTTP `409` (`CONTENT_NOT_AVAILABLE`); valid synthetic returns HTTP `201` (`Cache-Control: no-store`, `ETag`, `Idempotency-Key` replay returns identical `sessionSlug`, conflicting payload with same key returns HTTP `409 IDEMPOTENCY_CONFLICT`) |
| **D-02** | Ownership (IDOR) & status check  | Student B calls `GET /api/v1/sessions/{slug}/status` for Student A's session                         | HTTP `404`                                                                                                                                                                                                                                                                                                                                     |
| **D-03** | Session lifecycle preconditions  | Student A calls `POST /api/v1/sessions/{slug}/cancel` without `If-Match`, then with valid `If-Match` | Missing `If-Match` returns HTTP `428`; valid `If-Match` returns HTTP `200` and updates status                                                                                                                                                                                                                                                  |
| **D-04** | History UI & pagination          | Open `/app/history` or call `GET /api/v1/sessions` as Student A                                      | HTTP `200`, owner-bound cursor pagination works, zero cross-student leakage                                                                                                                                                                                                                                                                    |

---

## 5. Suite E — Execution Protocol & Standardized Report

### For Human QA Testers

1. Open Chrome/Edge DevTools (`Network` + `Console` tabs) while walking through Suites A -> D on `https://dev.i-serve.web.id`.
2. Record failing HTTP statuses, response JSON (`type`, `title`, `code`, `detail`), screenshots of UI errors, and exact reproduction steps.
3. After finishing, clean up any temporary test units/scenarios created under `e2e-unit-*` (unpublish and delete drafts if unused).

### For AI Agents (Browser / HTTP / Playwright MCP)

1. Generate `<run_id>` once per run and isolate all cookies cleanly between Student and Lecturer jars.
2. Never assume static ETags: parse `ETag` from every `200`/`201`/`202` response header before sending `If-Match`.
3. Never mutate shared staging seed content; only modify `e2e-unit-<run_id>` / `e2e-scen-<run_id>` and clean them up (unpublish -> delete if unreferenced) on completion.
4. Emit findings using this exact report table:

```markdown
## Staging E2E Execution Report

- **Run ID:** `<run_id>`
- **Executor:** `<Human Name / Agent Model>`
- **Target:** `https://dev.i-serve.web.id`
- **Timestamp (UTC):** `<ISO-8601>`

| Suite | Case ID    | Status (`PASS`/`FAIL`/`BLOCKED`) | HTTP / UI Observed | Notes / Artifact Link |
| ----- | ---------- | -------------------------------- | ------------------ | --------------------- |
| A     | A-01..A-04 |                                  |                    |                       |
| B     | B-01..B-05 |                                  |                    |                       |
| C     | C-01..C-11 |                                  |                    |                       |
| D     | D-01..D-04 |                                  |                    |                       |
```
