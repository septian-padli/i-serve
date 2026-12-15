# B05 Vocab Focus Learning Flow — Implementation Plan
> Baseline: `learning-refinement` working tree | Issue: [#42](https://github.com/septian-padli/i-serve/issues/42) | Status: mock-based MVP implemented; B01/A04/A09/B07 dependencies remain.

## Approved MVP decisions
- No Conversation prerequisite.
- Lecturer-configurable item count, minimum score, maximum academic attempts, reference audio requirement and replay allowance.
- Randomized selection prioritizes unused vocabulary; an exhausted pool renews without duplicates inside one session.
- Reference audio is required, reviewed and source-matching for the new flow.
- Student answer is a recorded pronunciation attempt; technical failure never consumes an academic attempt.
- Valid below-threshold attempts consume an academic allowance and allow retry until the configured limit.
- Exhausted items resolve without being marked passed; progression then continues.
- Final scoring formula remains A09-owned and final presentation remains B07-owned.

## Implementation slices
1. Reuse the B02 generation pipeline and publication readiness.
2. Add durable vocab selection cycles and source-stable `referenceKey` history.
3. Add stable creation/answer idempotency and backend-authoritative recovery.
4. Add editable Lecturer settings and Student recording/preview/retry controls.
5. Gate provisional aggregation to explicitly synthetic sessions.
6. Verify with API tests and Chromium fake-microphone E2E.
