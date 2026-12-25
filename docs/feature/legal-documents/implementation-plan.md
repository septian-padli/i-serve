# Legal Document Editor — Implementation Plan
> Date: 2026-12-24 | Decision: `ADR-111` | Requirement: `FR-211`
> Authoritative sources: `docs/REQUIREMENTS.md`, `docs/DATABASE.md`, `docs/api-spec.yaml`, `docs/contracts/paths/legal.yaml`, `docs/sitemap.yaml`
## Goal
Let Lecturers edit the public Privacy Policy and Terms of Service in English and Indonesian using the existing Tiptap rich-text editor, with direct publication and safe public rendering.
## Approved decisions
- Separate editor routes: `/admin/settings/legal/privacy` and `/admin/settings/legal/terms`; one card in `/admin/settings` with two links.
- Two language tabs per editor; save writes directly to live public content with no draft, publish, version history or approval step.
- No image insertion; server rejects image nodes.
- All active Lecturer accounts may read and save.
- Public pages keep the existing shell, localized title, server updated date, Privacy/Terms cross-links and back control; summary, draft notice, status badge and static sections are removed.
- TOC is derived from saved headings.
- Active locale falls back to the other locale when empty; both empty shows a localized inline-SVG empty state.
- Migrations insert no legal content. The full local seed (`make db-reset` / `make db-seed-full`) seeds a bilingual baseline for missing `(document, locale)` rows and never overwrites Lecturer edits; `make db-seed-legal` runs only that stage.
## Work plan
1. **Persistence:** add `app.legal_documents` with composite key `(document_id, locale)`, Material JSONB content, `updated_by` FK, timestamps and checks; generate migration.
2. **Contracts & docs:** add `LegalDocumentId`, `LegalDocumentLocale`, `LegalDocumentWrite`, `LegalDocumentLocaleAdmin` and `LegalDocumentAdmin` schemas; add Lecturer GET/PUT paths; regenerate bundle/types; update `DATABASE.md`, `api-spec.yaml`, `REQUIREMENTS.md`, `traceability.yaml`, `DECISIONS.md` and `sitemap.yaml`.
3. **Service & API:** server-only read/upsert/fallback service, strict parameter/body validation, image-node rejection, trusted-origin and Lecturer enforcement, client fetch wrapper.
4. **Admin UI:** settings card, shared editor component with locale switch, direct save states, dirty guard, loading/error states and image-disabled editor mode.
5. **Public UI:** server pages read stored content; `LegalPage` renders `RichTextContent` with heading IDs, TOC, fallback and empty state.
6. **Seeder:** add `seed-legal-documents.ts` with bilingual baseline content, call it from `seedFullLocalDatabase` (therefore `make db-reset` and `make db-seed-full`), expose `make db-seed-legal` / `db:seed:legal`, add a seed-verify presence check and summary count.
7. **Tests & verification:** pure helper/renderer tests, database-backed API and seeder tests, contract checks, typecheck, lint, production build and real-browser verification.
## Remaining open gates
- Legal copy approval remains owned by the researcher/team; seeded baseline copy reflects current repository behavior and confirmed operator contact details, and is not final legal approval.
- Empty-state illustration is decorative inline SVG; no image assets or upload pipeline are involved.
