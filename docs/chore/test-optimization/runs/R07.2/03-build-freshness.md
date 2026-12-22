# R07.2 — Build Freshness

## Fingerprint contract

`FINGERPRINT_VERSION = r07.2a-v1`. Key = SHA-256 over:

- Working-tree content of non-test `src/**` files (path, size, executable bit, content hash).
- Root build inputs: `package.json`, `bun.lock`, `tsconfig.json`, `next-env.d.ts`, `next.config.*`, `postcss.config.*`, `middleware.ts`/`proxy.ts`/`instrumentation.ts` when present.
- Toolchain: Bun, resolved installed Next version, platform, architecture.
- Build-affecting environment using **`@next/env` `loadEnvConfig`** with `forceReload`, matching Next precedence (`.env` < `.env.production` < `.env.local` < `.env.production.local`), process-env override and dotenv expansion. Process env is saved/restored after loading. Only effective `NEXT_PUBLIC_*`, `NEXT_TELEMETRY_DISABLED` and `NEXT_PRIVATE_BUILD_WORKER` values are hashed; plaintext values are never stored.

Intentional exclusions: `*.test.*`, `*.spec.*`, `__tests__/` under `src`; docs/e2e/runtime outputs. Public files hash separately into `runtimeAssetsHash` (fresh-server adoption, no forced rebuild). Deletions/renames change the file set/path hash. No HEAD, git-status, mtime, BUILD_ID or existence shortcut is used for freshness.

## Manifest and transaction

Manifest: `.next/iserve-build-manifest.json`, mode `0600`, schema 1. Records fingerprint version, build key, runtime asset hash, file counts, BUILD_ID, build time, root/distDir, toolchain, critical metadata hashes, and an `artifactTree` hash/count over `.next/static` and `.next/server/app`.

`bun run build` acquires the worktree artifact guard, removes any prior manifest, hashes inputs, runs `next build`, recomputes inputs and rejects mutation, atomically publishes the manifest, then runs `test:artifacts` with a held-guard marker. Any failure removes the manifest. Managed E2E holds the same guard for its full lifetime.

## Correction from review

Original implementation manually parsed `.env*` in wrong precedence order and without Next interpolation. Replaced with `@next/env` loader; regression tests cover `.env.local` overriding `.env.production` and `$VAR`/`${VAR}` expansion. Measured final overhead: **106.0 ms** fingerprint and **361.5 ms** manifest + artifact-tree verification (2088 files under `.next/static` + `.next/server`).
