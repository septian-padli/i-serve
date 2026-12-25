# Per-Account Sign-In Limit — Implementation Plan

Goal: a class can sign in, register, resend verification and reset passwords together, while password guessing stays limited per account. Decisions and edge cases: [ADR-119](../../DECISIONS.md).

1. Turn off the shared library limiter on the five affected paths.
2. Reserve one of ten wrong-password slots per email in a fifteen-minute window; clear on success or password reset.
3. Explain the wait on the sign-in page; show a generic wait message when the ingress refuses a request.
4. Cover the class scenario and every edge case with tests; update the owning documents.
