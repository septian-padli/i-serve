'use client';

import { usePrototype } from './provider';
import type {
  PrototypeActions,
  PrototypeLecturerScenarioConfig,
  PrototypeResult,
  PrototypeScenario,
  PrototypeSession,
  PrototypeStatistics,
  PrototypeUnit,
  PrototypeUser,
} from './types';

export function useUnits(): readonly PrototypeUnit[] {
  return usePrototype().state.units;
}

export function useUnit(unitSlug: string): PrototypeUnit | undefined {
  return useUnits().find((unit) => unit.slug === unitSlug);
}

export function useScenarios(unitSlug?: string): readonly PrototypeScenario[] {
  const scenarios = usePrototype().state.scenarios;
  return unitSlug === undefined
    ? scenarios
    : scenarios.filter((scenario) => scenario.unitSlug === unitSlug);
}

export function useScenario(
  scenarioSlug: string,
): PrototypeScenario | undefined {
  return usePrototype().state.scenarios.find(
    (scenario) => scenario.slug === scenarioSlug,
  );
}

export function useLecturerScenarioConfig(
  scenarioSlug: string,
): PrototypeLecturerScenarioConfig | undefined {
  return usePrototype().state.lecturerScenarioConfigs[scenarioSlug];
}

export function useSessions(): readonly PrototypeSession[] {
  return usePrototype().state.sessions;
}

export function useSession(sessionSlug: string): PrototypeSession | undefined {
  return useSessions().find((session) => session.slug === sessionSlug);
}

export function useResults(): readonly PrototypeResult[] {
  return usePrototype().state.results;
}

export function useUsers(): readonly PrototypeUser[] {
  return usePrototype().state.users;
}

export function useStatistics(): PrototypeStatistics {
  return usePrototype().state.statistics;
}

export function usePrototypeActions(): PrototypeActions {
  return usePrototype().actions;
}
