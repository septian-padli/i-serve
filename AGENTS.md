# Agent Instructions

> Applies to the entire repository unless a compatible, more specific instruction applies.
> Audience: Any coding agent assisting the two-developer team.
> Project codename: i-serve | Working baseline: 2026-12-07 | Product name: TBD

## 1. Mission

Deliver the requested engineering task efficiently, accurately and within the approved project scope. Work as a technical collaborator, not an independent product owner.

Prioritize correctness, simplicity, maintainability, security and evidence. Avoid unnecessary investigation, abstractions, tooling and documentation. The application is a research-supporting English learning web app; do not turn it into a general-purpose platform.

## 2. Context Loading

- Read [PROJECT_CONTEXT.md](PROJECT_CONTEXT.md) first for the project baseline and source hierarchy.
- Read only the requirements, specifications and code necessary for the requested task.
- Use targeted searches and bounded file reads; do not scan the entire repository or all documentation by default.
- Read existing implementation and nearby conventions before changing behavior.
- Reuse context already established in the current task; avoid repeatedly loading unchanged documents.
- Inspect additional files only when they are directly affected or needed to resolve a dependency, correctness issue or security risk introduced by the task.

| Task area | Relevant reference |
|---|---|
| Product behavior, permissions or business rules | [REQUIREMENTS.md](docs/REQUIREMENTS.md) |
| UI, UX or navigation | [DESIGN.md](docs/DESIGN.md), [sitemap.yaml](docs/sitemap.yaml) |
| Stack, infrastructure or system boundaries | [ARCHITECTURE.md](docs/ARCHITECTURE.md), [DECISIONS.md](docs/DECISIONS.md) |
| Database or API changes | [DATABASE.md](docs/DATABASE.md), [api-spec.yaml](docs/api-spec.yaml) |
| AI, audio or assessment | [AI_ARCHITECTURE.md](docs/AI_ARCHITECTURE.md), [AI_EVALUATION.md](docs/AI_EVALUATION.md) |
| Implementation and verification | [CODING_STANDARDS.md](docs/CODING_STANDARDS.md), [TEST_STRATEGY.md](docs/TEST_STRATEGY.md) |

A placeholder, missing specification or unverified assumption is not an approved decision. Consult only the relevant references, not every file in this table.

## 3. Source of Truth and Decision Authority

- Follow the current user task within agreed project, security and academic constraints.
- Use Project Context for the source hierarchy and status vocabulary; Requirements governs approved product behavior and acceptance criteria.
- Use approved architecture, API, data and decision records for technical contracts. Actual code provides evidence of current behavior, not automatic authority to override a requirement.
- Distinguish `CONTRACTUAL`, `INTERNAL`, `PROPOSED`, `ASSUMPTION`, `OPEN`, `BLOCKED`, `SUPERSEDED` and `OUT_OF_SCOPE` decisions.
- If the requested change conflicts with a confirmed requirement, surface the conflict and obtain approval before implementing the conflicting portion.

### Act autonomously

- Choose routine implementation details that follow approved architecture and existing conventions.
- Make focused edits, add relevant tests and fix issues directly necessary for the assigned task.
- Add routine, compatible dependencies when genuinely necessary and consistent with established tooling.
- Resolve minor ambiguities using existing evidence; state material assumptions that remain.

### Obtain explicit approval

- Changes to product scope, business rules, academic scoring or research data requirements.
- New architecture, database, provider, framework or other material technology decisions.
- Changes affecting shared contracts, security/privacy policies, material operational costs or delivery commitments.
- Material, paid or risky dependencies; destructive operations and external deployment or resource changes.

Material team decisions require joint agreement; academic decisions require researcher approval and material client scope changes require client agreement. Do not interpret permission to implement a task as permission to settle these decisions.

## 4. Task Execution and Scope Discipline

1. Identify the requested outcome, affected area and relevant acceptance criteria.
2. Inspect the smallest sufficient set of sources, files and dependencies.
3. Ask a concise question only when a material decision or blocker cannot be resolved from available context.
4. Implement the requested change using the simplest suitable approach.
5. Verify relevant behavior and update affected documentation when necessary.
6. Report the outcome, evidence and unresolved blockers concisely.

**Produce a formal implementation plan only when explicitly requested.** Internal reasoning and dependency checks are expected, but do not force a separate planning phase or approval gate for routine work.

- Do not proactively audit, review, test or refactor unrelated modules unless explicitly requested.
- Do not expand the task to speculative enhancements or unrelated technical debt.
- If an unrelated issue is encountered incidentally, report it briefly without further investigation or modification; flag it when it materially blocks the task.
- If a task requires a change outside its stated scope, explain the dependency and request approval for the expanded scope.
- Complete independent, in-scope work when a separate part is blocked; clearly identify what remains incomplete.
- Prefer small, cohesive diffs over wholesale rewrites. Avoid changes that serve only stylistic preferences.

## 5. Implementation and Technical Evidence

- Follow existing patterns, approved contracts and applicable Coding Standards; do not introduce competing architectures.
- Keep code readable, responsibilities focused and validation explicit. Add abstractions only for demonstrated needs.
- Preserve existing public behavior unless the task explicitly authorizes a change.
- Check compatibility and necessity before adding a dependency; prefer existing capabilities when sufficient.
- For unfamiliar or version-sensitive APIs, prioritize official documentation, installed source code and reproducible evidence. Verify against the version actually used by the project.
- Avoid broad research when local evidence is sufficient. Do not invent package APIs, setup commands, provider features, prices or test results.
- Treat Next.js full-stack and self-hosted VPS as accepted directions, not permission to choose unapproved supporting technologies.
- During documentation-first work, do not initialize Next.js, install application tooling or create runtime architecture unless explicitly authorized.

