# R07.2 — Executive Summary

**Status:** R07.2A `READY FOR REVIEW`; R07.2B `DEFERRED_WITH_EVIDENCE`.
**Scope:** Application lifecycle, content-based build reuse, managed t1 E2E isolation, conditional warm-standby decision. No R07.3, R07.4, R08 or R09 work.
**Starting revision:** `test-optimize` at `a2dd307d239e2c0bc805d0781e98925274c6a90c7880da06e5b78116f758a153`.

## Delivered

- Content-keyed production manifest using isolated `@next/env` production loader semantics, atomic publish, critical metadata hashes and artifact-tree hash over `.next/static` + `.next/server`.
- `bun run build` wrapper rejects input mutation and verifies boundaries before publication; `test:artifacts` and guarded `bun run start` share the artifact guard.
- Managed t1 E2E: exclusive lease, fresh disposable DB, migrations/direct seeds before Playwright, run-unique Lecturer, app DB identity + cookie prefix assertion, realtime identity before browser/dashboard fixture seeding, unique loopback ports, per-run output/evidence/screenshot dirs, graceful webServer SIGTERM shutdown, port-closure confirmation before DB drop.
- Playwright safety: `reuseExistingServer:false`, loopback host, `ENABLE_QUEUE_DISPATCH:false` for app/realtime, managed override rejection/scrub.
- Isolated regression coverage, focused live validation, independent reviewer findings corrected across two re-review rounds.

## Measured final outcome

- Required final rebuild after artifact-tree correction: **8.66 s internal / 8.83 s wall**, build key `57bde6d37e5a`, `BUILD_ID` `6nt24hGtR9KpL-PpziDsR`; artifact-tree 2088 files over `.next/static,.next/server`.
- Fresh managed E2E: **21.79 s** total; child **19.08 s**; startup-to-setup-start **1.38 s**; HTTP fixtures **13.55 s**; 1 test passed.
- Build-reuse managed E2E: **21.81 s** total; child **18.96 s**; manifest unchanged; 1 test passed.
- Freshness fingerprint **106 ms**; manifest + artifact-tree verification **361.5 ms**.
- Grouped regressions final: **181 pass / 0 fail / 718 expect across 21 files**; `test:artifacts` 8 checks passed.
- R07.2B deferred: startup/readiness ~1.4 s below 2 s guideline; HTTP fixture setup dominates; production artifact ~60 MiB (total `.next` 1.6 GiB includes `.next/dev` ~1.4 GiB).

## Boundary

No R07.2B warm server, relocation, shared cache, extra environment, scheduler or production feature change implemented. Owner acceptance not claimed.
