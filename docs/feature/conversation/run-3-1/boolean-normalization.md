# RUN 3.1 H3 - R3.1-03 P04 Boolean answer-key normalization

Scope: `parseBooleanReferenceAnswer` and its tests only. No policy, synthetic
evaluation, scoring formula, source academic text or published question data
was changed. Server-side only; reference answers are never returned by student
APIs.

## 1. Complete local true/false key inventory (20 items, 4 conversations)

Source artifacts (tracked local extraction snapshots and academic indexes):
- `docs/materi_client/Catch the Point_UNIT 2 TAKING ORDER.docx.md` (primary)
- `docs/materi_client/Catch the Point_UNIT 5 HANDLING COMPLAINT.docx.md` (primary)
- `docs/academic/catch-the-point-unit-2-taking-order.md` (academic index)
- `docs/academic/catch-the-point-unit-5-handling-complaint.md` (academic index)
- `scripts/database/fixtures/unit-02-taking-order.ts`, `scripts/database/fixtures/unit-05-handling-complaint.ts` (seeded/published fixtures)

All 20 keys across the four scenarios were verified item by item against all
five sources; text differs only in optional trailing period (`True.` vs `True`)
and has identical canonical judgment and explanatory suffix.

Formats observed (complete evidenced set):
- `canonical`: `True.` / `True` (7 items)
- `canonical_explanatory_em_dash`: `False — <explanation>` with U+2014 em dash
  and single ASCII spaces (13 items)

Format keys: `C` = canonical, `E` = canonical + ` — ` explanatory suffix.
Ambiguity class `none` means leading canonical token plus evidenced separator;
all suffixes are explanatory text, none begins with a contradictory judgment.
"Old parser" refers to the baseline commit `e9d94b36` behavior (`invalid` for
any explanatory suffix). "Corrected" is `true`/`false` under the allowlist.

| Unit | Scenario | Question ID | Primary source key (verbatim) | Format | Canonical | Ambiguity class | Old parser | Corrected | Researcher decision needed |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Unit 2 | indecisive-guest-dietary-requirements | U2-C1-01 | `False — she prefers something light and cannot tolerate spicy food.` | E | false | none | invalid | false | Approve leading-token + ` — ` suffix allowlist |
| Unit 2 | indecisive-guest-dietary-requirements | U2-C1-02 | `True.` | C | true | none | true | true | None (canonical) |
| Unit 2 | indecisive-guest-dietary-requirements | U2-C1-03 | `False — the substitution is free.` | E | false | none | invalid | false | Approve leading-token + ` — ` suffix allowlist |
| Unit 2 | indecisive-guest-dietary-requirements | U2-C1-04 | `True.` | C | true | none | true | true | None (canonical) |
| Unit 2 | indecisive-guest-dietary-requirements | U2-C1-05 | `False — she wanted the salad first.` | E | false | none | invalid | false | Approve leading-token + ` — ` suffix allowlist |
| Unit 2 | guest-allergy-order-changes | U2-C2-01 | `True.` | C | true | none | true | true | None (canonical) |
| Unit 2 | guest-allergy-order-changes | U2-C2-02 | `False — it contains shrimp paste.` | E | false | none | invalid | false | Approve leading-token + ` — ` suffix allowlist |
| Unit 2 | guest-allergy-order-changes | U2-C2-03 | `False — she eats dairy and eggs but avoids meat, fish and animal-based stock.` | E | false | none | invalid | false | Approve leading-token + ` — ` suffix allowlist |
| Unit 2 | guest-allergy-order-changes | U2-C2-04 | `False — the waiter explained that residual risk remains in the shared kitchen.` | E | false | none | invalid | false | Approve leading-token + ` — ` suffix allowlist |
| Unit 2 | guest-allergy-order-changes | U2-C2-05 | `False — it was cancelled.` | E | false | none | invalid | false | Approve leading-token + ` — ` suffix allowlist |
| Unit 5 | wrong-order-tight-schedule | U5-C1-01 | `True.` | C | true | none | true | true | None (canonical) |
| Unit 5 | wrong-order-tight-schedule | U5-C1-02 | `False — 35 minutes.` | E | false | none | invalid | false | Approve leading-token + ` — ` suffix allowlist |
| Unit 5 | wrong-order-tight-schedule | U5-C1-03 | `False — he accepted Mushroom Pasta.` | E | false | none | invalid | false | Approve leading-token + ` — ` suffix allowlist |
| Unit 5 | wrong-order-tight-schedule | U5-C1-04 | `False — the waiter gave an estimate and promised updates.` | E | false | none | invalid | false | Approve leading-token + ` — ` suffix allowlist |
| Unit 5 | wrong-order-tight-schedule | U5-C1-05 | `True.` | C | true | none | true | true | None (canonical) |
| Unit 5 | disappointing-anniversary-dinner | U5-C2-01 | `True.` | C | true | none | true | true | None (canonical) |
| Unit 5 | disappointing-anniversary-dinner | U5-C2-02 | `False — they arrived after almost 20 minutes.` | E | false | none | invalid | false | Approve leading-token + ` — ` suffix allowlist |
| Unit 5 | disappointing-anniversary-dinner | U5-C2-03 | `False — she wanted them served together.` | E | false | none | invalid | false | Approve leading-token + ` — ` suffix allowlist |
| Unit 5 | disappointing-anniversary-dinner | U5-C2-04 | `False — 20% on the final food subtotal.` | E | false | none | invalid | false | Approve leading-token + ` — ` suffix allowlist |
| Unit 5 | disappointing-anniversary-dinner | U5-C2-05 | `True.` | C | true | none | true | true | None (canonical) |

