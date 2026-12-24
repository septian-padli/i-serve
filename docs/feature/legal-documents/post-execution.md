# Legal Document Editor — Post-Execution
> Date: 2026-12-24 | Decision: `ADR-111` | Requirement: `FR-211`
## Delivered artifacts
| Area | Artifacts |
| --- | --- |
| Database | `src/infrastructure/database/schema/legal.ts`, schema export, `drizzle/0020_past_starbolt.sql` + snapshot |
| Contracts | `docs/contracts/schemas/legal/*` (5 schemas), `docs/contracts/paths/legal.yaml`, `schema-registry.json`, regenerated bundle/types, `src/contracts/dto/legal.ts` + export |
| API | `src/features/legal/legal-document-service.ts`, `legal-params.ts`, `src/app/api/v1/admin/legal-documents/[documentId]/route.ts`, `.../[locale]/route.ts` |
| Admin UI | `legal-documents-card.tsx` mounted via `LecturerSettings` `extraSection`; shared `legal-document-editor.tsx`; routes `/admin/settings/legal/privacy` and `/admin/settings/legal/terms` |
| Public UI | `legal-page.tsx`, `legal-content.ts`, `legal-copy.ts`, server reads in `/privacy` and `/terms`, `RichTextContent` heading IDs and `RichTextEditor` `allowImages` control |
| Seeder | `scripts/database/seed-legal-documents.ts` (bilingual draft baseline; insert missing pairs only), wired into `seed-full.ts` and `seed-stage.ts --legal`, `make db-seed-legal`, `db:seed:legal`, verify check and summary count |
| Tests | `src/features/legal/legal.test.tsx`, `tests/legal/legal-documents-api.test.ts`, `tests/database/seed-legal-documents.test.ts`; test manifests updated |
| Docs | `DATABASE.md`, `REQUIREMENTS.md`, `traceability.yaml`, `api-spec.yaml`, `DECISIONS.md` (`ADR-111`), `sitemap.yaml`, feature docs |
## Key decisions
- Content is stored once per `(document, locale)` as canonical `Material` JSON with direct upsert.
- The local full seed inserts all four bilingual draft baseline rows only when absent; it preserves Lecturer-edited or intentionally emptied rows. `make db-reset` runs it through `db-seed-full`.
- Empty editor documents count as absent for public fallback; both locales empty returns no content and renders the localized inline-SVG empty state.
- Images are removed from the editor extension set and hidden from the toolbar; the API additionally rejects image nodes with `422 VALIDATION_FAILED`.
- Public TOC uses deterministic heading slugs shared with `RichTextContent`; duplicate headings receive numeric suffixes and avoid reserved shell ids such as `main-content`.
## Verification evidence
| Check | Result |
| --- | --- |
| `bun run contracts:bundle:write` and `bun run contracts:types:write` | pass |
| `bun run contracts:check` | pass: 175 schemas, 100 paths, 122 operations, 58 requirements, 47 tables |
| `bun run contracts:parity` / `contracts:fixtures` / `contracts:test` | pass (387 parity cases; 77 fixtures; 478 contract tests) |
| `bun run contracts:lint` | valid OpenAPI bundle (10 pre-existing warnings) |
| `bun run typecheck` | pass |
| `bunx eslint` on changed files | pass |
| `bun run test:fast -- src/features/legal/legal.test.tsx src/components/patterns/rich-text-content.test.tsx` | pass: 11 tests, 88 assertions |
| `bun run test:auto -- --auto-start tests/legal/legal-documents-api.test.ts` | pass: persistence, fallback, validation, image rejection, Student/anonymous denial |
| `bun run test:auto -- tests/database/seed-legal-documents.test.ts` | pass: four locale rows seeded, no images, idempotent rerun, edits preserved, missing row backfilled |
| `make db-seed-legal` + live checks | created 4 rows; public `/privacy` and `/terms` render seeded EN/ID content and TOC |
| `bun run build` | pass: production build published; 8/8 artifact checks passed (legal editor routes classified as editor manifests) |
| Local browser verification (headless Chromium) | settings links, editor load, image action absent, English/Indonesian save, public rendering, locale fallback, both-empty empty state and Terms editor load |
## Notes and open gates
- `bun run db:migrate` was applied to the local dev database to verify live routes; the only schema change is the additive `legal_documents` table.
- O-07 and final legal-content approval remain with the researcher/team.
- Editor-route artifact classification now includes `/admin/settings/legal/privacy` and `/admin/settings/legal/terms` so `prosemirror-view` stays confined to editor routes.
