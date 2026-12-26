/**
 * Account time zones (ADR-123). Instants are stored and transported in UTC;
 * only presentation and calendar-day boundaries use these zones. None of them
 * observes daylight saving, so fixed offsets are exact.
 */
export const TIME_ZONES = [
  'Asia/Jakarta',
  'Asia/Makassar',
  'Asia/Jayapura',
] as const;

export type TimeZone = (typeof TIME_ZONES)[number];

/** Also used wherever no account exists yet, such as Lecturer invitations. */
export const DEFAULT_TIME_ZONE: TimeZone = 'Asia/Makassar';

export const TIME_ZONE_LABELS: Record<TimeZone, 'WIB' | 'WITA' | 'WIT'> = {
  'Asia/Jakarta': 'WIB',
  'Asia/Makassar': 'WITA',
  'Asia/Jayapura': 'WIT',
};

const OFFSET_HOURS: Record<TimeZone, number> = {
  'Asia/Jakarta': 7,
  'Asia/Makassar': 8,
  'Asia/Jayapura': 9,
};

const HOUR_MS = 3_600_000;
const DATE_ONLY_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

export function toTimeZone(value: unknown): TimeZone {
  return TIME_ZONES.find((zone) => zone === value) ?? DEFAULT_TIME_ZONE;
}

/** A Date whose UTC fields read as the wall clock in `zone`. */
export function wallClock(instant: Date, zone: TimeZone): Date {
  return new Date(instant.getTime() + OFFSET_HOURS[zone] * HOUR_MS);
}

/** ISO 8601 with the zone offset, for example 2026-12-27T06:00:00.000+07:00. */
export function toOffsetIsoString(instant: Date, zone: TimeZone): string {
  const local = wallClock(instant, zone).toISOString().slice(0, -1);
  return `${local}+0${OFFSET_HOURS[zone]}:00`;
}

/** Calendar date (YYYY-MM-DD) in `zone`, shifted by `daysDelta` days. */
export function zonedDateString(
  zone: TimeZone,
  daysDelta = 0,
  now: Date = new Date(),
): string {
  const local = wallClock(now, zone);
  local.setUTCDate(local.getUTCDate() + daysDelta);
  return local.toISOString().slice(0, 10);
}

function zonedMidnight(
  value: string,
  zone: TimeZone,
  daysDelta: number,
): string | undefined {
  const match = DATE_ONLY_RE.exec(value);
  if (!match) return undefined;
  const utc = Date.UTC(
    Number(match[1]),
    Number(match[2]) - 1,
    Number(match[3]) + daysDelta,
  );
  if (Number.isNaN(utc)) return undefined;
  return new Date(utc - OFFSET_HOURS[zone] * HOUR_MS).toISOString();
}

/** UTC instant at which the calendar date starts in `zone`. */
export function startOfZonedDate(
  value: string,
  zone: TimeZone,
): string | undefined {
  return zonedMidnight(value, zone, 0);
}

/** UTC instant at which the following calendar date starts in `zone`. */
export function exclusiveEndOfZonedDate(
  value: string,
  zone: TimeZone,
): string | undefined {
  return zonedMidnight(value, zone, 1);
}
