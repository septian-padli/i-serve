'use client';

import { createContext, useContext } from 'react';
import { DEFAULT_TIME_ZONE, type TimeZone } from '@/lib/time-zone';

/** Provided by the protected shell; pages without an account get the default. */
export const TimeZoneContext = createContext<TimeZone>(DEFAULT_TIME_ZONE);

export function useTimeZone(): TimeZone {
  return useContext(TimeZoneContext);
}
