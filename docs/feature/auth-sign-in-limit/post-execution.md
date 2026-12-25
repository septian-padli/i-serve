# Per-Account Sign-In Limit — Post-Execution

- **Delivered:** the plan above, plus a database pool increase from 10 to 40. The 40-student test exposed a Bun 1.3.14 driver defect: once concurrent work exceeded the pool, sign-up failed or stalled.
- **Verified:** 40 simultaneous sign-ups, resends, recovery requests, reset attempts and sign-ins; limits, parallel guesses, unlock and invalid input in `tests/auth/sign-in-limit.test.ts`; the related database suites; sign-in, registration, verification and recovery browser journeys. Mail delivery was faked.
- **Known failure, unchanged:** the Garage marker check for `deploy-scripts.test.ts` in `tests/test-env/scheduler-inventory.test.ts`.
- **Open:** the ingress limit on `/api/auth/*` (project owner, before deployment) and a Bun upgrade, which a driver-only reproduction shows would remove the pool defect.
