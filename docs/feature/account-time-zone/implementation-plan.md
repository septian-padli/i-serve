# Account Time Zone: Implementation Plan

Each account chooses WIB, WITA or WIT. Decision record: ADR-123.

1. Add `user_profiles.preferred_time_zone` (default `Asia/Makassar`) with a CHECK constraint.
2. Add `preferredTimeZone` to the profile contract.
3. Add a time zone select to Account Settings for both roles.
4. Format every on-screen time through the account zone.
5. Use the zone for Lecturer day buckets, date filters and CSV timestamps.
6. Use the recipient zone in emails; WITA where no account exists.

Out of scope: stored data, server and container time zones, public legal page dates.
