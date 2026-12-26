import { describe, expect, test } from 'bun:test';
import {
  exclusiveEndOfZonedDate,
  startOfZonedDate,
  toOffsetIsoString,
  toTimeZone,
  zonedDateString,
} from './time-zone';

describe('account time zones', () => {
  // 06:00 WIB on 27 December is still 26 December in UTC.
  const instant = new Date('2026-12-26T23:00:00.000Z');

  test('renders the same instant with each zone offset', () => {
    expect(toOffsetIsoString(instant, 'Asia/Jakarta')).toBe(
      '2026-12-27T06:00:00.000+07:00',
    );
    expect(toOffsetIsoString(instant, 'Asia/Makassar')).toBe(
      '2026-12-27T07:00:00.000+08:00',
    );
    expect(toOffsetIsoString(instant, 'Asia/Jayapura')).toBe(
      '2026-12-27T08:00:00.000+09:00',
    );
  });

  test('starts and ends a calendar day at local midnight', () => {
    expect(startOfZonedDate('2026-12-27', 'Asia/Makassar')).toBe(
      '2026-12-26T16:00:00.000Z',
    );
    expect(exclusiveEndOfZonedDate('2026-12-31', 'Asia/Jayapura')).toBe(
      '2026-12-31T15:00:00.000Z',
    );
    expect(startOfZonedDate('not-a-date', 'Asia/Jakarta')).toBeUndefined();
  });

  test('picks the calendar date of the zone and defaults to WITA', () => {
    const lateEvening = new Date('2026-12-26T16:30:00.000Z');
    expect(zonedDateString('Asia/Jakarta', 0, lateEvening)).toBe('2026-12-26');
    expect(zonedDateString('Asia/Makassar', 0, lateEvening)).toBe('2026-12-27');
    expect(zonedDateString('Asia/Makassar', -6, lateEvening)).toBe(
      '2026-12-21',
    );
    expect(toTimeZone('Europe/London')).toBe('Asia/Makassar');
  });
});
