# Run 5 — P22 UX, Localization and Accessibility Evidence

Scope: localization parity, rendered-markup accessibility checks, localization adoption in shared primitives, and C09 presentation-only objective progress honesty. This is **not** formal WCAG certification and does not include physical-device or full screen-reader testing.

## Status matrix (Run 5 allowed vocabulary)

| ID | Requirement | Status | Evidence / limitation |
| --- | --- | --- | --- |
| P22-A01 | Indonesian localization completeness | PARTIALLY_VERIFIED_OFFLINE | Deep-key + non-empty leaf parity for UI and Student dictionaries; ID differs from EN for retry/close/C09 keys. Screen-by-screen audit not run. |
| P22-A02 | English localization completeness | PARTIALLY_VERIFIED_OFFLINE | Same parity test covers EN; screen-by-screen audit not run. |
| P22-A03 | Language switching preserves appropriate state | PARTIALLY_VERIFIED_OFFLINE | `LanguageSwitcher` rendered markup (`aria-label`, `aria-pressed`, full names); existing `localeHrefWithQuery` behavior preserved; full browser journey in G16/G17. |
| P22-A04 | Keyboard navigation through primary workflows | PARTIALLY_VERIFIED_OFFLINE | Existing Dialog/Sheet Escape/focus behavior preserved; no real keyboard traversal run here (M0 browser gates). |
| P22-A05 | Visible focus and logical focus order | PARTIALLY_VERIFIED_OFFLINE | Shared components keep focus-visible outlines/auto-focus; not visually traversed in this task. |
| P22-A06 | Accessible labels and meaningful button names | PASS_OFFLINE | Rendered markup tests assert localized Dialog/Sheet close labels and LanguageSwitcher active labels; live header retains icon-only accessible names (static supplement). |
| P22-A07 | Dialog focus management and keyboard dismissal | PARTIALLY_VERIFIED_OFFLINE | Existing Dialog/Sheet focus/Escape behavior preserved; no new keyboard automation in this task. |
| P22-A08 | Screen-reader-friendly status feedback | PASS_OFFLINE | Always-mounted `role="status" aria-live="polite"` component rendered with and without the C09 note; `ErrorState` role=alert rendered; actual screen-reader unverified. |
| P22-A09 | Small-screen responsive layouts | PARTIALLY_VERIFIED_OFFLINE | Existing responsive classes preserved; mobile viewport/browser checks run in P19/P13 gates. |
| P22-A10 | Long text and localized text wrapping | PASS_OFFLINE | Rendered C09 status element carries `text-pretty`; not a full-screen audit. |
| P22-A11 | Touch target usability | PARTIALLY_VERIFIED_OFFLINE | Rendered shared Button keeps `min-h-11`; live header icon controls keep static `min-h-11 w-11`; full-app touch audit not run. |
| P22-A12 | Loading states | ALREADY_SATISFIED | Existing `LoadingState`/skeletons in `src/components/ui/state-feedback.tsx`; targeted existing suites pass in full gate. |
| P22-A13 | Empty states | ALREADY_SATISFIED | Existing `EmptyState` preserved; not redesigned. |
| P22-A14 | Error states | PARTIALLY_VERIFIED_OFFLINE | `ErrorState` accepts `locale` and renders localized retry copy in rendered-markup test; live view passes its locale. Many other in-tree call sites (e.g. `student-dashboard.tsx`, `data-table.tsx`) still rely on the `en` default and need adoption; this is not limited to Run 4-owned screens. |
| P22-A15 | Recovery actions and retry behavior | PARTIALLY_VERIFIED_OFFLINE | Rendered ErrorState retry action localized; recovery journeys in G16/G17. |
| P22-A16 | Disabled, processing and submission feedback | PARTIALLY_VERIFIED_OFFLINE | Existing shared primitives and server guards preserved; not exhaustively re-audited. |
| P22-A17 | Prevent duplicate actions from repeated clicks | PARTIALLY_VERIFIED_OFFLINE | Server-side idempotency/guards unchanged (P13/P18 tests); no new browser duplicate-click audit in this task. |
| P22-A18 | C09 objective progress understandable before closing | FIXED_AND_VERIFIED_OFFLINE | `ConversationObjectivesStatus` is always mounted as a polite live region; text appears only when awaiting closing and all listed objectives are met. Rendered tests assert shown/hidden states in EN/ID. Server closing/completion rules unchanged; DECISIONS ADR-109 records presentation-only decision and leaves product/academic wording review open. |
| P22-A19 | Consistent visual design and interaction patterns | PASS_OFFLINE | Extended shared `Dialog`, `Sheet`, `ErrorState` and added one Student status component; no competing primitive or palette introduced; Run 4 result/lecturer screens untouched. |
| P22-A20 | Reproducible viewport and accessibility evidence | PARTIALLY_VERIFIED_OFFLINE | Reproducible unit/rendered-markup command below and M0 E2E/device gates; no formal WCAG certification, Lighthouse or screen-reader run. |

## Exact verification command and result (last run in parent)

```bash
bun --config=bunfig.fast.toml --no-env-file test --parallel=1 --no-orphans tests/student/run-5-ux-a11y.test.tsx src/features/student/student-views.test.tsx src/components/ui/sheet.test.tsx src/lib/ui/navigation.test.ts
```

Result: **20 pass, 0 fail, 2163 expect() calls** (8 tests in `tests/student/run-5-ux-a11y.test.tsx`).

`bun run typecheck` and `bun run format:check` are part of final gates.

## Review corrections applied

- Added `locale` prop adoption to `Dialog`/`Sheet` (`getUiCopy(locale)`), passed locale from owned live view/settings/lecturer shell call sites, and passed locale to live-view `ErrorState`.
- Extracted `ConversationObjectivesStatus` so the polite live region is always mounted and the note toggles text instead of mounting a new region.
- Replaced source-text-only C09/accessibility claims with rendered-markup assertions; kept live-header class checks explicitly as a static supplement.
- Recorded C09 as presentation-only in `docs/DECISIONS.md` (ADR-109); no academic rule/approval claimed.

## Current-state clarification (Run 7 / Run 7.1)
This is the historical Run 5 snapshot. Run 7 (`3fda39f` / merge `023e1ee`) localized retry actions across 19 error-state call sites with EN/ID Dashboard SSR coverage; Run 5's partial-adoption status remains the point-in-time record. Current P22 status is recorded in `docs/feature/release-validation/run-7-1/`.
## Limitations

- No formal WCAG certification, Lighthouse/axe run, screen-reader run or real device keyboard traversal.
- Some remaining `ErrorState`/`Dialog`/`Sheet` call sites (including concurrent Run 4-owned result/lecturer screens) do not yet pass `locale`; they keep the default `en` fallback and require future adoption.
- `tests/student/run-5-ux-a11y.test.tsx` is classified in `scripts/test/auto-suite.ts` for `test:auto`; it is not added to the concurrent Run 4-modified `scripts/test/fast-suite.ts` manifest.
