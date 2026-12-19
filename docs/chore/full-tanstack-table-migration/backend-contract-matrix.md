# Backend Contract Matrix

## Existing and enhanced query capabilities

| Endpoint / feature | Authorization | Search | Filters | Sort fields | Directions | Pagination | Response metadata | Export relationship | Changes |
|---|---|---|---|---|---|---|---|---|---|
| `GET /api/v1/users` | Active Lecturer | `search` over name, email, slug (trimmed, wildcard-escaped) | `role`, `status` | `createdAt`, `name`, `email`, `status` | `asc`, `desc` | `page`, `pageSize` (1–100) | `{ page, pageSize, total }` | None | No change |
| `GET /api/v1/invitations` | Active Lecturer | None | None | `createdAt`, `expiresAt` | `asc`, `desc` | `page`, `pageSize` | `{ page, pageSize, total }` | None | No change |
| `GET /api/v1/units` | Active Lecturer | `search` over unit content/slug | `status` (`draft`, `published`) | `title`, `slug`, `updatedAt` | `asc`, `desc` | `page`, `pageSize` | `{ page, pageSize, total }` | None | No change |
| `GET /api/v1/units/{unitSlug}/scenarios` | Active Lecturer | `search` | `status` | `title`, `slug`, `updatedAt` | `asc`, `desc` | `page`, `pageSize` (client loads all pages, 100 per request) | `{ page, pageSize, total }` | None | No server change; client no longer truncates at 100 |
| `GET /api/v1/results` | Active Lecturer | **New** `search` (1–100 chars, trimmed, wildcard-escaped) over Student name, unit title, scenario title and session slug | `unitSlug`, `scenarioSlug`, `activityType`, `from`, `to`, `interactionStatus`, `assessmentStatus`, `studentSlug` | `createdAt`, `updatedAt`, `studentName`, `activityType` | `asc`, `desc` | `page`, `pageSize` (1–100) | `{ page, pageSize, total }` | **Same filters/search** feed `GET /api/v1/results/export`; export query now joins `users` for authorized Student-name search | Added `search` parameter, validation and deterministic ordering with `id` tie-break already present |
| `GET /api/v1/results/export` | Active Lecturer (policy gate unchanged) | **New** same `search` contract | Same filter contract | Server fixed `createdAt desc, id desc` | — | Synthetic cap 5000 (413 when exceeded) | CSV | Mirrors list filters/search | Added `search` parameter and `users` join |
| `GET /api/v1/sessions` (Student History) | Active Student owner only | **New** `search` (1–100 chars) over unit title, scenario title and session slug | `unitSlug`, `scenarioSlug`, `activityType`, `interactionStatus`, `assessmentStatus`, `from`, `to` | Fixed cursor order `createdAt desc, id desc` (no UI sort controls) | — | Signed keyset cursor `cursor`, `limit` (1–100, default 20) bound to Student + filter hash including search | `items`, `pagination { nextCursor, hasMore }`, **new optional `summary { total, scored, pendingOrWithheld, failedOrCancelled }`** computed over full filtered dataset without cursor | None | Added `search` validation, hash binding, SQL condition, summary aggregate, schema and contract |
| `GET /api/v1/users/{userSlug}/statistics/*` | Active Lecturer / owner rules preserved | — | — | — | — | — | Existing statistics | — | No change |
| `GET .../activities/activity/questions` | Active Lecturer | None | None | `position`, `createdAt` | `asc`, `desc` | `page`, `pageSize` (1–100) | `{ page, pageSize, total }` + ETag | None | No server change; scenario bundle loads all pages before client table processing |
| `GET .../activities/vocab_focus/references` | Active Lecturer | None | None | `position`, `createdAt` | `asc`, `desc` | `page`, `pageSize` (1–100) | `{ page, pageSize, total }` + ETag | None | No server change; scenario bundle loads all pages before client table processing |

## Validation and safety
- Invalid sort fields, directions, page/pageSize bounds, filter enums, empty/oversized search values reject with existing validation problem shape (`400` or `422` depending on route).
- Sort/filter columns are selected from explicit allowlists/enums; no client-provided SQL expressions.
- All new search conditions use parameterized Drizzle `ilike` with escaped `%`, `_`, and `\`.
- Filtering applies before counting and pagination; deterministic tie-breaker (`practiceSessions.id`) is preserved.
- Ownership checks are unchanged: Student History filters by authenticated `studentId`; Lecturer endpoints require the existing Lecturer authorization guard.
- No schema migration was added.

## Contract artifacts synchronized
- `docs/contracts/paths/results.yaml` (list and export `search`)
- `docs/contracts/paths/sessions.yaml` (`search`)
- `docs/contracts/schemas/practice/HistoryPage.schema.json` (optional `summary`)
- `src/contracts/dto/session.ts` (`historySummarySchema`, `HistoryPage.summary`, `HistorySummary`)
- `src/contracts/generated/api-types.ts` regenerated via `bun run contracts:types:write`
- `docs/contracts/generated/openapi.bundle.yaml` regenerated via `bun run contracts:bundle:write`
- Clients: `src/features/results/api-client.ts` (`search`), `src/features/conversation/api-client.ts` (`search`)
