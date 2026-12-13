# Lecturer Surface Dark Migration — Post Execution

> Version: 1.0 | Date: 2026-12-13 | Branch: `feature/ui-dark-lecturer` | Codename: `i-serve`

## Delivered

- Replaced the last light-only utilities in Lecturer surfaces: `text-ink-muted` in the account
  menu now uses `text-muted-foreground`, and readiness feedback borders use semantic
  `border-destructive/40` and `border-warning/40` instead of raw palette stops.
- Outline button and icon-button borders now use the `--input` control token, which resolves to
  a measured 3:1+ boundary in both themes (dark 3.75:1, light 4.41:1 on paper).
- Banner slides adapt to the active theme: tone gradients end on `--card`, the illustration
  scrim uses `--background`, and the scrim coverage protects the description line over 4:1 on
  the lightest illustration pixels. Images are never inverted.
- Verified the rich-text editor canvas, toolbar active/inactive/disabled states, tables, filters,
  pagination, confirmation dialogs, row-action menus, and mobile card layouts against the dark
  foundation.

## Verification

- `bun run typecheck` — clean.
- `bun run lint` — clean.
- `bunx prettier --check` on changed files — clean.
- `bun test` on lecturer, prototype, select, and student-view unit tests — 54 pass, 0 fail.
- Playwright, Lecturer account on `PORT=3061`, screenshots at 1280x800 and 390x844 for
  dashboard, units, unit create/detail, scenario detail/create, rich-text editor, banners,
  users, user detail, results, settings, and the deactivate dialog, in Dark and Light.
- In-page contrast audit across all listed routes in both themes: no text violations.
- First authenticated paint: `data-appearance="dark"` is present in the server HTML response
  for `/admin`, `/admin/learning`, and `/admin/users`.

## Notes and remaining gates

- The banner carousel is shared with the Student dashboard; the semantic tone change fixes the
  Student banner surfaces in dark without changing copy, layout, or behavior.
- The switch thumb intentionally keeps an absolute white knob as a physical affordance; state is
  also conveyed by track color and position.
- Screenshots live outside the repository; no generated or environment files were committed.
