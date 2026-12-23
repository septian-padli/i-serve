# Run 5 - H5: UX, Localization and Accessibility Evidence

Scope: H5-S1 (localization, keyboard, accessibility) and H5-S2 (responsive layout, empty/error/loading states, recovery, duplicate-action feedback), executed in worktree `Run5-UX` on branch `ops-r5-ux`.
This is static/markup evidence only: **not formal WCAG certification**, no physical-device checks, no screen-reader or real browser interaction run here.

## P22-A01..A20 status

| ID      | Area                                    | Status                               | Evidence / limitation                                                                                                                                                                                                                                                          |
| ------- | --------------------------------------- | ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| P22-A01 | English/Indonesian UI dictionary parity | Done                                 | `tests/student/run-5-ux-a11y.test.tsx` deep-key + non-empty leaf parity on `src/lib/ui/i18n.ts` (`en`, `id`).                                                                                                                                                                  |
| P22-A02 | Student copy parity                     | Done                                 | Same test on `src/features/student/student-copy.ts`.                                                                                                                                                                                                                           |
| P22-A03 | Language switcher active state & labels | Done                                 | `LanguageSwitcher` emits `role="group"`, localized `aria-label`, `aria-pressed`/`aria-current`, full language names; test covers Indonesian.                                                                                                                                   |
| P22-A04 | Localized error-action labels           | Done                                 | `ErrorState` accepts `locale`, defaults retry to `getUiCopy(locale).actions.retry`; removes hardcoded English default.                                                                                                                                                         |
| P22-A05 | Localized dialog/sheet close labels     | Done                                 | `Dialog` and `Sheet` fall back to `getUiCopy('en').actions.dismissDialog` when `closeLabel` is omitted. Callers passing locale-specific `closeLabel` keep it.                                                                                                                  |
| P22-A06 | Skip links & landmarks                  | Partial (verified static markup)     | `SkipLink` in `conversation-live-view.tsx`; shared nav/shell landmark copy in `i18n.ts`. Full page landmark audit not run.                                                                                                                                                     |
| P22-A07 | Keyboard focus on dialogs/sheets        | Partial (verified static markup)     | `Dialog` auto-focuses close; `Sheet` auto-focuses close and handles Escape. Live-view focus refs (`continueCallRef`, `stayInCallRef`, `leaveDialogCancelRef`) explicit. No real keyboard pass.                                                                                 |
| P22-A08 | Accessible names on icon-only buttons   | Done                                 | Captions toggle `aria-label` includes on/off state; objectives button `aria-label` includes listed-objective qualification; `IconButton` requires `label`.                                                                                                                     |
| P22-A09 | Minimum 44px touch targets              | Partial (live header)                | Live header icon buttons use `min-h-11 w-11` (`2.75rem`). Whole-app touch-target audit not run.                                                                                                                                                                                |
| P22-A10 | Status live regions                     | Done (static markup)                 | `role="status"` + `aria-live="polite"` and `role="alert"` present in `conversation-live-view.tsx`, `state-feedback.tsx`, student views. Screen-reader behavior unverified.                                                                                                     |
| P22-A11 | C09 objective progress honesty          | Done                                 | Listed public objectives exclude the internal closing requirement. When all listed objectives are met during an active live stage, an `aria-live="polite"` status note states completion is still pending; button `aria-label` says "Listed objectives". Copy in both locales. |
| P22-A12 | Responsive layout preservation          | Verified unchanged                   | Existing `h-dvh`, `overflow-hidden`, `sm:` breakpoints and safe-area padding retained; `student-views.test.tsx` assertions pass. No physical viewport checks.                                                                                                                  |
| P22-A13 | Loading / error / empty states          | Verified existing shared primitives  | `LoadingState`, `ErrorState`, `EmptyState` in `src/components/ui/state-feedback.tsx`; localization improved for `ErrorState`.                                                                                                                                                  |
| P22-A14 | Recovery / duplicate-action feedback    | Verified existing behavior preserved | C09 change is presentation-only; server completion and closing rules untouched. No new academic state introduced.                                                                                                                                                              |
| P22-A15 | Audio player localized controls         | Verified existing coverage           | `src/components/patterns/audio-player/audio-player.test.tsx` asserts `en`/`id` copy and aria labels.                                                                                                                                                                           |
| P22-A16 | Bilingual English exercise content      | Verified unchanged                   | Only UI chrome/copy touched; exercise content modules untouched.                                                                                                                                                                                                               |
| P22-A17 | Focus-visible outlines                  | Verified existing                    | `LanguageSwitcher` and shared controls keep `focus-visible:outline-2`. Not visually inspected in browser.                                                                                                                                                                      |
| P22-A18 | Motion reduction                        | Verified existing                    | `LoadingState` spinner uses `motion-reduce:animate-none`.                                                                                                                                                                                                                      |
| P22-A19 | Shared primitive reuse                  | Done                                 | Extended `ErrorState`, `Dialog`, `Sheet` and `i18n.ts`; no competing button/badge/card/palette created.                                                                                                                                                                        |
| P22-A20 | Formal WCAG / device validation         | Blocked (out of scope)               | No formal WCAG certification, Lighthouse run, browser keyboard traversal, or physical-device check performed. Needs dedicated QA gate.                                                                                                                                         |

## Tests and checks run (exact commands)

```
bun --config=bunfig.fast.toml --no-env-file test --parallel=1 --no-orphans tests/student/run-5-ux-a11y.test.tsx src/features/student/student-views.test.tsx src/components/ui/sheet.test.tsx src/lib/ui/navigation.test.ts
```

Result: `20 pass, 0 fail, 2144 expect() calls` (includes 8 new P22 tests).

```
bunx prettier --check src/components/ui/dialog.tsx src/components/ui/sheet.tsx src/components/ui/state-feedback.tsx src/features/student/conversation-live-view.tsx src/features/student/student-copy.ts src/lib/ui/i18n.ts tests/student/run-5-ux-a11y.test.tsx
bunx tsc --noEmit
```

Prettier initially flagged two files; fixed with `prettier --write`, re-ran targeted tests green. `tsc --noEmit` passed with no errors.

`tests/student/run-5-ux-a11y.test.tsx` is intentionally unclassified in `scripts/test/fast-suite.ts` (Run 4 shared scheduler manifest left untouched per instruction). Run it directly as above or classify it in a future shared-scheduler change.

## Changed files

- `src/lib/ui/i18n.ts`
- `src/features/student/student-copy.ts`
- `src/features/student/conversation-live-view.tsx`
- `src/components/ui/state-feedback.tsx`
- `src/components/ui/dialog.tsx`
- `src/components/ui/sheet.tsx`
- `tests/student/run-5-ux-a11y.test.tsx`
- `docs/feature/operational-readiness/run-5/ux-accessibility.md`
