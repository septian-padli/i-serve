export const INVALIDATION_RESOURCES = [
  'unit',
  'scenario',
  'catalog',
  'banner',
  'student-progress',
  'student-history',
  'result',
  'lecturer-units',
  'lecturer-unit',
  'lecturer-scenario',
  'lecturer-results',
  'lecturer-users',
  'lecturer-user',
  'lecturer-banners',
  'lecturer-statistics',
  'lecturer-lookups',
  'student-results',
] as const;

export type InvalidationResource = (typeof INVALIDATION_RESOURCES)[number];
