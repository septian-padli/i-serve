'use client';

export interface ConversationLaunchConfig {
  mode: 'mock' | 'replay';
  initiator: 'student' | 'ai';
  replayFile: File | null;
}

const launchConfigStore = new Map<string, ConversationLaunchConfig>();

function makeLaunchConfigKey(unitSlug: string, scenarioSlug: string): string {
  return `${unitSlug}\0${scenarioSlug}`;
}

export function setConversationLaunchConfig(
  unitSlug: string,
  scenarioSlug: string,
  config: ConversationLaunchConfig,
): void {
  launchConfigStore.set(makeLaunchConfigKey(unitSlug, scenarioSlug), config);
}

export function peekConversationLaunchConfig(
  unitSlug: string,
  scenarioSlug: string,
): ConversationLaunchConfig | null {
  return (
    launchConfigStore.get(makeLaunchConfigKey(unitSlug, scenarioSlug)) ?? null
  );
}

export function consumeConversationLaunchConfig(
  unitSlug: string,
  scenarioSlug: string,
): ConversationLaunchConfig | null {
  const key = makeLaunchConfigKey(unitSlug, scenarioSlug);
  const config = launchConfigStore.get(key) ?? null;
  launchConfigStore.delete(key);
  return config;
}
