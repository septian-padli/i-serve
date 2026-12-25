9router/opg/subq-savant-1.4-free

# R06.0 validation review (A)

**Verdict: PASS** (minor notes only)

- Counts: `03-cost-breakdown.csv` rows sum to 24 first migrations (S2 1; INV-03 11; S5 1; INV-05 11), 23 replays (11+1+11), 47 total, and 24 schema-drop blocks (23 resets + S2 direct drop). Matches `04-database-lifecycle.md` "Actual observed invocation counts" and `01-report.md` §5.
- Replay-to-first: 0.0421 is the median of per-pair ratios, not 17.135/391.748 = 0.0437 (ratio of medians). Both support "~4.2–4.4%"; wording already says "median ratio". No correction.
- 99 vs 122: 122 = 118 literal + 4 dynamic matches; 99 is stale and not reproducible at HEAD. The "33 reset blocks" provenance is inference, not evidence.
- CAND-029 correctly excludes `database.test.ts` ledger assertion and deliberate historical/backfill replay tests.
- Minor: ledger assertion cited as `database.test.ts:162-182` in 04 and `:172-182` elsewhere.
