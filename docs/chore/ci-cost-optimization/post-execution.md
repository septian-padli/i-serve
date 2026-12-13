# CI Cost Optimization — Post-Execution (`chore/ci-cost-optimization`)

> Date: 2026-12-12 | Status: implemented, awaiting first GitHub run for end-to-end timing
> Authority: [AGENTS.md](../../../AGENTS.md), [DEPLOYMENT.md](../../DEPLOYMENT.md) §6, [DECISIONS.md](../../DECISIONS.md) `ADR-048`

---

## 1. Delivered

| #   | Change                                                                                         | File                                 |
| --- | ---------------------------------------------------------------------------------------------- | ------------------------------------ |
| 1   | Trigger consolidation: `pull_request` + `workflow_call` only; push triggers removed            | `.github/workflows/quality.yml`      |
| 2   | Markdown-only pull requests skip the suite (`paths-ignore: '**/*.md'`)                         | `.github/workflows/quality.yml`      |
| 3   | Playwright browser cache keyed on `bun.lock`                                                   | `.github/workflows/quality.yml`      |
| 4   | GHA build cache `mode=min`; zstd/OCI image layers                                              | `.github/workflows/deploy.yml`       |
| 5   | `.next/cache` dropped from the runner image                                                    | `Dockerfile`                         |

`docs/DEPLOYMENT.md` §6 and `ADR-048` describe the new behaviour.

## 2. Verified Evidence

### Workflow correctness

```
$ actionlint -color .github/workflows/quality.yml .github/workflows/deploy.yml
actionlint exit=0     # no findings
```

Actionlint first rejected the draft `compression:` / `oci-mediatypes:` inputs; the exporter inputs of
`docker/build-push-action@v6` are confirmed by its published `action.yml` (neither exists there), so
both are passed through `outputs: type=image,compression=zstd,oci-mediatypes=true`.

```
$ bun run format:check
All matched files use Prettier code style!   # includes .github
```

### zstd + OCI layers actually produced

Local buildx push to a throwaway registry using the exact exporter string, plus the repo's `tags`
semantics:

```
$ docker buildx build --push --output type=image,compression=zstd,oci-mediatypes=true \
    --tag 127.0.0.1:5055/probe:1 .
#8 pushing manifest for 127.0.0.1:5055/probe:1@sha256:d823… done

# manifest index: application/vnd.oci.image.index.v1+json
# platform manifest: application/vnd.oci.image.manifest.v1+json
# layer: application/vnd.oci.image.layer.v1.tar+zstd
```

The tag resolved through the explicit `type=image` output, so `tags:` and the digest output of the
action keep working.

### Image still builds and serves

```
$ docker build -t iserve-ci-probe .
#30 DONE 20.7s            # build complete

$ docker run --rm --entrypoint sh iserve-ci-probe -c 'ls -d /app/.next/cache'
ls: cannot access '/app/.next/cache': No such file or directory

$ docker run -d -e BETTER_AUTH_SECRET=… iserve-ci-probe  # then:
$ curl -s http://127.0.0.1:3123/api/health
{"status":"ok"}           # HTTP 200, "Ready in 185ms"
```

### Size impact

```
# builder stage WITH the cache (unmodified build command)
168M    /app/.next
117M    /app/.next/cache

# runner stage after `RUN bun run build && rm -rf .next/cache`
51M     /app/.next
```

## 3. Measured Baseline (before)

| Item                 | Value  | Source                        |
| -------------------- | ------ | ----------------------------- |
| Quality job          | 4m37s  | run `48957084013`             |
| Deploy run           | 13m20s | run `48957084064`             |
| Docker cache export  | 150.9s | run `48957084064` build log   |
| VPS `docker pull`    | 185s   | run `48957084064` deploy log  |
| Duplicate executions | ~40%   | 9 duplicated SHAs in 22 runs  |

## 4. Expected Effect (to be confirmed by the first run)

- One verification per commit: the push + pull request pair collapses to a single run.
- Push to `staging`/`main` no longer runs Quality twice (standalone plus deploy gate).
- Docker build cache export drops from ~151s to a few seconds; `bun install` and `next build` now
  run every deploy (~55s) because intermediate layers are no longer cached.
- Image payload shrinks by ~117MB uncompressed before zstd, so the VPS pull should fall well below
  185s.

## 5. Not Verified Here

The first real workflow run (timings, cache hit rate, pull duration) is unverified because no push
or pull request was made in this change. This document must be updated with the observed run IDs and
durations once that run exists.

## 6. Rollback

Revert the commit. No schema, API, environment-variable or VPS-side change is involved; images
consumed so far remain valid either way.
