import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import {
  R05_EVIDENCE_DEFAULT,
  R05_MAIN_ROOT,
  R05_POSTGRES_CONTAINER,
  R05_DATABASE_NAMES,
  R05_REF_AFTER,
  R05_REF_BEFORE,
  R05_TEMP_ROOT,
  R05_DB_PORT,
  baseUrlFor,
  ensureDir,
  r05DatabaseUrl,
  refFor,
  sanitizeUrl,
  worktreeFor,
  writeJson,
  type R05Label,
} from './lib';

function cmd(command: string, args: string[], cwd = R05_MAIN_ROOT): string {
  const result = spawnSync(command, args, {
    cwd,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  return `${result.stdout ?? ''}${result.stderr ?? ''}`.trim();
}

function sha256(file: string): string {
  return createHash('sha256').update(readFileSync(file)).digest('hex');
}

function gitShowSha256(rev: string, filePath: string): string {
  const result = spawnSync('git', ['show', `${rev}:${filePath}`], {
    cwd: R05_MAIN_ROOT,
    encoding: 'buffer',
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  if (result.status !== 0) return 'unavailable';
  return createHash('sha256').update(result.stdout).digest('hex');
}

type ProcessRow = {
  pid: number;
  ppid: number;
  pgid: number;
  command: string;
};

function listProcesses(): ProcessRow[] {
  const output = cmd('ps', ['-axo', 'pid=,ppid=,pgid=,command=']);
  const rows: ProcessRow[] = [];
  for (const line of output.split('\n')) {
    const match = line.trim().match(/^(\d+)\s+(\d+)\s+(\d+)\s+(.*)$/);
    if (!match) continue;
    rows.push({
      pid: Number(match[1]),
      ppid: Number(match[2]),
      pgid: Number(match[3]),
      command: match[4]!,
    });
  }
  return rows;
}

function listeningPorts(pids: number[]): number[] {
  const output = cmd('lsof', ['-nP', '-iTCP', '-sTCP:LISTEN']);
  const ports = new Set<number>();
  for (const line of output.split('\n')) {
    const match = line.trim().match(/^\S+\s+(\d+)\s+.*:(\d+)\s+\(LISTEN\)$/);
    if (!match) continue;
    if (pids.includes(Number(match[1]))) ports.add(Number(match[2]));
  }
  return [...ports].sort((a, b) => a - b);
}

function pauseOwnerDev(): {
  paused: boolean;
  pgid: number | null;
  pids: number[];
  processes: Array<{ pid: number; command: string }>;
  portsBefore: number[];
  reason: string;
} {
  const rows = listProcesses();
  const makeDev = rows.find((row) =>
    /\/make dev$|(^|\s)make dev$/.test(row.command),
  );
  if (!makeDev) {
    return {
      paused: false,
      pgid: null,
      pids: [],
      processes: [],
      portsBefore: [],
      reason: 'owner make dev process not found; left untouched',
    };
  }
  const group = rows.filter((row) => row.pgid === makeDev.pgid);
  const allowed =
    /make dev$|scripts\/runtime\/dev-stack\.sh|bun run dev$|bun run start:realtime$|bun run start:worker$|bun scripts\/runtime\/start-realtime\.ts|bun scripts\/runtime\/start-worker\.ts|bun --bun next dev|node .*node_modules\/\.bin\/next dev|start-server\.js|sleep \d+$/;
  const unexpected = group.filter((row) => !allowed.test(row.command));
  if (unexpected.length > 0) {
    return {
      paused: false,
      pgid: makeDev.pgid,
      pids: group.map((row) => row.pid),
      processes: group.map((row) => ({ pid: row.pid, command: row.command })),
      portsBefore: listeningPorts(group.map((row) => row.pid)),
      reason: `unexpected process in owner dev group: ${unexpected[0]!.command}`,
    };
  }
  const persistentGroup = group.filter(
    (row) => !/^sleep \d+$/.test(row.command),
  );
  const nextDev = group.find((row) =>
    /next dev|start-server\.js/.test(row.command),
  );
  if (nextDev) {
    const cwdOutput = cmd('lsof', [
      '-a',
      '-p',
      String(nextDev.pid),
      '-d',
      'cwd',
      '-Fn',
    ]);
    const cwdLine = cwdOutput.split('\n').find((line) => line.startsWith('n'));
    if (cwdLine && cwdLine.slice(1) !== R05_MAIN_ROOT) {
      return {
        paused: false,
        pgid: makeDev.pgid,
        pids: persistentGroup.map((row) => row.pid),
        processes: persistentGroup.map((row) => ({
          pid: row.pid,
          command: row.command,
        })),
        portsBefore: listeningPorts(persistentGroup.map((row) => row.pid)),
        reason: `owner dev cwd mismatch: ${cwdLine.slice(1)}`,
      };
    }
  }
  const portsBefore = listeningPorts(persistentGroup.map((row) => row.pid));
  process.kill(-makeDev.pgid, 'SIGSTOP');
  return {
    paused: true,
    pgid: makeDev.pgid,
    pids: persistentGroup.map((row) => row.pid),
    processes: persistentGroup.map((row) => ({
      pid: row.pid,
      command: row.command,
    })),
    portsBefore,
    reason: 'SIGSTOP sent to verified owner dev process group',
  };
}

function resumeOwnerDev(
  pgid: number,
  pids: number[],
): {
  resumed: boolean;
  alive: number[];
  portsAfter: number[];
  health: number | null;
  reason: string;
} {
  try {
    process.kill(-pgid, 'SIGCONT');
  } catch (error) {
    return {
      resumed: false,
      alive: [],
      portsAfter: [],
      health: null,
      reason: `SIGCONT failed: ${error instanceof Error ? error.message : String(error)}`,
    };
  }
  spawnSync('sleep', ['1'], { encoding: 'utf8' });
  const alive = pids.filter((pid) => {
    try {
      process.kill(pid, 0);
      return true;
    } catch {
      return false;
    }
  });
  const portsAfter = listeningPorts(pids);
  let health: number | null = null;
  try {
    const result = spawnSync(
      'curl',
      [
        '-s',
        '-o',
        '/dev/null',
        '-w',
        '%{http_code}',
        '--max-time',
        '5',
        'http://127.0.0.1:3002/api/health',
      ],
      { encoding: 'utf8' },
    );
    const parsed = Number(result.stdout.trim());
    health = Number.isFinite(parsed) ? parsed : null;
  } catch {
    health = null;
  }
  return {
    resumed: true,
    alive,
    portsAfter,
    health,
    reason: 'SIGCONT sent and owner dev processes verified',
  };
}

function collectEnvironment(pauseResult: unknown, restoreResult: unknown) {
  const pkg = JSON.parse(
    readFileSync(path.join(R05_MAIN_ROOT, 'package.json'), 'utf8'),
  ) as {
    version: string;
    packageManager: string;
  };
  const nextPkgPath = path.join(
    worktreeFor('after'),
    'node_modules/next/package.json',
  );
  const nextPkg = existsSync(nextPkgPath)
    ? (JSON.parse(readFileSync(nextPkgPath, 'utf8')) as { version: string })
    : null;
  const playwrightPkgPath = path.join(
    R05_MAIN_ROOT,
    'node_modules',
    '@playwright',
    'test',
    'package.json',
  );
  const playwrightPkg = existsSync(playwrightPkgPath)
    ? (JSON.parse(readFileSync(playwrightPkgPath, 'utf8')) as {
        version: string;
      })
    : null;
  const buildIds: Record<string, string> = {};
  const worktreeHeads: Record<string, string> = {};
  const worktreeStatus: Record<string, string> = {};
  for (const label of ['before', 'after'] as R05Label[]) {
    const dir = worktreeFor(label);
    buildIds[label] = existsSync(path.join(dir, '.next', 'BUILD_ID'))
      ? readFileSync(path.join(dir, '.next', 'BUILD_ID'), 'utf8').trim()
      : 'missing';
    worktreeHeads[label] = cmd('git', ['rev-parse', 'HEAD'], dir);
    worktreeStatus[label] = cmd('git', ['status', '--porcelain'], dir);
  }
  const measurements = ['before', 'after'].map((label) => {
    const file = path.join(
      R05_EVIDENCE_DEFAULT,
      `measurement-run-${label}.json`,
    );
    return existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : null;
  });
  return {
    generatedAt: new Date().toISOString(),
    host: {
      os: cmd('sw_vers', ['-productVersion']),
      uname: cmd('uname', ['-a']),
      cpu: cmd('sysctl', ['-n', 'machdep.cpu.brand_string']),
      memoryBytes: Number(cmd('sysctl', ['-n', 'hw.memsize']) || 0),
      bun: cmd('bun', ['--version']),
      node: cmd('node', ['--version']),
      playwrightPackage: playwrightPkg?.version ?? 'unknown',
      nextVersion: nextPkg?.version ?? 'unknown',
      browserVersions: measurements.map(
        (measurement) => measurement?.browserVersion ?? null,
      ),
    },
    repository: {
      branch: cmd('git', ['branch', '--show-current']),
      head: cmd('git', ['rev-parse', 'HEAD']),
      statusPorcelain: cmd('git', ['status', '--porcelain']),
      beforeRef: R05_REF_BEFORE,
      afterRef: R05_REF_AFTER,
      beforeResolved: worktreeHeads.before,
      afterResolved: worktreeHeads.after,
      worktreeStatus,
      lockfileHashesSha256: {
        head: sha256(path.join(R05_MAIN_ROOT, 'bun.lock')),
        before: gitShowSha256(R05_REF_BEFORE, 'bun.lock'),
        after: gitShowSha256(R05_REF_AFTER, 'bun.lock'),
      },
      buildIds,
      packageVersion: pkg.version,
      packageManager: pkg.packageManager,
    },
    postgres: {
      container: R05_POSTGRES_CONTAINER,
      image: cmd('docker', [
        'inspect',
        '-f',
        '{{.Config.Image}}',
        R05_POSTGRES_CONTAINER,
      ]),
      serverVersion: cmd('docker', [
        'exec',
        R05_POSTGRES_CONTAINER,
        'psql',
        '-U',
        'iserve',
        '-d',
        'postgres',
        '-At',
        '-c',
        'SHOW server_version;',
      ]),
      sharedPreloadLibraries: cmd('docker', [
        'exec',
        R05_POSTGRES_CONTAINER,
        'psql',
        '-U',
        'iserve',
        '-d',
        'postgres',
        '-At',
        '-c',
        'SHOW shared_preload_libraries;',
      ]),
      port: R05_DB_PORT,
      databases: {
        before: sanitizeUrl(r05DatabaseUrl(R05_DATABASE_NAMES.before)),
        after: sanitizeUrl(r05DatabaseUrl(R05_DATABASE_NAMES.after)),
      },
      isolationGuards:
        'repository guard rejects non-test names, non-loopback hosts, and targets equal to DATABASE_URL; R05 uses dedicated container on 127.0.0.1:${R05_DB_PORT}',
    },
    safeMocks: {
      assetStorageDriver: 'mock',
      aiProviderMode: 'mock',
      aiLiveMode: 'mock',
      aiEvaluatorMode: 'mock',
      aiSpeechMode: 'mock',
      aiTtsMode: 'mock',
      aiAllowSyntheticInProduction: true,
      iserveE2eSpeechFixtures: true,
      smtpHost: '127.0.0.1',
      smtpPort: 1,
      queueDispatch: false,
      realtimeStarted: false,
      realtimeService: 'not started for read-only and REST polling scenarios',
    },
    fixtureParity: existsSync(
      path.join(R05_EVIDENCE_DEFAULT, 'fixture-parity.json'),
    )
      ? JSON.parse(
          readFileSync(
            path.join(R05_EVIDENCE_DEFAULT, 'fixture-parity.json'),
            'utf8',
          ),
        )
      : null,
    ownerDev: { pause: pauseResult, restore: restoreResult },
  };
}

const labels = ['before', 'after'] as R05Label[];
const pause = pauseOwnerDev();
writeJson(path.join(R05_EVIDENCE_DEFAULT, 'dev-server-pause.json'), pause);
if (pause.paused && pause.pgid) {
  console.log(
    `Paused owner dev process group ${pause.pgid} (${pause.pids.length} processes)`,
  );
} else {
  console.warn(`Owner dev not paused: ${pause.reason}`);
}
const execution: Array<Record<string, unknown>> = [];
let exitCode = 0;
try {
  for (const label of labels) {
    const startedAt = new Date().toISOString();
    console.log(`Measuring ${label} snapshot (${refFor(label)})`);
    const result = spawnSync(
      'bun',
      ['scripts/benchmark/r05/run-snapshot.ts', label, '--mode', 'measure'],
      {
        cwd: R05_MAIN_ROOT,
        env: {
          ...process.env,
          R05_REPS: process.env.R05_REPS ?? '20',
          R05_EXTRA_COLD: process.env.R05_EXTRA_COLD ?? '30',
          R05_TARGETED_REPS: process.env.R05_TARGETED_REPS ?? '5',
          R05_BASE_URL: baseUrlFor(),
        },
        stdio: 'inherit',
      },
    );
    const finishedAt = new Date().toISOString();
    execution.push({
      label,
      commit: refFor(label),
      startedAt,
      finishedAt,
      exitCode: result.status ?? 1,
    });
    if (result.status !== 0) {
      exitCode = result.status ?? 1;
      console.error(
        `Measurement failed for ${label} with exit ${result.status}`,
      );
    }
  }
} finally {
  const restore =
    pause.paused && pause.pgid
      ? resumeOwnerDev(pause.pgid, pause.pids)
      : {
          resumed: false,
          alive: [],
          portsAfter: [],
          health: null,
          reason: 'owner dev was not paused',
        };
  writeJson(
    path.join(R05_EVIDENCE_DEFAULT, 'dev-server-restore.json'),
    restore,
  );
  writeJson(path.join(R05_EVIDENCE_DEFAULT, 'measurement-execution.json'), {
    labels,
    execution,
    paused: pause,
    restore,
    completedAt: new Date().toISOString(),
  });
  if (pause.paused) {
    console.log(
      `Restored owner dev: alive=${restore.alive.length}/${pause.pids.length} ports=${restore.portsAfter.join(',')} health=${restore.health}`,
    );
    if (
      !restore.resumed ||
      restore.alive.length !== pause.pids.length ||
      restore.health !== 200
    ) {
      exitCode = exitCode || 1;
    }
  }
  const environment = collectEnvironment(pause, restore);
  writeJson(path.join(R05_EVIDENCE_DEFAULT, 'environment.json'), environment);
}
ensureDir(R05_TEMP_ROOT);
process.exit(exitCode);
