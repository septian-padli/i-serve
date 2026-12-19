# Meet the Guest and Catch the Point Colour Consistency (`chore/meet-guest-color-consistency`)

> Version: 1.0 | Date: 2026-12-20 | Working tree: `ui-refinement` | Codename: `i-serve`

## Objective

Make the Student learning activity colour families consistent: Meet the Guest uses lavender (`activity-conversation`), Catch the Point uses mint (`activity-ai`). Keep status feedback semantic and leave the Meet the Guest Orb palette unchanged.

## Approved decisions (2026-12-20)

1. Primary actions inside both learning activities use the active activity tone; update `docs/DESIGN.md` and record `ADR-096`.
2. Do not change the Meet the Guest Orb palette or `src/components/ui/orb.tsx`.
3. Transcript speaker labels: guest lavender ink; student neutral foreground.
4. Separate simulation status from activity identity: use `StatusBadge status="simulation"` and `ActivityBadge activityType="conversation"`.
5. Keep Boolean True/False answer-card colours unchanged.

## Workflow

1. Audit both Student flows against `activity-*` tokens and semantic status tokens.
2. Apply all token edits in one batch: initiator cards, live header/controls, finish summary, transcript labels, and Catch the Point recording panel.
3. Update existing colour assertions in `student-views.test.tsx`.
4. Update `docs/DESIGN.md` §3.3/§3.5 and add `ADR-096` in `docs/DECISIONS.md`.
5. Format changed files, then run targeted tests, typecheck, and lint.

## Affected files

- `src/features/student/conversation-detail-view.tsx`
- `src/features/student/conversation-live-view.tsx`
- `src/components/patterns/conversation-transcript.tsx`
- `src/features/student/activity-question-panel.tsx`
- `src/features/student/student-views.test.tsx`
- `docs/DESIGN.md`
- `docs/DECISIONS.md`

## Out of scope

- Orb colours and shader.
- Shared `SegmentedSwitch` token usage outside these learning flows.
- Boolean True/False answer-card colours.
- Routing, API, database, academic rules, and unrelated pages.
