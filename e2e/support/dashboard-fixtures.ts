import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { e2eOutputPath } from './output';

export interface DashboardFixtureAccount {
  name: string;
  email: string;
  password: string;
}

export interface DashboardE2eFixtures {
  studentA: DashboardFixtureAccount;
  studentB: DashboardFixtureAccount;
  studentASessionSlugs: {
    conversationOld: string;
    conversationLatestPending: string;
    conversationCancelled: string;
    activityWithheld: string;
    vocabPending: string;
    catchConversationPending: string;
  };
  studentBSessionSlugs: {
    conversationCompleted: string;
    activityZero: string;
    activityCustomRubric: string;
  };
}

export const DASHBOARD_FIXTURES_PATH = e2eOutputPath(
  '.e2e-dashboard-fixtures.json',
);

export function writeDashboardFixtures(fixtures: DashboardE2eFixtures): void {
  mkdirSync(path.dirname(DASHBOARD_FIXTURES_PATH), { recursive: true });
  writeFileSync(
    DASHBOARD_FIXTURES_PATH,
    `${JSON.stringify(fixtures, null, 2)}\n`,
  );
}

export function readDashboardFixtures(): DashboardE2eFixtures {
  return JSON.parse(
    readFileSync(DASHBOARD_FIXTURES_PATH, 'utf8'),
  ) as DashboardE2eFixtures;
}
