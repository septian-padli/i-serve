import { SQL } from 'bun';
import {
  assertR0DatabaseLabel,
  ensureDir,
  R011_DATABASE_NAMES,
  R011_LABELS,
  R011_TEMP_ROOT,
  r0DatabaseUrl,
  withAdminSql,
  type R011Label,
} from './lib';

function parseArgs(argv: string[]): {
  label: R011Label;
  recreate: boolean;
  template?: R011Label;
} {
  const labelArg = argv.find((arg) => !arg.startsWith('--'));
  if (labelArg !== 'before' && labelArg !== 'after') {
    throw new Error(
      'Usage: init-db.ts <before|after> [--recreate] [--template <before|after>]',
    );
  }
  const templateIndex = argv.indexOf('--template');
  const templateArg = templateIndex >= 0 ? argv[templateIndex + 1] : undefined;
  if (
    templateArg !== undefined &&
    templateArg !== 'before' &&
    templateArg !== 'after'
  ) {
    throw new Error('--template must be before or after');
  }
  return {
    label: labelArg,
    recreate: argv.includes('--recreate'),
    template: templateArg,
  };
}

const args = parseArgs(process.argv.slice(2));
assertR0DatabaseLabel(args.label);
if (args.template) assertR0DatabaseLabel(args.template);
ensureDir(R011_TEMP_ROOT);

async function databaseExists(sql: SQL, name: string): Promise<boolean> {
  const rows = (await sql`
    SELECT 1 AS found FROM pg_database WHERE datname = ${name}
  `) as { found: number }[];
  return rows.length > 0;
}

async function terminateConnections(sql: SQL, name: string): Promise<void> {
  await sql`
    SELECT pg_terminate_backend(pid)
      FROM pg_stat_activity
     WHERE datname = ${name}
       AND pid <> pg_backend_pid()
  `;
}

const targetName = R011_DATABASE_NAMES[args.label];
await withAdminSql('postgres', async (sql) => {
  const exists = await databaseExists(sql, targetName);
  if (exists && !args.recreate) {
    throw new Error(
      `Database ${targetName} already exists; pass --recreate to replace this R01 test database`,
    );
  }
  if (exists) {
    await terminateConnections(sql, targetName);
    await sql.unsafe(`DROP DATABASE "${targetName}"`);
  }
  if (args.template) {
    const sourceName = R011_DATABASE_NAMES[args.template];
    if (!(await databaseExists(sql, sourceName))) {
      throw new Error(`Template database ${sourceName} does not exist`);
    }
    await terminateConnections(sql, sourceName);
    // Clone deterministic synthetic fixture state between snapshots.
    await sql.unsafe(
      `CREATE DATABASE "${targetName}" WITH TEMPLATE "${sourceName}"`,
    );
  } else {
    await sql.unsafe(`CREATE DATABASE "${targetName}"`);
  }
});

// Install statement telemetry in the maintenance database and the target.
await withAdminSql('postgres', async (sql) => {
  await sql`CREATE EXTENSION IF NOT EXISTS pg_stat_statements`;
});
await withAdminSql(targetName, async (sql) => {
  await sql`CREATE EXTENSION IF NOT EXISTS pg_stat_statements`;
});

console.log(
  JSON.stringify({
    database: targetName,
    action: args.template
      ? `cloned-from:${R011_DATABASE_NAMES[args.template]}`
      : 'created',
    url: r0DatabaseUrl(targetName).replace(/\/\/.*@/, '//***@'),
    labels: R011_LABELS,
  }),
);
