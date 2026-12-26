import {
  DEFAULT_TIME_ZONE,
  TIME_ZONE_LABELS,
  wallClock,
  type TimeZone,
} from '../../lib/time-zone';

/**
 * Renders an email expiry (or any instant) as `DD-MM-YYYY HH:MM WITA`.
 *
 * The zone comes from the recipient's account (ADR-123), never from the server
 * locale. Recipients without an account yet get the default zone.
 */
export function formatEmailTimestamp(
  value: Date,
  timeZone: TimeZone = DEFAULT_TIME_ZONE,
): string {
  const iso = wallClock(value, timeZone).toISOString();
  const date = `${iso.slice(8, 10)}-${iso.slice(5, 7)}-${iso.slice(0, 4)}`;
  return `${date} ${iso.slice(11, 16)} ${TIME_ZONE_LABELS[timeZone]}`;
}
