# Meet the Guest Live View Hardening — Implementation Plan

Scope approved by the project owner on 2026-12-25 (`ADR-120`):

1. Remove the placeholder transcript; hide the toggle unless `ENABLE_TRANSCRIPT_DELTA=true`.
2. Show the simulated-turn control only for the mock live provider; offer a microphone retry.
3. Reconnect the same session at most three times, then offer Try again or Exit, with no automatic assessment.

No database or API contract change.
