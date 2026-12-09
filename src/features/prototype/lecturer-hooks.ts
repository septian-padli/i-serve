'use client';
import { usePrototype } from './provider';
import type { PrototypeLecturerScenarioConfig } from './types';

/** Lecturer-only selector; keeps configuration access out of Student chunks. */
export function useLecturerScenarioConfig(
  scenarioSlug: string,
): PrototypeLecturerScenarioConfig | undefined {
  return usePrototype().state.lecturerScenarioConfigs?.[scenarioSlug];
}