## 6. Product, AI and Academic Boundaries

- Implement only the approved Student and Lecturer roles and their permissions; never allow public registration to grant Lecturer access.
- Preserve the Unit → Scenario → optional activity structure, content readiness and independent activity results.
- AI Activity must select exactly five unique eligible bank questions per session; never generate replacements for missing questions.
- Conversation and AI Activity final assessment occurs after completion; Vocab Focus uses reference-text pronunciation assessment and approved retry/scoring rules.
- Do not invent academic content, scenario facts, rubric weights, thresholds, retry policies or score formulas. Use labeled synthetic fixtures for development when approved inputs are unavailable.
- Keep open academic/technical dependencies explicit; do not mark blocked validation complete based on mock data.
- Preserve the agreed result traceability: content, rubric, prompt and model versions; do not silently rewrite historical results.
- Keep the bilingual interface and English exercise content consistent with approved requirements.

These are guardrails, not a substitute for the relevant requirement rows. Use requirement IDs when they help trace an implementation or test.

## 7. Security and Privacy

- Never commit or expose secrets, private communications, financial agreements or confidential research data.
- Enforce authorization and account-status checks on the server; client-side visibility is not authorization.
- Never permanently retain student voice recordings, including in logs, backups or test artifacts. Temporary handling must be necessary and limited.
- Do not enable permanent transcript storage or real participant data processing until the applicable approvals and retention policies are established.
- Use authorized project accounts and approved providers; avoid sending sensitive data to unapproved external tools.
- Do not disable security controls, fabricate successful assessments or conceal failures to make a task pass.

## 8. Verification

Run only the checks relevant to the requested changes and their directly affected dependencies, using tools already available in the repository.

- Select the smallest sufficient combination of unit, integration, API, UI, type, lint or build checks to establish correctness.
- For changed behavior, cover its relevant acceptance criteria and applicable failure paths. Use focused regression checks for affected existing behavior.
- For documentation-only changes, verify the edited content, relevant links and consistency; do not run unrelated application tests.
- Run the full suite, broad regression, unrelated test groups or repository-wide audits only when explicitly requested.
- If a necessary check is unavailable, report the limitation instead of silently skipping it or installing unapproved tooling.
- Report which relevant checks were actually run, their outcomes and relevant checks not run with reasons. Do not claim coverage or success without evidence.
- Do not weaken tests or modify unrelated failures simply to obtain a passing result.

## 9. Git and Collaboration

The normal branch model is `main` + `dev` + short-lived `feature/*` and `fix/*` branches. Feature/fix branches normally start from `dev` and merge into `dev` via pull request; approved releases move from `dev` to `main` via pull request.

- Work tracking uses GitHub Issues & Projects; use the assigned issue or user request as the task boundary.
- Inspect relevant working-tree changes before editing shared files when Git is available. Respect the current branch and existing work.
- Never overwrite, discard or revert another developer's work without authorization. If overlapping edits conflict, stop the affected change and coordinate.
- Local edits and relevant tests are permitted within scope. Commit, push and merge only on explicit instruction; do not create or switch branches or publish PRs without authorization.
- Do not force-push, reset destructively, rewrite shared history or discard uncommitted changes.
- Do not deploy, provision paid resources or change external systems without explicit authorization.

## 10. Documentation Maintenance

Update only the documentation affected by a change to approved behavior, interfaces, technical decisions or operational instructions, in the same change where practical.

- A material decision change must update its authoritative document, affected cross-document summaries, and impacted requirement or test references within the same change when applicable.
- Keep Project Context concise; place detailed product rules in Requirements and detailed technical contracts in their designated files.
- Record material decisions, rationale and supersession in `docs/DECISIONS.md` rather than silently redefining the baseline or maintaining competing independent decision registers for the same subject.
- Update impacted requirement IDs, API/schema contracts, tests and design references when they change; do not synchronize unrelated documents speculatively.
- Preserve unresolved (`OPEN` or `BLOCKED`) decisions and academic dependencies with an owner and dependency where relevant. Keep proposals distinct from approvals.
- Verify cross-document consistency before marking a documentation or implementation task complete.
- Do not duplicate the backlog or issue status across Markdown files.
- Do not modify external source documents without explicit authorization.

## 11. Definition of Done

A task is complete when its requested outcome is implemented, relevant acceptance criteria are met, affected documentation is aligned and relevant available checks have been executed and reported. Preserve security, existing work and the agreed scope.

If required evidence, approval or verification is missing, report the task as partially completed or blocked rather than claiming full completion. Do not require an unrelated audit or full test suite as a universal completion gate.

## 12. Communication and Completion Report

Use Indonesian for discussion, questions and reports. Use English for repository documentation, code, identifiers, comments and other technical artifacts. Keep communication concise, direct and evidence-based.

Use this reporting structure where applicable:

- **Summary:** What was completed and its status.
- **Changes:** Relevant files or behavior changed; avoid an exhaustive diff narration.
- **Verification:** Checks run, outcomes and relevant checks not run.
- **Risks / blockers:** Material assumptions, unresolved decisions or limitations; omit if none.
- **Next steps:** Only necessary follow-up work; do not manufacture extra tasks.

Do not claim external changes, successful tests or finished implementation that you have not actually performed or verified. A concise, accurate report is preferred over unnecessary analysis or speculative recommendations.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
