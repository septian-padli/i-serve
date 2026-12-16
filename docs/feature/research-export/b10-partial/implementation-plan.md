# B10 Partial — Implementation Plan

1. Reproduce and fix the missing `synthetic = true` predicate in the export query.
2. Replace the export projection with the provisional minimized allowlist; remove names, slugs and other direct identifiers.
3. Add an export-scoped HMAC pseudonymizer with a random per-export key and no retained mapping.
4. Harden CSV formula neutralization for leading whitespace/control characters and verify round-trips with an RFC 4180 parser.
5. Replace silent row truncation with an explicit 413 `PAYLOAD_TOO_LARGE` completeness check.
6. Update the Lecturer export UI to distinguish policy-pending, synthetic success, invalid filters, size limit and server/network failure.
7. Verify disabled, unauthorized, synthetic-only, mixed-provenance, filter, date, injection and size-limit cases; keep real-participant export blocked.
