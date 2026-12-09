import { join } from 'node:path';
import { BUNDLE_FILE, REPO_ROOT } from './lib/contracts';

const cli = join(REPO_ROOT, 'node_modules/@redocly/cli/bin/cli.js');
const config = join(REPO_ROOT, 'redocly.yaml');

const result = Bun.spawnSync({
  cmd: [process.execPath, cli, 'lint', '--config', config, BUNDLE_FILE],
  cwd: REPO_ROOT,
  stdout: 'inherit',
  stderr: 'inherit',
});

if (result.exitCode !== 0) {
  throw new Error(
    `Redocly lint failed with exit code ${String(result.exitCode)}`,
  );
}
console.log('PASS Redocly lint');