Counts: 20 canonical true/false items expected, 20 found (7 canonical, 13
explanatory em-dash). True: 7. False: 13. No ambiguous keys, no conflicting
leading values, no malformed or unsupported keys in the local bank.

## 2. Approved-format allowlist (evidenced only)

1. `canonical`: `/^(true|false)\.?$/i` on trimmed input (surrounding whitespace
   allowed; single optional trailing period). Evidenced in 7/20 keys.
2. `canonical_explanatory_em_dash`: `/^(true|false) — (.+)$/i` on trimmed input,
   requiring suffix to contain `[a-z0-9]` and to not begin with `true`/`false`
   as a word. Evidenced in 13/20 keys. Separator is exactly U+2014 with single
   ASCII spaces; suffix is explanatory text only and never participates in the
   judgment.

Everything else fails closed as `invalid`: unsupported separators (`-`, `--`,
`–`, `:`, parentheses), conflicting leading values (`true; false`,
`False — true`), substring accidental matches (`not true`, `untrue`,
`falsehood`, `truly`), empty/whitespace-only, malformed, and natural-language
semantic guesses. No AI, no heuristics, no natural-language inference.

`null`/`undefined` remain `missing`. Original source text and provenance are
untouched; normalization is a strict read of the published key at assessment
time, server-side only.

## 3. Counts before/after and parity

| Metric | Before (e9d94b36) | After |
| --- | --- | --- |
| Normalized from local bank | 7/20 | 20/20 |
| Rejected (`invalid`) from local bank | 13/20 | 0/20 |
| Unresolved / ambiguous from local bank | 0/20 | 0/20 |
| True / False canonical split | 7 / 13 (only canonical scored) | 7 / 13 |

Item-level parity checked in `tests/activity/p04-mixed-answer-assessment.test.ts`
and `tests/learning-content/academic-parity.test.ts` against primary extraction
snapshots, academic indexes and seeded fixtures; all 20 items agree on canonical
value and preserve exact explanatory text.

Rejected categories covered by parser tests (no local bank items rejected):
unsupported separators, conflicting leading or suffix judgments, ambiguous
text, substring traps, empty/malformed, missing keys, multiple trailing
periods, embedded newlines. Genuine incorrect Boolean answers remain incorrect;
Boolean answers never create speaking evidence; comprehension and speaking
evidence remain separated; no final Catch the Point scoring formula was invented
and real-content final scores stay withheld.

## 4. Researcher decisions remaining

1. **Required for academic acceptance of the normalization rule**: confirm the
   evidenced allowlist (`canonical` + `canonical_explanatory_em_dash`) is the
   authoritative representation of the 20 true/false keys for real
   participants. Engineering parity is 20/20 with 0 rejected and 0 unresolved,
   but academic approval of interpreting explanatory suffixes is not granted by
   this implementation.
2. Versioned true/false key representation and comprehension item point
   weighting for real participants remain unapproved (carried over from RUN 3
   `p04-activity-assessment.md`).
3. No final aggregate formula combining comprehension and speaking is approved;
   `mixed_answer_final_formula_unapproved_v1` stays in force for real content.

No ambiguous local key requires an individual key-level researcher decision;
if a future key is outside the allowlist it fails closed as `invalid` with
`mixed_answer_invalid_key_v1` until the researcher supplies an explicit,
evidenced format decision.
