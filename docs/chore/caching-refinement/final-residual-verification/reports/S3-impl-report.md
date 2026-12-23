Changed: `e2e/r02-catalog.spec.ts` only. Diff stat: `1 file changed, 192 insertions(+)` (`192 0 e2e/r02-catalog.spec.ts`).

New tests, all in `R02 catalog projection and security states`:

- `unit detail committed after mount validates access before display` (A): holds the first unit data GET, returns to catalog, remounts with empty cache, releases the commit, then holds the post-commit access validation. Asserts heading hidden while access pending, visible after release, and exactly 1 unit detail data GET.
- `each warm remount runs a fresh access validation without a data GET` (B): two away/back cycles; each remount logs ≥1 access request and zero data GETs.
- `focus revalidation hides warm catalog content until access resolves` (C): latches the next catalog access request on a `focus` event; asserts cards hidden while pending, six cards after release, no data GET.
- `leaving during pending validation surfaces no catalog error and remount revalidates` (D): holds catalog revalidation, navigates to `/app`, asserts dashboard visible with no catalog error/retry, releases, returns, asserts six cards and an access count increase.

All use `Promise.withResolvers` gates, no sleeps, with `finally` gate resolution and `unroute`. No tests, builds or servers were run, per instruction; no Prettier binary is installed locally, so formatting was matched manually to the file's existing style.
