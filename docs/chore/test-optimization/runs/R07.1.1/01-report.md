# R07.1.1 — Infrastructure Locking, Interruption and Recovery Hardening

**Status:** READY FOR REVIEW — R07.1.1 (owner acceptance not claimed)
**Run:** R07.1.1 (R07.2 implementation not started; R07.3+ not started)
**Branch:** `test-optimize`
**Starting HEAD:** `175debdb04ec293fe84f6fe3f741f5056e2899dd7d07507c446af82c029633c7`
**Changed scope:** test-environment scripts and pure test coverage only; no production application, schema, migration, API contract, dependency, CI, development Compose, environment file or development infrastructure change.

## Outcome

Hardened HARD-01 through HARD-05 from the external review of R07.1:

- **HARD-01 — confirmed and fixed.** The previous lock/lease release and stale-reclamation protocols renamed the canonical path before token verification, creating a window where a live owner's lock/lease could be temporarily unavailable or displaced by a late old handle. Replaced with OS `flock` guard serialization plus token-verified atomic unlink; canonical lock/lease files are never renamed or overwritten.
- **HARD-02 — confirmed and fixed/validated.** Runner interruption now tracks the original signal, bounds child shutdown (SIGINT/SIGTERM forward, 5s grace, then direct-child SIGKILL), waits for the child before dropping the disposable database, releases the lease only after child/DB/record cleanup, keeps cleanup failures visible, and fails closed on stale/ambiguous state. Real SIGINT, SIGTERM and SIGKILL scenarios were executed against a running t1 and a disposable probe test.
- **HARD-03 — completed.** A fresh independent safety reviewer (Agent F) reviewed the integrated diff twice (initial `CORRECTIONS_REQUIRED`; follow-up verdict recorded in `07-independent-review.md`). A fresh independent architecture challenger (Agent G) reviewed R07.2-PREP.
- **HARD-04 — confirmed and fixed.** Docker published-port verification now uses structured `docker inspect` JSON with fail-closed parsing for malformed, missing, empty, unexpected, duplicate, multiple or non-loopback bindings. Ownership inspect parsing fails closed on malformed entries, missing names and mismatched resources.
- **HARD-05 — measured.** Lightweight overhead attribution recorded in `06-overhead-measurements.csv`; no permanent instrumentation added.

No owner acceptance is claimed. No automatic authorization of future runs is implied.

## Public commands

Unchanged: `test:env:up|status|doctor|down|reset|storage-smoke` and `ISE_TEST_ENV=t1 bun run test:unit -- <paths>`. Exit codes remain 0/1/2.

## Runtime validation summary

| Check | Result |
|---|---|
| V0 baseline | t1 absent; pre-existing developer containers healthy and unchanged; no 5600–5799 listeners; disk 36 GiB free; swap 3077.94/4096 MiB used |
| V1 pure regression | 137 pass / 0 fail / 554 expect across 15 files before shutdown-test addition; final 143 pass / 0 fail / 587 expect across 16 files; targeted fast 89 pass |
| V2 single t1 startup | `up t1` 7.05 s; generation `3f2ad37f`; PostgreSQL 127.0.0.1:5600; doctor ok; identity `7721907099271270443`; lease none |
| V3 SIGINT | exit 130; child dead; disposable DB dropped; SMTP closed; lease/run record cleared |
| V3 SIGTERM | exit 143; same cleanup verified |
| V3 SIGKILL | runner exit 137; child survived; SMTP closed; DB remained; lease stale; run record retained; next run refused fail-closed while child alive; after verified child stopped next run recovered DB/lease/record and passed |
| V3 repeated signals / early setup | exit 130 once; no duplicate cleanup; DB/lease/record clean; early-setup interrupt left no stale resources |
| V4 banner DB regression | 11 pass / 0 fail / 58 expect; 2.724 s first, 2.504 s final after shutdown refactor; disposable DB cleaned |
| V5 overhead | Lifecycle lock 3.735 ms median; lease 3.692 ms; registry 0.05 ms; ownership inspection 166.507 ms; PG identity 6.259 ms; runner context acquire+release 265.412 ms median |
| V6 static | Typecheck 0 errors; targeted ESLint/Prettier pass; `git diff --check` pass |
| V7 cleanup | t1 stopped/reset; no run-created containers, volumes, networks, listeners, leases, run records or guard files remain; developer containers unchanged |

Failed attempts and corrections are recorded in `05-validation.md` (missing `sleep()` return; review-driven fixes for run-record TOCTOU, ambiguous recovery, guard timeout, ownership parser, shutdown regression tests; test expectation updates).

## Reports

- [`02-change-inventory.md`](02-change-inventory.md)
- [`03-locking-and-ownership.md`](03-locking-and-ownership.md)
- [`04-interruption-recovery.md`](04-interruption-recovery.md)
- [`05-validation.md`](05-validation.md)
- [`06-overhead-measurements.csv`](06-overhead-measurements.csv)
- [`07-independent-review.md`](07-independent-review.md)
- [`08-known-limitations.md`](08-known-limitations.md)
