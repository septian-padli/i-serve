# Current-state audit

Baseline: [dev at 36fc7f2b](README.md). Targeted source review and decision records. Server environment values, database contents and behavior under real traffic are unverified.

## Findings

| ID | Evidence | Consequence and action |
|---|---|---|
| F01 | [Configuration](../../../src/infrastructure/ai/config.ts) and [runtime](../../../src/infrastructure/ai/runtime.ts) resolve four capabilities. Missing real credentials fail configuration. | Reuse the provider boundary. Capture the effective adapter used for each operation, including overrides. |
| F02 | [Staging template](../../../deploy/staging/.env.example) selects mock and permits synthetic production runtime. [Deployment guidance](../../DEPLOYMENT.md) describes a disposable demo. | Inspect actual web, realtime and worker configuration. Disable demo reset access before retaining UAT records. |
| F03 | [Make targets](../../../Makefile), [package scripts](../../../package.json) and [seed stages](../../../scripts/database/seed-stage.ts) combine local fixtures, assets, configuration and QA history. | Separate reusable initialization from fixture generation. Preserve existing local safeguards. |
| F04 | [Session creation](../../../src/features/conversation/session-lifecycle.ts), [policy gate](../../../src/features/conversation/policy-gate.ts) and [provenance](../../../src/features/conversation/synthetic-provenance.ts) use registered version tuples. | Do not infer trusted QA use from the selected lesson. Exercise real users and fixtures on identical material. |
| F05 | [Consent service](../../../src/features/privacy/research-consent.ts) and ADR-108 protect participant processing. | Preserve the ledger, withdrawal behavior and version checks across asynchronous processing. |
| F06 | [Activity](../../../src/worker/handlers/assess-activity.ts) and [vocabulary](../../../src/worker/handlers/assess-vocab.ts) consume session classification. ADR-107 documents provisional scoring. | Separate evidence quality, rubric approval and formula selection. Keep withholding where approval is absent. |
| F07 | [Conversation worker](../../../src/worker/handlers/assess-conversation.ts) is a separate execution point. | Trace the job from submission to terminal write. Verify effective provider after a restart. |
| F08 | ADR-076 and ADR-108 in [Decisions](../../DECISIONS.md) describe synthetic CSV filtering and the 5,000-row cap. | Preserve the query boundary. An enabled export switch cannot establish research eligibility. |
| F09 | ADR-042 removed dashboard notices. [Run 7.1](../release-validation/run-7-1/regression-evidence.md) records offline regression. | Audit remaining visible labels in both locales and check old evidence against the new candidate. |

## Complete the inventory in UA-01

Run from the repository root. These read-only searches are starting points. Include relevant aliases, generated contract sources and callers discovered along the way.

```bash
git rev-parse HEAD
git status --short
git grep -nEi 'synthetic|provenance|withheld|provisional' -- src scripts drizzle
git grep -nE 'AI_(PROVIDER|LIVE|EVALUATOR|SPEECH|TTS)_MODE|ALLOW_SYNTHETIC|ENABLE_SYNTHETIC_CSV_EXPORT' -- src scripts deploy .github Makefile .env.example
git grep -nEi 'synthetic|mock|demo' -- tests e2e
```

Classify each affected path as **keep**, **simplify**, **replace** or **retire after verification**. Record the reader, writer, invariant, owner and test ID. Distinguish AI mocks from storage, mail and authentication stubs. Follow SQL views, analytics, cached responses, downloads, localized copy and background jobs. Never perform a global rename or delete by keyword.

A complete inventory accounts for each data-writing entry point and each downstream use. Preserve unrelated historical documents. Reconcile any difference from this table before changing behavior.
