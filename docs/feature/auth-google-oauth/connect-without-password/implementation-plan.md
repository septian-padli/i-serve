# Connect Google Without Password Confirmation — Implementation Plan
> Version: 1.0 | Baseline: 2026-12-15 | Codename: `i-serve`
> References: [DECISIONS.md](../../../DECISIONS.md) (`ADR-062`, `ADR-079`), [DESIGN.md](../../../DESIGN.md) §11.0, [TEST_STRATEGY.md](../../../TEST_STRATEGY.md) §4, [contracts/paths/account.yaml](../../../contracts/paths/account.yaml)

## 1. Goal
A signed-in user starting `Connect Google` opens Google authorization directly without re-entering a password. An existing account that is not yet linked still cannot be connected by Google sign-in alone: the collision notice requires a password sign-in before the link starts.

## 2. Scope
- `POST /api/v1/account/sign-in-methods/google/link` requires only an active, verified authenticated session and a trusted origin; request body is empty.
- `GoogleLinkRequest` becomes an empty strict object; link operation no longer advertises `428 PRECONDITION_REQUIRED`.
- Settings connect form and guided-login completion send `{}` to the link endpoint.
- Disconnect and initial password set keep fresh reauthentication.
- Google sign-in collision handling (`account_not_linked`) and guided password sign-in stay unchanged.

## 3. Verification Gates
1. `bun run contracts:bundle:write`, `bun run contracts:types:write`, `bun run contracts:verify`.
2. `bun test tests/auth/sign-in-methods-routes.test.ts`.
3. `bun run typecheck`, `bun run lint`, `bun run format:check`.
4. Browser check of `/app/settings` connect section.
