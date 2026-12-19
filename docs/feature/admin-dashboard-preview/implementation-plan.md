# Admin Dashboard UI Preview Implementation Plan

**Goal:** Add an explicit, development-only persisted/mock data switch on `/admin` for UI refinement without changing authentication or persisted data.

**Approved design:** Dashboard only; authenticated Lecturer required. Mock sandbox is memory-only, with populated/empty/loading/error presets, working UTC period filtering, local participant/unit/activity drilldowns, reset and retry. Persist source and preset in sessionStorage only. Default is persisted data; refresh resets sandbox content and filters. Other admin pages remain persisted and are labeled as such.

**Architecture:** Keep the current persisted overview intact. A development-only, lazily loaded client wrapper restores the tab preference before mounting either the persisted overview or the sandbox. Reuse LecturerDashboard and existing fixture shapes, with optional local drilldown callbacks and a controls slot. Build consistent mock summaries from deterministic synthetic sessions; never silently replace a failed API response with mock data.

**Stack:** Existing Next.js 16.5.1, React, TypeScript, Bun tests, shared UI controls; no dependencies or database/API contracts added.

## Files and responsibilities
- `src/features/lecturer/lecturer-dashboard-preview-data.ts` and adjacent test: deterministic session fixtures, period filtering, consistent aggregates and synthetic comparison series.
- `src/features/lecturer/lecturer-dashboard-preview.tsx`: development-only source/preset controls, safe per-tab preference, local drilldowns, reset/retry.
- `src/features/lecturer/lecturer-overview.tsx`: retain persisted fetch logic; mount development wrapper only in development.
- `src/features/dashboard/lecturer-dashboard.tsx`: optional preview-controls slot and local drilldown callbacks, preserving existing callers.
- `docs/feature/admin-dashboard-preview/implementation-plan.md`, `post-execution.md`: approved scope and verification.

## Tasks
1. Implement deterministic sandbox data and tests for inclusive UTC dates, inverted periods, empty ranges, aggregate consistency and no mutation of fixtures.
2. Implement accessible bilingual development controls and inline details. Restore valid source/preset from sessionStorage before mounting a source; ignore malformed/stale preferences; handle blocked storage without preventing preview. No dashboard or mutation API in mock mode.
3. Integrate optional slots/callbacks and preserve persisted behavior. Reset clears filters/details and selects populated preset; retry selects populated. Switching source resets transient sandbox state. Production never mounts preview controls or honors stored mock preferences.
4. After edits finish, run scoped Bun tests, ESLint, Prettier, project typecheck, and browser checks on desktop/mobile for all presets, period boundaries, reset/retry, source switch, refresh persistence, inline details, and API isolation. Inspect production-gated module boundary statically; do not claim a production build was run unless observed.

## Review focus
- Saved mock preference must not briefly fetch persisted dashboard before restoration.
- In-flight persisted responses cannot overwrite sandbox state after source changes.
- Mock slugs must never navigate to persisted detail routes.
- Period filters must update every activity-dependent count and score series coherently.
- Authentication, role enforcement, API errors and production behavior remain unchanged.

No commits, deployments, real research processing, provider calls, or unrelated UI refinements are authorized.
