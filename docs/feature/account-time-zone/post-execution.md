# Account Time Zone: Post-Execution

## Delivered

- Migration `0022_account_time_zone` and the `preferredTimeZone` profile field.
- `src/lib/time-zone.ts` as the single conversion point, provided to the UI by the protected shell.
- Account Settings select; zoned screens, dashboard buckets, filters, CSV and emails.

## Key decisions

- The three zones have no daylight saving, so fixed offsets are used.
- The query cache is cleared after a zone change because cached lists were bucketed for the old zone.

## Verification

- Local typecheck, lint, format, contract checks, production build and artifact checks passed.
- `test:fast` and the database, auth, results, integration, conversation, activity, vocab-focus and learning-content suites passed against temporary PostgreSQL and Garage containers.

## Open

- Real email delivery and a staging migration have not been exercised.
