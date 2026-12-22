# 07 — Independent Review

> Reviewers: two independent SubQ Savant reviewers (`9router/opg/subq-savant-1.4-free`), read-only. Review target: commits `385941f`, `1e007c66`, `5330da5`, `f73ea6b545` and the semantic gate input/output.

## Reviewer A — Benchmark mathematics, comparability, gate semantics, provenance

**Verdict:** Gate output correct (`strictVerdict: FAIL`, `strictPass: false`); no P0/P1 data/provenance defects; one P2 evaluator defect; `385941f` no introduced bug.

**Verified:**
- Thresholds match policy floors: access GET 0.5, SQL 0.3, cold catalog SQL 0.5.
- Reductions recompute exactly; baseline/candidate SHAs resolve to evidence metadata; all SHA bindings pass; checksum manifest 57/57 verifies; input SHA-256 recorded.
- Counts: historical 10 = 5 PASS + 5 FAIL; regressions 6 = 4 PASS + 2 UNRESOLVED; all historical FAIL records preserved with `matchesOriginalVerdict: true`.
- Zero denominators, invalid numerics, missing evidence, scope mismatch, missing threshold/policy force UNRESOLVED; unmeasured current candidate forces `REVALIDATION_REQUIRED`; evaluator reads only; no hardcoded desired verdict.

**Findings and resolution:**
1. **P2 — missing metric scope accepted:** `validateScope` only compared when `actual !== undefined`. **Resolved in `f73ea6b545`:** missing/non-record scope now fails; test added (missing scope case).
2. **False-positive risk — self-asserted current candidate:** **Resolved in `f73ea6b545`:** current candidate SHA must match manifest `provenance.worktreeHead`.
3. **False-positive risk — metric SHA only syntax-checked:** **Resolved in `f73ea6b545`:** each metric ref SHA must be covered by a manifest `shaBinding`; unbound-SHA test added.
4. **Policy floor supplied by manifest:** documented limitation; the input manifest is a reviewed artifact and threshold sources are recorded; no hidden floor was invented.
5. **`auth-page.tsx:213` cleanup sign-out missing marker:** **Resolved in `1e007c66`**; auth-page now calls `publishSessionEnded()` after the cleanup sign-out.

## Reviewer B — Code safety, authorization/cache isolation, coverage, ownership

**Verdict:** `385941f` clean marker-key move (no new import cycle, no remaining importer of the moved provider export, authorization unchanged) but one sign-out path missed; `5330da5` reproduced recorded output exactly; two validator paths failed open.

**Findings and resolution:**
1. **P2 — `auth-page.tsx:213` missed sign-out marker:** **Fixed in `1e007c66`.**
2. **P2 — missing ref scope passed:** **Fixed in `f73ea6b545`** with test.
3. **P3 — unbound metric SHA not cross-checked:** **Fixed in `f73ea6b545`** with test.
4. **False-positive risk — negative threshold could PASS:** **Fixed in `f73ea6b545`:** threshold outside 0..1 → UNRESOLVED; test added.
5. **False-positive risk — malformed integrity entries silently dropped:** **Fixed in `f73ea6b545`:** malformed entries produce `integrity-entry-malformed` FAIL; test added.
6. **Crash risk — unreadable artifact/checksum path:** **Fixed in `f73ea6b545`:** read errors become FAIL issues; test added.
7. **Call-site wiring coverage:** shared helper is unit-tested; no DOM harness exists for clicking each sign-out UI in a DB-free test. Static review confirmed all call sites now invoke the shared marker path. Recorded as residual test-coverage gap, not a code defect.
8. **Residual risks:** storage listener accepts `revoked`/`signout` types with no current producer (pre-existing); `cache-sync.test.ts` remains excluded from test-optimize's fast allowlist (run directly with DB-free fast config); no shared infrastructure/dependency/lockfile/package.json changed; no file changed in the active test-optimize range.

## Reviewer disposition

All material code/evaluator findings from both reviewers were addressed before the documentation close. No broad new work was introduced. Residuals are limited to: call-site UI click coverage, pre-existing storage message types, test-optimize fast allowlist classification, and the post-R09 items already listed in 04/06.
