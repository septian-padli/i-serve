# Dark-First Application Appearance
> Version: 1.0 | Date: 2026-12-13 | Branch: `feature/ui-refinement` | Codename: `i-serve`
## Goal
Make the authenticated Student, Practice and Lecturer surfaces dark-first while keeping Light Mode available, persisting the choice on the account, and leaving the landing, authentication, public errors and transactional emails unchanged.
## Delivered scope
### Shared foundation (parent worktree)
- Raw night primitives (`--night-elevated`, `--night-deep`, `--night-soft`, `--night-fuchsia`, `--night-purple`, `--night-line-strong`) join the existing palette; the dark semantic mapping is scoped to `[data-appearance='dark']` with `body:has(...)` and `html:has(...)` so portals, native controls and the overscroll gutter follow it.
- `ProtectedDashboard` applies `data-appearance`, owns optimistic appearance persistence with `If-Match` ETag retry and rollback, and is keyed by account slug so switching accounts resets the appearance state.
- `user_profiles.preferred_theme text NOT NULL DEFAULT 'dark'` with a `dark`/`light` check; `Profile`/`ProfilePatch` carry `preferredTheme`; JSON Schema sources, fixtures, parity cases, OpenAPI bundle and generated types regenerated; `PATCH /api/v1/me` accepts appearance-only updates.
- Shared `AppearanceSettings` card (radio semantics, Dark/Light previews, selected state, saving/success/error feedback) is mounted in both Student and Lecturer settings.
- ADR-057, DESIGN §3.5–3.6, DATABASE `user_profiles`, ARCHITECTURE identity notes, REQUIREMENTS FR-108, TEST_STRATEGY TS-07 and PROJECT_CONTEXT updated.
### Child worktrees (parallel surface migration)
- `ui-dark-student-practice` / `feature/ui-dark-student-practice`: dashboard, learning catalog and unit detail, Conversation, AI Activity, Vocab Focus, history/results and student navigation.
- `ui-dark-lecturer` / `feature/ui-dark-lecturer`: lecturer dashboard, unit/scenario management, rich text and forms, users and invitations, results/statistics and lecturer navigation.
Both children branch from the verified foundation commit and may only correct shared primitives where a light-only color blocks the mapping.
## Constraints
- One canonical semantic system; no role-specific palettes or `Dark*` component forks.
- No system-theme option, no public switcher, no appearance on authentication/emails.
- Database is authoritative; the browser holds no authoritative theme cache.
- No change to academic rules, assessment behavior, authentication or content contracts.
