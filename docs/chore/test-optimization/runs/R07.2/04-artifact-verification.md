# R07.2 — Artifact Verification

## Integrated checks

`bun run test:artifacts` retains the eight structural/bundle-boundary checks. On every managed reuse, `inspectBuildFreshness`/`assertFreshBuild` verifies:

- Strict manifest schema, version, worktree root and current content key.
- BUILD_ID provenance and critical metadata files (BUILD_ID, build/routes/app-path-routes/prerender/required-server-files manifests) with size + SHA-256.
- `artifactTree`: recomputed count and SHA-256 inventory over `.next/static` and the entire `.next/server` tree (including `server/chunks` and server-root manifests) (files, sizes, modes, content hashes). Deleting/corrupting a referenced chunk or server page fails before any database/server starts.

Build-time full boundary checks cover manifest completeness/references; critical metadata plus the static/server tree are reverified on reuse. Manifest contents are parsed as data only; generated JavaScript is not executed to parse untrusted manifests. Large `.next/cache` and `.next/dev` are not part of the production artifact tree.

`test:artifacts` acquires the shared artifact guard when run directly; the build wrapper passes a held-guard marker to avoid duplicate locking. `bun run start` uses `scripts/test/start-production.ts`, which holds the same guard while serving (managed Playwright skips the wrapper lock because the runner already holds it).

## Relocation preparation

`.next` total is **1.6 GiB**, of which `.next/dev` is ~1.4 GiB and `.next/cache` 146 MiB; the production artifact (server/static/metadata) is ~60 MiB. `.next` alone is still insufficient for relocation (needs public/config/package/runtime dependencies and mutable cache isolation). No relocation implemented (R07.2B deferral); no developer `.next` content was intentionally deleted beyond canonical build replacement.
