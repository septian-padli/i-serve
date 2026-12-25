# Full TanStack Table V9 Migration — Implementation Plan

## Scope
Replace every application data-management table with one shared TanStack Table V9 foundation while preserving the i-serve design system, academic rules, authorization, content versioning, editor semantics and API compatibility.

## Approved decisions applied
- Engine: `@tanstack/react-table@9.3.1` (stable V9 line), pinned in `package.json` and `bun.lock`.
- One shared engine with three composition variants: management, compact, editable.
- Filters, sorting, page, page size and applicable search are URL-backed for server-processed tables; local column visibility preferences use versioned storage keys.
- Offset pagination defaults to 10 with options 10/25/50/100. Student History keeps signed cursor pagination with server-side search and filtered summary counts.
- Row selection remains disabled unless a consumer explicitly enables it; no new bulk operations were added.
- Editable Question Bank and Vocabulary Bank use expandable row editors with domain state kept outside transient table rows.
- Legacy `src/components/patterns/data-table.tsx` is removed. Generic `FilterBar` and cursor `Pagination` remain for non-table and shared toolbar use.

## Execution phases
1. Discovery and inventory of all table consumers, helpers, API routes and contracts.
2. Foundation in `src/components/patterns/data-table/`: explicit V9 feature tree, controlled state, server/client/cursor modes, URL state hook, local column preference hook, toolbar, pagination, states, expansion, selection and mobile cards.
3. Backend contract enhancements: results `search`, Student History `search` plus filtered summary.
4. Consumer migration: Users, Invitations, Units, Unit Detail scenarios, Results, Student History, User Detail history, Lecturer Dashboard summaries, Question Bank and Vocabulary Bank.
5. Legacy cleanup and documentation.
6. Verification: typecheck, lint, format, contracts, focused tests, build, targeted database suites and seeded environment checks where available.

## Constraints
- No database migration.
- No new academic values or scoring rules.
- No changes to authentication, provider integrations or publication/version rules.
- No push, merge, staging promotion or production deployment.
- Single worktree on `change-table`; no remote operations performed.
