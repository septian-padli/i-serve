import { CURRENT_USER_SOURCE_ID } from './current-user';
import { HEALTH_SOURCE_ID } from './health';
import { PROBLEM_SOURCE_ID } from './problem';

/** Runtime DTOs implemented so far, each tied to its canonical JSON Schema URN. */
export const dtoSourceIds = {
  currentUser: CURRENT_USER_SOURCE_ID,
  health: HEALTH_SOURCE_ID,
  problem: PROBLEM_SOURCE_ID,
} as const;

export type DtoName = keyof typeof dtoSourceIds;
