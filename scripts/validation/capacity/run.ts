#!/usr/bin/env bun
/**
 * Offline capacity verification CLI. Default execution is deterministic pure
 * simulation: no network, database, Docker, browser, provider or timer I/O.
 */
import { readFileSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  CAPACITY_BOUNDS,
  DEFAULT_SCENARIO,
  parseCapacityScenario,
  type CapacityScenario,
} from './scenario';
import {
  assertAllowedLocalTarget,
  assertSmokeAllowed,
  isSmokeTarget,
} from './targets';
import { runCapacitySimulation, type SimulationMetrics } from './simulate';
import { assertScenarioWithinBounds, sanitizeCapacityReport } from './runtime';

interface CliFlags {
  scenarioPath?: string;
  target?: string;
  seed?: number;
  sessions?: number;
  iterations?: number;
  durationMs?: number;
  maxRetries?: number;
  cancelAfterSessions?: number;
  simulate: boolean;
  smoke: boolean;
  help: boolean;
}

function parseFlags(argv: string[]): CliFlags {
  const flags: CliFlags = {
    simulate: false,
    smoke: false,
    help: false,
  };
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === '--simulate') {
      flags.simulate = true;
      continue;
    }
    if (arg === '--smoke') {
      flags.smoke = true;
      continue;
    }
    if (arg === '--help' || arg === '-h') {
      flags.help = true;
      continue;
    }
    const [key, inlineValue] = arg.split('=', 2);
    const value = inlineValue ?? argv[++index];
    if (!key?.startsWith('--') || value === undefined) {
      throw new Error(`unrecognized or incomplete argument: ${arg}`);
    }
    switch (key) {
      case '--scenario':
        flags.scenarioPath = value;
        break;
      case '--target':
        flags.target = value;
        break;
      case '--seed':
        flags.seed = Number(value);
        break;
      case '--sessions':
        flags.sessions = Number(value);
        break;
      case '--iterations':
        flags.iterations = Number(value);
        break;
      case '--duration-ms':
        flags.durationMs = Number(value);
        break;
      case '--max-retries':
        flags.maxRetries = Number(value);
        break;
      case '--cancel-after-sessions':
        flags.cancelAfterSessions = Number(value);
        break;
      default:
        throw new Error(`unknown argument: ${key}`);
    }
  }
  return flags;
}

/** Explicit opt-in loopback smoke: tiny deterministic check, no live I/O. */
function runTinyLoopbackSmoke(scenario: CapacityScenario): SimulationMetrics {
  const smokeScenario: CapacityScenario = {
    ...scenario,
    maxSessions: Math.min(scenario.maxSessions, 2),
    iterations: Math.min(scenario.iterations, 2),
    maxDurationMs: Math.min(scenario.maxDurationMs, 1_000),
    smokeEnabled: false,
    target: 'simulation://local',
  };
  const result = runCapacitySimulation(smokeScenario, {
    mode: 'smoke-simulated',
  });
  return {
    ...result,
    diagnostics: [
      'smoke=opt-in simulated loopback profile; no real smoke or network measurement',
      ...result.diagnostics,
    ],
  };
}

export function runCli(argv: string[] = process.argv.slice(2)): {
  exitCode: number;
  stdout: string;
  stderr: string;
} {
  try {
    const flags = parseFlags(argv);
    if (flags.help) {
      return {
        exitCode: 0,
        stdout: [
          'usage: bun scripts/validation/capacity/run.ts [--simulate] [--scenario <path>]',
          '  [--target <loopback-target>] [--seed <int>] [--sessions <1..32>]',
          '  [--iterations <1..200>] [--duration-ms <1..30000>] [--max-retries <0..3>]',
          '  [--cancel-after-sessions <0..sessions>] [--smoke]',
          'Default is deterministic pure simulation. --smoke is an opt-in simulated tiny profile, not a real smoke measurement.',
        ].join('\n'),
        stderr: '',
      };
    }
    if (flags.smoke && !flags.simulate) {
      throw new Error('--smoke requires explicit --simulate opt-in');
    }

    let input: unknown = { ...DEFAULT_SCENARIO };
    if (flags.scenarioPath) {
      const path = resolve(flags.scenarioPath);
      if (!path.endsWith('.json'))
        throw new Error('scenario file must be JSON');
      const stats = statSync(path);
      if (stats.size > CAPACITY_BOUNDS.maxScenarioBytes) {
        throw new Error('scenario file exceeds size bound');
      }
      const raw = readFileSync(path, 'utf8');
      if (Buffer.byteLength(raw, 'utf8') > CAPACITY_BOUNDS.maxScenarioBytes) {
        throw new Error('scenario file exceeds size bound');
      }
      input = JSON.parse(raw) as unknown;
    }
    const base = parseCapacityScenario(input);
    const scenario = parseCapacityScenario({
      ...base,
      target: flags.target ?? base.target,
      seed: flags.seed ?? base.seed,
      maxSessions: flags.sessions ?? base.maxSessions,
      iterations: flags.iterations ?? base.iterations,
      maxDurationMs: flags.durationMs ?? base.maxDurationMs,
      maxRetries: flags.maxRetries ?? base.maxRetries,
      smokeEnabled: flags.smoke || base.smokeEnabled,
    });
    if (scenario.smokeEnabled && !flags.smoke) {
      throw new Error(
        'scenario smokeEnabled requires explicit --smoke opt-in flag',
      );
    }
    assertScenarioWithinBounds(scenario);
    if (flags.cancelAfterSessions !== undefined) {
      const count = flags.cancelAfterSessions;
      if (
        !Number.isInteger(count) ||
        count < 0 ||
        count > scenario.maxSessions
      ) {
        throw new Error(
          '--cancel-after-sessions must be an integer in 0..maxSessions',
        );
      }
    }
    const target = assertAllowedLocalTarget(scenario.target);
    assertSmokeAllowed(target, scenario.smokeEnabled);
    const metrics =
      isSmokeTarget(target) || flags.smoke
        ? runTinyLoopbackSmoke(scenario)
        : runCapacitySimulation(scenario, {
            cancelAfterSessions: flags.cancelAfterSessions,
          });

    return {
      exitCode: 0,
      stdout: `${JSON.stringify(sanitizeCapacityReport(metrics), null, 2)}\n`,
      stderr: '',
    };
  } catch (error) {
    return {
      exitCode: 2,
      stdout: '',
      stderr: `${error instanceof Error ? error.message : String(error)}\n`,
    };
  }
}

if (import.meta.main) {
  const result = runCli();
  if (result.stdout) process.stdout.write(result.stdout);
  if (result.stderr) process.stderr.write(result.stderr);
  process.exit(result.exitCode);
}
