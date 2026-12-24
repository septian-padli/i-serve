/**
 * Deployment transition guard for AI provider settings.
 *
 * A client/production target must not run synthetic AI: `AI_PROVIDER_MODE=mock`
 * (the default when unset), any per-capability `mock` override, or the demo
 * opt-in `AI_ALLOW_SYNTHETIC_IN_PRODUCTION=true` are rejected before rollout.
 * Isolated `local`, `ci` and `demo` profiles keep deterministic mocks. The
 * production deploy directory applies the same strict policy even when its
 * `.env` is stale or omits `ISERVE_DEPLOYMENT_PROFILE`.
 *
 * The check prints only variable names and reasons, never environment values
 * or secrets.
 */
export type DeploymentProfile = 'local' | 'ci' | 'demo' | 'client';

export interface DeploymentAiPreflightOptions {
  /**
   * Strict production deploy directory. Applies the client/production policy
   * regardless of the declared profile so a stale or missing profile cannot
   * carry synthetic AI into production.
   */
  productionTarget?: boolean;
}

export interface DeploymentAiPreflightResult {
  ok: boolean;
  profile: string;
  productionTarget: boolean;
  issues: string[];
}

const DEPLOYMENT_PROFILES: readonly DeploymentProfile[] = [
  'local',
  'ci',
  'demo',
  'client',
];

const CAPABILITY_OVERRIDE_VARIABLES = [
  'AI_LIVE_MODE',
  'AI_EVALUATOR_MODE',
  'AI_SPEECH_MODE',
  'AI_TTS_MODE',
] as const;

function readValue(
  source: Readonly<Record<string, string | undefined>>,
  key: string,
): string {
  return (source[key] ?? '').trim();
}

/**
 * Pure preflight decision. Unknown profiles fail closed; client/production
 * targets reject synthetic opt-in, mock global mode or any non-real capability
 * override. Other isolated profiles remain allowed for deterministic mocks.
 */
export function evaluateDeploymentAiPreflight(
  source: Readonly<Record<string, string | undefined>>,
  options: DeploymentAiPreflightOptions = {},
): DeploymentAiPreflightResult {
  const profile = readValue(source, 'ISERVE_DEPLOYMENT_PROFILE') || 'local';
  const productionTarget = options.productionTarget === true;
  const issues: string[] = [];

  if (!(DEPLOYMENT_PROFILES as readonly string[]).includes(profile)) {
    issues.push(
      `ISERVE_DEPLOYMENT_PROFILE must be one of ${DEPLOYMENT_PROFILES.join('|')}`,
    );
  }

  const strict = productionTarget || profile === 'client';
  if (strict) {
    const syntheticOptIn = readValue(
      source,
      'AI_ALLOW_SYNTHETIC_IN_PRODUCTION',
    ).toLowerCase();
    if (syntheticOptIn !== '' && syntheticOptIn !== 'false') {
      issues.push(
        'AI_ALLOW_SYNTHETIC_IN_PRODUCTION must be unset or false for client/production deployments',
      );
    }

    const globalMode = readValue(source, 'AI_PROVIDER_MODE') || 'mock';
    if (globalMode !== 'real') {
      issues.push(
        'AI_PROVIDER_MODE must be real for client/production deployments (unset defaults to mock)',
      );
    }

    for (const variable of CAPABILITY_OVERRIDE_VARIABLES) {
      const override = readValue(source, variable);
      if (override !== '' && override !== 'real') {
        issues.push(
          `${variable} must be empty or real for client/production deployments`,
        );
      }
    }
  }

  return {
    ok: issues.length === 0,
    profile,
    productionTarget,
    issues,
  };
}

/**
 * Minimal `.env` reader for the preflight CLI. It accepts comments, blank
 * lines, optional `export` prefixes and quoted values; malformed lines are
 * ignored because the runtime configuration parser still validates the file.
 */
export function parseDeploymentEnvFile(
  contents: string,
): Record<string, string> {
  const values: Record<string, string> = {};
  for (const rawLine of contents.split(/\r?\n/)) {
    let line = rawLine.trim();
    if (line === '' || line.startsWith('#')) continue;
    if (line.startsWith('export ')) line = line.slice(7).trimStart();
    const separator = line.indexOf('=');
    if (separator <= 0) continue;
    const key = line.slice(0, separator).trim();
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) continue;
    let value = line.slice(separator + 1).trim();
    if (
      value.length >= 2 &&
      ((value.startsWith('"') && value.endsWith('"')) ||
        (value.startsWith("'") && value.endsWith("'")))
    ) {
      value = value.slice(1, -1);
    } else {
      const commentAt = value.search(/\s#/);
      if (commentAt >= 0) value = value.slice(0, commentAt).trim();
    }
    values[key] = value;
  }
  return values;
}

interface CliArguments {
  envFile: string | null;
  stdin: boolean;
  productionTarget: boolean;
}

export function parseDeploymentPreflightArgs(
  args: readonly string[],
): CliArguments {
  let envFile: string | null = null;
  let stdin = false;
  let productionTarget = false;
  const queue = [...args];
  while (queue.length > 0) {
    const arg = queue.shift()!;
    if (arg === '--stdin') {
      stdin = true;
      continue;
    }
    if (arg === '--production') {
      productionTarget = true;
      continue;
    }
    if (arg === '--env-file') {
      const value = queue.shift();
      if (!value) throw new Error('--env-file requires a path');
      envFile = value;
      continue;
    }
    if (arg.startsWith('--env-file=')) {
      const value = arg.slice('--env-file='.length);
      if (!value) throw new Error('--env-file requires a path');
      envFile = value;
      continue;
    }
    if (arg.startsWith('-')) {
      throw new Error(`unknown argument ${arg}`);
    }
    if (envFile !== null) throw new Error('multiple env file arguments');
    envFile = arg;
  }
  if (stdin && envFile !== null) {
    throw new Error('--stdin and an env file path are mutually exclusive');
  }
  return { envFile, stdin, productionTarget };
}

async function readSource(
  args: CliArguments,
): Promise<Readonly<Record<string, string | undefined>>> {
  if (args.stdin) return parseDeploymentEnvFile(await Bun.stdin.text());
  if (args.envFile !== null) {
    return parseDeploymentEnvFile(await Bun.file(args.envFile).text());
  }
  return process.env;
}

export async function main(args: readonly string[]): Promise<number> {
  let cli: CliArguments;
  try {
    cli = parseDeploymentPreflightArgs(args);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`Deployment AI preflight usage error: ${message}`);
    return 1;
  }
  let source: Readonly<Record<string, string | undefined>>;
  try {
    source = await readSource(cli);
  } catch {
    console.error(
      'Deployment AI preflight refused: env file could not be read',
    );
    return 1;
  }
  const result = evaluateDeploymentAiPreflight(source, {
    productionTarget: cli.productionTarget,
  });
  if (!result.ok) {
    console.error(
      `Deployment AI preflight refused for profile "${result.profile}"${result.productionTarget ? ' (production target)' : ''}:`,
    );
    for (const issue of result.issues) console.error(`- ${issue}`);
    return 1;
  }
  console.log(
    `Deployment AI preflight passed (profile=${result.profile}${result.productionTarget ? ', production target' : ''})`,
  );
  return 0;
}

if (import.meta.main) {
  process.exit(await main(process.argv.slice(2)));
}
