import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  ILLUSTRATIVE_FIXTURE_PATH,
} from './simulation';
import type { SerializedSimulation } from './simulation';
import { parseScenarioFile, runScenario } from './scenarios';
import { loadJsonFixture } from '../../../tests/validation/cost/helpers/fixtures';

const SCENARIO_FILES = [
  'scenarios.activities.illustrative.v1.json',
  'scenarios.cohort.illustrative.v1.json',
];

export interface RunReport {
  generatedBy: string;
  mode: 'offline-deterministic';
  actualPricingStatus: 'UNCONFIGURED';
  pricingFixture: {
    id: string;
    version: number;
    label: string;
  };
  privacy: string;
  scenarios: unknown[];
}

/**
 * Pure local report builder. Reads only versioned synthetic fixtures under
 * tests/validation/cost/fixtures; writes no personal identifiers, transcripts
 * or raw provider payloads.
 */
export function buildCostReport(): RunReport {
  if (!existsSync(ILLUSTRATIVE_FIXTURE_PATH)) {
    throw new Error(`missing illustrative pricing fixture ${ILLUSTRATIVE_FIXTURE_PATH}`);
  }
  const fixture = loadJsonFixture('pricing.illustrative.v1.json') as {
    fixtureId: string;
    version: number;
    label: string;
  };
  return {
    generatedBy: 'scripts/validation/cost/run.ts',
    mode: 'offline-deterministic',
    actualPricingStatus: 'UNCONFIGURED',
    pricingFixture: {
      id: fixture.fixtureId,
      version: fixture.version,
      label: fixture.label,
    },
    privacy:
      'Opaque synthetic grouping IDs only; no personal identifiers, transcripts, raw audio or provider payloads.',
    scenarios: SCENARIO_FILES.map((file) => runScenario(loadJsonFixture(file))),
  };
}

export function runCli(argv: string[]): string {
  const jsonFlag = argv.includes('--json');
  const scenarioArgIndex = argv.indexOf('--scenario');
  const report = buildCostReport();
  if (scenarioArgIndex >= 0) {
    const scenarioPath = argv[scenarioArgIndex + 1];
    if (scenarioPath === undefined) {
      throw new Error('--scenario requires a JSON fixture path');
    }
    const scenario = runScenario(parseScenarioFile(JSON.parse(readFileSync(resolve(scenarioPath), 'utf8'))));
    return JSON.stringify(scenario, (_key, value) =>
      typeof value === 'bigint' ? value.toString() : value,
      2,
    );
  }
  if (jsonFlag) {
    return JSON.stringify(
      report,
      (_key, value) => (typeof value === 'bigint' ? value.toString() : value),
      2,
    );
  }
  return [
    'Run 6A H2 - P15 AI cost/usage accounting (offline deterministic)',
    `Pricing fixture: ${report.pricingFixture.id} v${report.pricingFixture.version}`,
    `Actual pricing: ${report.actualPricingStatus}`,
    `Privacy: ${report.privacy}`,
    ...report.scenarios.map((scenario) => {
      const typed = scenario as SerializedSimulation & { scenarioId: string };
      return `- ${typed.scenarioId}: priced=${typed.totals.pricedMicroUnits} micro-units (${typed.currency}), unconfigured=${typed.totals.unconfiguredEvents}, cacheHits=${typed.totals.cacheHits}, replays=${typed.totals.replaysSkipped}, blocked=${typed.totals.blockedEvents}, budgetExceeded=${typed.budget?.exceeded ?? 'none'}`;
    }),
  ].join('\n');
}

if (import.meta.main) {
  console.log(runCli(process.argv.slice(2)));
}
