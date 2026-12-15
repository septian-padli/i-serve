# B09/B12 Minor Remediation — Implementation Plan

1. Reproduce the per-Student `non_scored_sessions` NULL behavior and enforce `total - scored` with the same scored predicate used by summary/activity metrics.
2. Add regression coverage for missing, pending, processing, withheld, failed, completed-zero and completed-score assessment states.
3. Add truthful `tableLimits` metadata for bounded Lecturer unit and Student tables, preserving the 100-row cap.
4. Add dashboard notices for truncated unit/student rows and bounded recent-activity previews; preserve authorized list navigation and reporting filters.
5. Verify no regression to participation counts, completion semantics, score-series separation, synthetic/real separation or C12 restrictions.
