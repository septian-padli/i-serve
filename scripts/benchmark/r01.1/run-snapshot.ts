import { spawnSync } from 'node:child_process';
import { R01_MAIN_ROOT, type R011Label } from './lib';
import { startProductionServer, stopServer } from './server-process';

function parseArgs(argv: string[]) {
  let label: R011Label | undefined;
  let mode: 'seed' | 'measure' | 'targeted' | undefined;
  let out: string | undefined;
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === 'before' || arg === 'after') label = arg;
    else if (arg.startsWith('--mode='))
      mode = arg.split('=')[1] as 'seed' | 'measure' | 'targeted';
    else if (arg === '--mode')
      mode = argv[++index] as 'seed' | 'measure' | 'targeted';
    else if (arg.startsWith('--out=')) out = arg.split('=')[1];
    else if (arg === '--out') out = argv[++index];
  }
  if (!label)
    throw new Error(
      'Usage: run-snapshot.ts <before|after> --mode <seed|measure|targeted> [--out DIR]',
    );
  if (!mode) mode = 'seed';
  return { label, mode, out };
}

const args = parseArgs(process.argv.slice(2));
const server = await startProductionServer(args.label);
console.log(
  JSON.stringify({
    server: server.baseUrl,
    pid: server.pid,
    buildId: server.buildId,
    label: args.label,
    mode: args.mode,
  }),
);
try {
  if (args.mode === 'seed') {
    const result = spawnSync(
      'bun',
      ['scripts/benchmark/r01.1/seed-fixtures.ts', args.label],
      {
        cwd: R01_MAIN_ROOT,
        env: { ...process.env, R01_BASE_URL: server.baseUrl },
        stdio: 'inherit',
      },
    );
    if (result.status !== 0) process.exitCode = result.status ?? 1;
  } else if (args.mode === 'measure') {
    const result = spawnSync(
      'bun',
      [
        'scripts/benchmark/r01.1/measure.ts',
        args.label,
        '--base-url',
        server.baseUrl,
        '--server-pid',
        String(server.pid),
        ...(args.out ? ['--out', args.out] : []),
      ],
      {
        cwd: R01_MAIN_ROOT,
        env: { ...process.env },
        stdio: 'inherit',
      },
    );
    if (result.status !== 0) process.exitCode = result.status ?? 1;
  } else if (args.mode === 'targeted') {
    const result = spawnSync(
      'bun',
      [
        'scripts/benchmark/r01.1/targeted.ts',
        '--label',
        args.label,
        '--base-url',
        server.baseUrl,
        ...(args.out ? ['--out', args.out] : []),
      ],
      {
        cwd: R01_MAIN_ROOT,
        env: { ...process.env },
        stdio: 'inherit',
      },
    );
    if (result.status !== 0) process.exitCode = result.status ?? 1;
  }
} finally {
  await stopServer(server);
}
