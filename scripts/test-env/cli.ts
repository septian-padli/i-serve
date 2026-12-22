#!/usr/bin/env bun
import { parseSlot, resolveConfig, TEST_ENV_RUNNER_ENV } from './config';
import {
  doctorEnvironment,
  downEnvironment,
  resetEnvironment,
  smokeStorage,
  statusEnvironment,
  upEnvironment,
  type DoctorReport,
  type StatusReport,
} from './lifecycle';
import { TEST_ENV_SLOTS, TestEnvError } from './types';

const SLOT_CHOICES = TEST_ENV_SLOTS.join('|');
const USAGE = `usage: test-env <up|status|doctor|down|reset|storage-smoke> <${SLOT_CHOICES}> [flags]
  up            start or reuse the selected slot (--garage to enable Garage lazily)
  status        read-only environment summary
  doctor        read-only health and ownership checks
  down          stop owned services for the selected slot, keep volumes and metadata
  reset         remove owned services and volumes for the selected slot (requires --confirm)
  storage-smoke exercise the Garage bucket and report the object key`;

export interface CliOptions {
  command: 'up' | 'status' | 'doctor' | 'down' | 'reset' | 'storage-smoke';
  slot: string;
  garage: boolean;
  confirm: boolean;
}

const COMMANDS: readonly CliOptions['command'][] = [
  'up',
  'status',
  'doctor',
  'down',
  'reset',
  'storage-smoke',
];

export function parseArgs(argv: readonly string[]): CliOptions {
  const args = [...argv];
  const command = args.shift();
  if (!command || !COMMANDS.includes(command as CliOptions['command'])) {
    throw new TestEnvError(USAGE, 2);
  }
  const slot = args.shift();
  if (!slot || slot.startsWith('-')) {
    throw new TestEnvError(`a slot is required (${SLOT_CHOICES})`, 2);
  }
  try {
    parseSlot(slot);
  } catch (error) {
    throw new TestEnvError(
      error instanceof Error ? error.message : String(error),
      2,
    );
  }
  const options: CliOptions = {
    command: command as CliOptions['command'],
    slot,
    garage: false,
    confirm: false,
  };
  for (const arg of args) {
    if (arg === '--garage' && options.command === 'up' && !options.garage) {
      options.garage = true;
    } else if (
      arg === '--confirm' &&
      options.command === 'reset' &&
      !options.confirm
    ) {
      options.confirm = true;
    } else {
      throw new TestEnvError(`unknown argument: ${arg}`, 2);
    }
  }
  return options;
}

function formatStatus(report: StatusReport): string[] {
  const lines = [
    `slot: ${report.slot}`,
    `classification: ${report.classification}`,
    `lease: ${report.lease}`,
  ];
  if (report.environmentId) lines.push(`environment: ${report.environmentId}`);
  if (report.generation) lines.push(`generation: ${report.generation}`);
  if (report.worktreeHash) lines.push(`worktree: ${report.worktreeHash}`);
  if (report.composeProject) lines.push(`compose: ${report.composeProject}`);
  if (report.status) lines.push(`status: ${report.status}`);
  if (report.endpoints) {
    lines.push(
      `postgres: ${report.endpoints.postgres}`,
      `garage-s3: ${report.endpoints.garageS3}`,
      `garage-admin: ${report.endpoints.garageAdmin}`,
    );
  }
  for (const [service, state] of Object.entries(report.services).sort()) {
    lines.push(`service ${service}: ${state}`);
  }
  for (const issue of report.ownershipIssues) {
    lines.push(`issue: ${issue}`);
  }
  if (report.message) lines.push(`note: ${report.message}`);
  return lines;
}

function formatDoctor(report: DoctorReport): string[] {
  const lines = [
    `doctor ${report.slot}: ${report.ok ? 'ok' : 'not ok'} (${report.classification})`,
  ];
  for (const issue of report.issues) lines.push(`issue: ${issue}`);
  for (const check of report.checks) lines.push(`check: ${check}`);
  return lines;
}

function printLines(lines: readonly string[]): void {
  console.log(lines.join('\n'));
}

async function run(options: CliOptions): Promise<number> {
  let selectedSlot: string;
  try {
    selectedSlot = parseSlot(options.slot);
  } catch (error) {
    throw new TestEnvError(
      error instanceof Error ? error.message : String(error),
      2,
    );
  }
  const config = resolveConfig(undefined, {
    ...process.env,
    [TEST_ENV_RUNNER_ENV]: selectedSlot,
  });
  switch (options.command) {
    case 'up': {
      const result = await upEnvironment(config, { garage: options.garage });
      printLines([
        `up ${options.slot}: ${result.metadata.status} (${result.changed ? 'changed' : 'unchanged'})`,
        `generation: ${result.metadata.generation}`,
        `postgres: 127.0.0.1:${result.metadata.ports.postgres}`,
        `garage: ${result.metadata.garageEnabled ? `127.0.0.1:${result.metadata.ports.garageS3}` : 'disabled'}`,
      ]);
      return 0;
    }
    case 'status': {
      const report = await statusEnvironment(config);
      printLines(formatStatus(report));
      return report.classification === 'absent' ||
        report.classification === 'malformed' ||
        report.classification === 'foreign'
        ? 1
        : 0;
    }
    case 'doctor': {
      const report = await doctorEnvironment(config);
      printLines(formatDoctor(report));
      return report.ok ? 0 : 1;
    }
    case 'down': {
      const result = await downEnvironment(config);
      printLines([
        `down ${options.slot}: ${result.changed ? 'changed' : 'unchanged'}`,
      ]);
      return 0;
    }
    case 'reset': {
      const result = await resetEnvironment(config, {
        confirm: options.confirm,
      });
      printLines([
        `reset ${options.slot}: ${result.changed ? 'changed' : 'unchanged'}`,
      ]);
      return 0;
    }
    case 'storage-smoke': {
      const result = await smokeStorage(config);
      printLines([`storage smoke: ok (${result.key})`]);
      return 0;
    }
    default:
      throw new TestEnvError(`unsupported command: ${options.command}`, 2);
  }
}

export async function main(
  argv: readonly string[] = process.argv.slice(2),
): Promise<number> {
  try {
    return await run(parseArgs(argv));
  } catch (error) {
    if (error instanceof TestEnvError) {
      console.error(error.message);
      return error.exitCode;
    }
    console.error(
      'test-env: unexpected failure; run doctor after checking logs',
    );
    return 1;
  }
}

if (import.meta.main) process.exit(await main());
