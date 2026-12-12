/**
 * Renders an email expiry (or any instant) as `DD-MM-YYYY HH:MM`.
 *
 * Every transactional email presents time in UTC, so the helper reorders the
 * ISO-8601 UTC fields instead of inheriting the server locale or time zone.
 * The caller keeps the explicit `UTC` label next to the value.
 */
export function formatEmailTimestamp(value: Date): string {
  const iso = value.toISOString(); // 2026-12-19T13:30:00.000Z
  return `${iso.slice(8, 10)}-${iso.slice(5, 7)}-${iso.slice(0, 4)} ${iso.slice(11, 16)}`;
}
