# Open Practice Access — Implementation Plan

Decision record: `ADR-118`. Scope: application code, tests and documentation on `dev`; no deployment.

1. Remove synthetic provenance checks from session creation, publication, workers, reporting and staging scripts.
2. Remove the rubric approval requirement while keeping the sealed rubric requirement.
3. Return per-question results for Catch the Point and a plain average for Language Boost.
4. Remove the consent API, Settings section and environment variables; add a registration notice linked to the Privacy Policy.
5. Remove the QA allowlist and its environment variables, including from the deployment preflight.
6. Keep `synthetic_provenance` and `research_consents` in the database, unused.
7. Update tests, contracts and documentation.

Unchanged: categorized Catch the Point still requires a finished Meet the Guest session in the same scenario; audio still requires review; Student recordings are not stored permanently.
