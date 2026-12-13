# Dark-First Application Appearance — Post Execution
> Version: 1.0 | Date: 2026-12-13 | Branch: `feature/ui-refinement` | Codename: `i-serve`
## Delivered
### Shared foundation
- Dark activity palette finalized from the supplied values: lavender `#634583`/soft `#51366E`/ink `#F4ECFE`/muted `#E9DCFB`/line `#A986D4`, mint `#35664F`/`#284F3F`/`#EDF9F2`/`#DCF2E6`/`#78B89B`, peach `#805638`/`#63412B`/`#FFF0DC`/`#FFE3C2`/`#D7A170`; raw primitives live in `:root` and the dark scope aliases them, with light muted roles derived from the family ink and soft surface.
- `src/app/globals.css` now carries the complete night primitives and one dark semantic mapping scoped to `[data-appearance='dark']`, with `body:has(...)`/`html:has(...)` for portals, native controls and the overscroll gutter. Light stays on `:root`; no raw palette value was redefined globally.
- `ProtectedDashboard` resolves `profile.preferredTheme`, renders `data-appearance` into the first HTML response for the persistent shell and focused practice routes, persists changes through `PATCH /api/v1/me`, applies them optimistically, retries once on a stale ETag, rolls back with a recoverable message on failure and ignores stale responses. It is keyed by account slug so switching accounts resets appearance state.
- Shared `AppearanceSettings` card in Student and Lecturer settings: native radio group, Dark/Light previews, moon/sun icons, selected badge plus check icon (not colour alone), pending, success and failure feedback.
- `user_profiles.preferred_theme text NOT NULL DEFAULT 'dark'` with a `dark`/`light` check (`drizzle/0010_strong_silver_surfer.sql`). `Profile`/`ProfilePatch`, JSON Schema sources, fixtures, parity cases, OpenAPI bundle and generated API types include `preferredTheme`; appearance-only patches are supported and unsupported/null values rejected.
### Surface migration (child worktrees, merged)
- Student/Practice (`d76a8f1`, banner refined after client feedback): banner gradients use `--accent`/activity-soft to `--card`, the copy column is capped at `max-w-lg`, and from `sm` up the illustration scrim fades out by ~74% of the card so the artwork stays visible; mobile keeps the full-width scrim. Account chevron uses `text-muted-foreground`; answered-slot border uses `border-success/40`.
- Lecturer/Management (`13b0146`): readiness borders use `border-destructive/40`/`border-warning/40`, banner tone gradients end on `--card` with a `--background` scrim, and shared outline/icon-button boundaries were reviewed. Integration reverted the button token change to `--control-border` and mapped that token in the dark scope, so Light Mode keeps its original borders.
## Verification (actually run)
| Check | Result |
| --- | --- |
| `bun run typecheck` | clean |
| `bun run lint` | clean |
| `prettier --check` on changed files | clean |
| `bun run contracts:verify` | PASS (149 schemas, 105 operations, 85 paths, fixtures and parity) |
| `bun run db:test` | 77 pass |
| `bun run auth:test` | 168 pass (run with `BETTER_AUTH_URL=http://localhost:3050` origin matching the suite) |
| `bun test src` | 72 pass |
| `bun run build` | production build clean |
| Playwright `landing.spec.ts` | 16/16 pass (public landing, night environment, mobile, reduced motion) |
| Playwright `route-matrix` + `navigation-locale` | 16/16 pass (all 26 route types, EN/ID, mobile, account switching) |
| Playwright `ui-refinement` | 6/6 pass, including the new appearance default/light-persistence/public-light case |
| Dual-theme capture (`/tmp/qa-final`) | 56 screenshots, student+lecturer routes at 390/1280 in Dark and Light; 0 theme mismatches, 0 console errors, 0 non-200 |
| Contrast audit | 0 text violations across all audited routes in both themes; canonical pairs measured 9.0–16.7:1 |
| Persistence browser flow | default dark → switch light live → saved notice → reload light → logout public light → lecturer dark → fresh-context student light |
| API edge cases | light patch 200; `system` 422; `null` 422; unauthenticated 401; replayed stale ETag 412 |
| SSR first paint | `/app`, `/admin`, `/admin/learning`, `/admin/users` first HTML contains `data-appearance` matching the account; `/` and `/login` contain none |
## Concurrency and routing
- Orca coordinator: this OMP session. Two child OMP orchestrators, both launched with `--model 9router/ocg/deepseek-v4.1-flash:high` (effective routing shown in their status bars as DeepSeek V4.1 Flash).
- Native subagents inside each child used `9router/ocg/hy4` for surface work and `9router/ocg/deepseek-v4.1-flash:high` for review; peak observed parallelism was 3 active orchestrators plus one review subagent per child (model limits: 1 concurrent native subagent each during the observed window).
## Remaining limitations
- Client visual acceptance is not recorded; this report covers engineering and accessibility verification only.
- The banner illustration is partly covered by a fading scrim on narrow widths and on mobile; no dark-specific illustration set is authorized. The copy column is narrower so the right side of the artwork stays visible on desktop.
- Authenticated Light Mode keeps the original tokens, except status borders normalized from fixed palette stops to semantic status tokens (visually close, not pixel-identical).
- `next-env.d.ts` and `.env` remain local/generated artifacts and are not committed.
- The bundled contract generator `bun scripts/contracts/bundle.ts --write` emits a single-line YAML in this Bun version; the canonical multi-line bundle was regenerated with `verification/validate_contracts.py --write-bundle`.
