import { describe, expect, it } from 'bun:test';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  composeBaseArgs,
  composeEnvironment,
  evaluatePublishedBindings,
  getServiceStatus,
  parsePublishedBindings,
  verifyPublishedBindings,
} from '../../scripts/test-env/compose';
import { expectedLabels, resolveConfig } from '../../scripts/test-env/config';
import {
  createMetadata,
  generateSecrets,
} from '../../scripts/test-env/metadata';
import {
  TEST_ENV_LABELS,
  TestEnvError,
  type CommandResult,
  type TestEnvConfig,
  type TestEnvMetadata,
  type TestEnvPorts,
  type TestEnvSecrets,
} from '../../scripts/test-env/types';

const PORTS: TestEnvPorts = {
  postgres: 5600,
  garageS3: 5601,
  garageAdmin: 5602,
};
const T2_PORTS: TestEnvPorts = {
  postgres: 5700,
  garageS3: 5701,
  garageAdmin: 5702,
};

function fixture(
  slot: 't1' | 't2',
  ports: TestEnvPorts = slot === 't1' ? PORTS : T2_PORTS,
): {
  config: TestEnvConfig;
  metadata: TestEnvMetadata;
  secrets: TestEnvSecrets;
} {
  const config = resolveConfig(`/tmp/iserve-compose-test-${slot}`, {
    ISE_TEST_ENV: slot,
    ISE_TEST_ENV_STATE_ROOT: `/tmp/iserve-compose-state-${slot}`,
  });
  const generation = slot === 't1' ? 'aabbccdd11223344' : 'eeff001122334455';
  const metadata = createMetadata(config, generation, ports);
  const secrets = generateSecrets(config, generation);
  metadata.garageBucket = secrets.garageBucket;
  return { config, metadata, secrets };
}

const DEFAULT_FIXTURE = fixture('t1');
const CONFIG = DEFAULT_FIXTURE.config;
const METADATA = DEFAULT_FIXTURE.metadata;
const SECRETS = DEFAULT_FIXTURE.secrets;

const postgresPublished = {
  '5432/tcp': [{ HostIp: '127.0.0.1', HostPort: '5600' }],
};

const garagePublished = {
  '3900/tcp': [{ HostIp: '127.0.0.1', HostPort: '5601' }],
  '3903/tcp': [{ HostIp: '127.0.0.1', HostPort: '5602' }],
};

function containerLabels(
  config: TestEnvConfig,
  metadata: TestEnvMetadata,
  service: string,
  overrides: Record<string, string | undefined> = {},
): Record<string, string> {
  const labels: Record<string, string> = {
    'com.docker.compose.project': config.composeProject,
    'com.docker.compose.service': service,
    ...expectedLabels(config, metadata),
  };
  for (const [key, value] of Object.entries(overrides)) {
    if (value === undefined) delete labels[key];
    else labels[key] = value;
  }
  return labels;
}

function fakeDocker(
  listing: CommandResult,
  responses: {
    labels?: CommandResult;
    ports?: CommandResult;
    labelsJson?: unknown;
    portsJson?: unknown;
  },
  calls: string[][] = [],
): (args: string[]) => CommandResult {
  return (args) => {
    calls.push(args);
    if (args[0] === 'ps') return listing;
    if (args.includes('{{json .Config.Labels}}')) {
      if (responses.labels) return responses.labels;
      return {
        code: 0,
        stdout: JSON.stringify(responses.labelsJson ?? {}),
        stderr: '',
      };
    }
    if (responses.ports) return responses.ports;
    return {
      code: 0,
      stdout: JSON.stringify(responses.portsJson ?? {}),
      stderr: '',
    };
  };
}

describe('published binding evaluation', () => {
  it('accepts exact loopback bindings for postgres', () => {
    expect(
      evaluatePublishedBindings('postgres', PORTS, postgresPublished),
    ).toEqual({ ok: true, issues: [] });
  });

  it('accepts garage bindings without requiring unrelated ports', () => {
    expect(evaluatePublishedBindings('garage', PORTS, garagePublished)).toEqual(
      { ok: true, issues: [] },
    );
  });

  it('rejects unsupported services', () => {
    const result = evaluatePublishedBindings('redis', PORTS, postgresPublished);
    expect(result.ok).toBe(false);
    expect(result.issues.join('\n')).toMatch(
      /Unsupported test-environment service/,
    );
  });

  it('rejects duplicate or invalid expected ports', () => {
    const duplicate = evaluatePublishedBindings(
      'postgres',
      { postgres: 5600, garageS3: 5600, garageAdmin: 5602 },
      postgresPublished,
    );
    expect(duplicate.ok).toBe(false);
    expect(duplicate.issues.join('\n')).toMatch(
      /expected test-environment ports must be distinct/,
    );

    for (const invalid of [0, -1, 65536, 1.5, Number.NaN]) {
      const result = evaluatePublishedBindings(
        'postgres',
        { postgres: invalid, garageS3: 5601, garageAdmin: 5602 },
        postgresPublished,
      );
      expect(result.ok).toBe(false);
      expect(result.issues.join('\n')).toMatch(/expected port .* is invalid/);
    }
  });

  it('rejects missing expected container ports', () => {
    const result = evaluatePublishedBindings('garage', PORTS, {
      '3900/tcp': [{ HostIp: '127.0.0.1', HostPort: '5601' }],
    });
    expect(result.ok).toBe(false);
    expect(result.issues.join('\n')).toMatch(
      /does not publish container port 3903\/tcp/,
    );
  });

  it('rejects unexpected container ports', () => {
    const result = evaluatePublishedBindings('postgres', PORTS, {
      ...postgresPublished,
      '5433/tcp': [{ HostIp: '127.0.0.1', HostPort: '5603' }],
    });
    expect(result.ok).toBe(false);
    expect(result.issues.join('\n')).toMatch(/unexpected container port 5433/);
  });

  it('rejects a HostPort that differs from metadata', () => {
    const result = evaluatePublishedBindings('postgres', PORTS, {
      '5432/tcp': [{ HostIp: '127.0.0.1', HostPort: '5699' }],
    });
    expect(result.ok).toBe(false);
    expect(result.issues.join('\n')).toMatch(/must bind 127\.0\.0\.1:5600/);
  });

  it('rejects malformed container port keys', () => {
    for (const key of [
      '5432',
      '5432/sctp',
      '5432/tcp/extra',
      'abcd/tcp',
      '5432/tcp\n',
    ]) {
      const result = evaluatePublishedBindings('postgres', PORTS, {
        [key]: [{ HostIp: '127.0.0.1', HostPort: '5600' }],
      });
      expect(result.ok).toBe(false);
      expect(result.issues.join('\n')).toMatch(/malformed container port key/);
    }
  });

  it('rejects unsupported protocols', () => {
    const result = evaluatePublishedBindings('postgres', PORTS, {
      '5432/udp': [{ HostIp: '127.0.0.1', HostPort: '5600' }],
    });
    expect(result.ok).toBe(false);
    expect(result.issues.join('\n')).toMatch(/unsupported protocol/);
  });

  it('rejects null, empty and non-object published port values', () => {
    for (const value of [null, {}, [], '{"5432/tcp":[]}', 42, true]) {
      const result = evaluatePublishedBindings('postgres', PORTS, value);
      expect(result.ok).toBe(false);
      expect(result.issues.length).toBeGreaterThan(0);
    }
    expect(
      evaluatePublishedBindings('postgres', PORTS, null).issues.join('\n'),
    ).toMatch(/must be a JSON object/);
    expect(
      evaluatePublishedBindings('postgres', PORTS, {}).issues.join('\n'),
    ).toMatch(/empty/);
  });

  it('rejects non-array and empty binding lists', () => {
    const notArray = evaluatePublishedBindings('postgres', PORTS, {
      '5432/tcp': { HostIp: '127.0.0.1', HostPort: '5600' },
    });
    expect(notArray.ok).toBe(false);
    expect(notArray.issues.join('\n')).toMatch(/must be an array/);

    const emptyList = evaluatePublishedBindings('postgres', PORTS, {
      '5432/tcp': [],
    });
    expect(emptyList.ok).toBe(false);
    expect(emptyList.issues.join('\n')).toMatch(/binding list .*empty/);
  });

  it('rejects non-object binding entries', () => {
    for (const entry of [null, 'x', [], 42]) {
      const result = evaluatePublishedBindings('postgres', PORTS, {
        '5432/tcp': [entry],
      });
      expect(result.ok).toBe(false);
      expect(result.issues.join('\n')).toMatch(/must be an object/);
    }
  });

  it('rejects multiple bindings even when they are duplicates', () => {
    const result = evaluatePublishedBindings('postgres', PORTS, {
      '5432/tcp': [
        { HostIp: '127.0.0.1', HostPort: '5600' },
        { HostIp: '127.0.0.1', HostPort: '5600' },
      ],
    });
    expect(result.ok).toBe(false);
    expect(result.issues.join('\n')).toMatch(/2 bindings/);
  });

  it('rejects missing, empty, wildcard, IPv6 and invalid HostIp values', () => {
    const invalidHostIps: unknown[] = [
      undefined,
      '',
      '0.0.0.0',
      '::1',
      '::',
      '127.0.0.2',
      123,
    ];
    for (const hostIp of invalidHostIps) {
      const binding: Record<string, unknown> = { HostPort: '5600' };
      if (hostIp !== undefined) binding.HostIp = hostIp;
      const result = evaluatePublishedBindings('postgres', PORTS, {
        '5432/tcp': [binding],
      });
      expect(result.ok).toBe(false);
      expect(result.issues.join('\n')).toMatch(/HostIp must be 127\.0\.0\.1/);
    }
  });

  it('rejects missing, empty, non-integer and out-of-range HostPort values', () => {
    const invalidHostPorts: unknown[] = [
      undefined,
      '',
      '5600.5',
      'abc',
      5600,
      '0',
      '65536',
    ];
    for (const hostPort of invalidHostPorts) {
      const binding: Record<string, unknown> = { HostIp: '127.0.0.1' };
      if (hostPort !== undefined) binding.HostPort = hostPort;
      const result = evaluatePublishedBindings('postgres', PORTS, {
        '5432/tcp': [binding],
      });
      expect(result.ok).toBe(false);
      expect(result.issues.join('\n')).toMatch(/HostPort/);
    }
  });
});

describe('published binding parser', () => {
  it('returns structured bindings for a valid map', () => {
    const parsed = parsePublishedBindings(postgresPublished);
    expect(parsed.ok).toBe(true);
    expect(parsed.issues).toEqual([]);
    expect(parsed.bindings).toEqual([
      {
        containerPort: 5432,
        protocol: 'tcp',
        hostIp: '127.0.0.1',
        hostPort: 5600,
      },
    ]);
  });

  it('fails closed without returning bindings for invalid input', () => {
    const parsed = parsePublishedBindings({
      '5432/udp': [{ HostIp: '127.0.0.1', HostPort: '5600' }],
    });
    expect(parsed.ok).toBe(false);
    expect(parsed.bindings).toEqual([]);
    expect(parsed.issues.join('\n')).toMatch(/unsupported protocol/);
  });
});

describe('published binding inspection', () => {
  const listingOk: CommandResult = {
    code: 0,
    stdout: 'container-id\n',
    stderr: '',
  };

  it('uses structured docker inspect JSON and accepts loopback bindings', () => {
    const calls: string[][] = [];
    const result = verifyPublishedBindings(
      CONFIG,
      METADATA,
      'garage',
      fakeDocker(
        listingOk,
        {
          labelsJson: containerLabels(CONFIG, METADATA, 'garage'),
          portsJson: garagePublished,
        },
        calls,
      ),
    );
    expect(result).toEqual({ ok: true, issues: [] });
    expect(calls).toHaveLength(3);
    expect(calls[0]?.[0]).toBe('ps');
    expect(calls[1]).toEqual([
      'inspect',
      '--format',
      '{{json .Config.Labels}}',
      'container-id',
    ]);
    expect(calls[2]).toEqual([
      'inspect',
      '--format',
      '{{json .NetworkSettings.Ports}}',
      'container-id',
    ]);
  });

  const labelsOk = () => ({
    labelsJson: containerLabels(CONFIG, METADATA, 'postgres'),
  });

  it('fails closed when listing fails', () => {
    const result = verifyPublishedBindings(
      CONFIG,
      METADATA,
      'postgres',
      fakeDocker(
        { code: 1, stdout: '', stderr: 'daemon unavailable' },
        { ...labelsOk(), portsJson: postgresPublished },
      ),
    );
    expect(result.ok).toBe(false);
    expect(result.issues.join('\n')).toMatch(
      /Failed to list the postgres container/,
    );
  });

  it('fails closed when the container is absent or duplicated', () => {
    const absent = verifyPublishedBindings(
      CONFIG,
      METADATA,
      'postgres',
      fakeDocker(
        { code: 0, stdout: '', stderr: '' },
        { ...labelsOk(), portsJson: postgresPublished },
      ),
    );
    expect(absent.ok).toBe(false);
    expect(absent.issues.join('\n')).toMatch(/absent/);

    const multiple = verifyPublishedBindings(
      CONFIG,
      METADATA,
      'postgres',
      fakeDocker(
        { code: 0, stdout: 'one\ntwo\n', stderr: '' },
        { ...labelsOk(), portsJson: postgresPublished },
      ),
    );
    expect(multiple.ok).toBe(false);
    expect(multiple.issues.join('\n')).toMatch(/Multiple containers/);
  });

  it('rejects non-string container label values', () => {
    const result = verifyPublishedBindings(
      CONFIG,
      METADATA,
      'postgres',
      fakeDocker(listingOk, {
        labels: {
          code: 0,
          stdout: JSON.stringify({ 'com.docker.compose.project': 123 }),
          stderr: '',
        },
        portsJson: postgresPublished,
      }),
    );
    expect(result.ok).toBe(false);
    expect(result.issues.join('\n')).toMatch(
      /Malformed container label com\.docker\.compose\.project for postgres: value must be a string/,
    );
  });

  it('rejects another slot container identity under the selected project', () => {
    const t2 = fixture('t2');
    const result = verifyPublishedBindings(
      t2.config,
      t2.metadata,
      'postgres',
      fakeDocker(listingOk, {
        labelsJson: containerLabels(CONFIG, METADATA, 'postgres', {
          'com.docker.compose.project': t2.config.composeProject,
        }),
        portsJson: {
          '5432/tcp': [{ HostIp: '127.0.0.1', HostPort: '5700' }],
        },
      }),
    );
    expect(result.ok).toBe(false);
    const issues = result.issues.join('\n');
    expect(issues).toMatch(/label .*slot is "t1"/);
    expect(issues).toMatch(/label .*generation/);
  });

  it('fails closed on malformed label inspect evidence', () => {
    const labelInspectFailed = verifyPublishedBindings(
      CONFIG,
      METADATA,
      'postgres',
      fakeDocker(listingOk, {
        labels: { code: 1, stdout: '', stderr: 'inspect boom' },
        portsJson: postgresPublished,
      }),
    );
    expect(labelInspectFailed.ok).toBe(false);
    expect(labelInspectFailed.issues.join('\n')).toMatch(
      /Failed to inspect ownership labels/,
    );

    for (const stdout of ['{not json', 'null', '[]', '"x"']) {
      const malformed = verifyPublishedBindings(
        CONFIG,
        METADATA,
        'postgres',
        fakeDocker(listingOk, {
          labels: { code: 0, stdout, stderr: '' },
          portsJson: postgresPublished,
        }),
      );
      expect(malformed.ok).toBe(false);
    }
  });

  it('rejects wrong project, slot, generation and service labels', () => {
    const cases: Array<{
      name: string;
      overrides: Record<string, string | undefined>;
      pattern: RegExp;
    }> = [
      {
        name: 'foreign project',
        overrides: {
          'com.docker.compose.project': 'iserve-testenv-t1-ffffffff',
        },
        pattern: /belongs to compose project/,
      },
      {
        name: 'foreign slot',
        overrides: { [TEST_ENV_LABELS.slot]: 't2' },
        pattern: /label .*slot/,
      },
      {
        name: 'foreign generation',
        overrides: { [TEST_ENV_LABELS.generation]: 'deadbeef' },
        pattern: /label .*generation/,
      },
      {
        name: 'foreign worktree',
        overrides: { [TEST_ENV_LABELS.worktree]: 'ffffffffffff' },
        pattern: /label .*worktree/,
      },
      {
        name: 'foreign service',
        overrides: { 'com.docker.compose.service': 'garage' },
        pattern: /label com\.docker\.compose\.service/,
      },
      {
        name: 'missing owner label',
        overrides: { [TEST_ENV_LABELS.owner]: undefined },
        pattern: /missing label .*owner/,
      },
    ];
    for (const item of cases) {
      const result = verifyPublishedBindings(
        CONFIG,
        METADATA,
        'postgres',
        fakeDocker(listingOk, {
          labelsJson: containerLabels(
            CONFIG,
            METADATA,
            'postgres',
            item.overrides,
          ),
          portsJson: postgresPublished,
        }),
      );
      expect(result.ok).toBe(false);
      expect(result.issues.join('\n')).toMatch(item.pattern);
    }
  });

  it('rejects metadata whose slot, worktree or resource identity mismatches config', () => {
    const t2 = fixture('t2');
    const identityCases: Array<[TestEnvConfig, TestEnvMetadata, RegExp]> = [
      [t2.config, METADATA, /metadata slot/],
      [
        { ...CONFIG, worktreeHash: 'ffffffffffff' },
        METADATA,
        /metadata worktree/,
      ],
      [
        { ...CONFIG, composeProject: 'iserve-testenv-t1-ffffffff' },
        METADATA,
        /metadata compose project/,
      ],
      [
        CONFIG,
        {
          ...METADATA,
          volumes: { ...METADATA.volumes, postgres: 'foreign-vol' },
        },
        /does not belong to compose project/,
      ],
      [
        CONFIG,
        { ...METADATA, network: 'foreign-net' },
        /does not belong to compose project/,
      ],
    ];
    for (const [config, metadata, pattern] of identityCases) {
      let called = false;
      const result = verifyPublishedBindings(
        config,
        metadata,
        'postgres',
        () => {
          called = true;
          return listingOk;
        },
      );
      expect(result.ok).toBe(false);
      expect(result.issues.join('\n')).toMatch(pattern);
      expect(called).toBe(false);
    }
  });

  it('rejects duplicate or malformed metadata ports before invoking docker', () => {
    const cases: Array<[TestEnvPorts, RegExp]> = [
      [
        { postgres: 5600, garageS3: 5600, garageAdmin: 5602 },
        /test-environment ports must be distinct/,
      ],
      [
        { postgres: 0, garageS3: 5601, garageAdmin: 5602 },
        /invalid test-environment port 0/,
      ],
      [
        { postgres: 65536, garageS3: 5601, garageAdmin: 5602 },
        /invalid test-environment port 65536/,
      ],
      [
        { postgres: 1.5, garageS3: 5601, garageAdmin: 5602 },
        /invalid test-environment port 1\.5/,
      ],
    ];
    for (const [ports, pattern] of cases) {
      let called = false;
      const result = verifyPublishedBindings(
        CONFIG,
        { ...METADATA, ports },
        'postgres',
        () => {
          called = true;
          return { code: 0, stdout: 'container-id\n', stderr: '' };
        },
      );
      expect(result.ok).toBe(false);
      expect(result.issues.join('\n')).toMatch(pattern);
      expect(called).toBe(false);
    }
  });

  it('rejects metadata ports outside the selected slot range', () => {
    const result = verifyPublishedBindings(
      CONFIG,
      {
        ...METADATA,
        ports: { postgres: 5700, garageS3: 5601, garageAdmin: 5602 },
      },
      'postgres',
      () => listingOk,
    );
    expect(result.ok).toBe(false);
    expect(result.issues.join('\n')).toMatch(/outside slot t1 range/);
  });

  it('fails closed when port inspect fails or emits invalid JSON', () => {
    const failed = verifyPublishedBindings(
      CONFIG,
      METADATA,
      'postgres',
      fakeDocker(listingOk, {
        ...labelsOk(),
        ports: { code: 1, stdout: '', stderr: 'inspect boom' },
      }),
    );
    expect(failed.ok).toBe(false);
    expect(failed.issues.join('\n')).toMatch(
      /Failed to inspect published ports/,
    );

    for (const stdout of ['{not json', 'null', '{}']) {
      const invalid = verifyPublishedBindings(
        CONFIG,
        METADATA,
        'postgres',
        fakeDocker(listingOk, {
          ...labelsOk(),
          ports: { code: 0, stdout, stderr: '' },
        }),
      );
      expect(invalid.ok).toBe(false);
    }
  });

  it('rejects non-loopback bindings through inspect evidence', () => {
    const result = verifyPublishedBindings(
      CONFIG,
      METADATA,
      'postgres',
      fakeDocker(listingOk, {
        ...labelsOk(),
        portsJson: {
          '5432/tcp': [{ HostIp: '0.0.0.0', HostPort: '5600' }],
        },
      }),
    );
    expect(result.ok).toBe(false);
    expect(result.issues.join('\n')).toMatch(/HostIp must be 127\.0\.0\.1/);
  });

  it('accepts t2 loopback bindings for the t2 slot only', () => {
    const t2 = fixture('t2');
    const result = verifyPublishedBindings(
      t2.config,
      t2.metadata,
      'postgres',
      fakeDocker(listingOk, {
        labelsJson: containerLabels(t2.config, t2.metadata, 'postgres'),
        portsJson: {
          '5432/tcp': [{ HostIp: '127.0.0.1', HostPort: '5700' }],
        },
      }),
    );
    expect(result).toEqual({ ok: true, issues: [] });
  });

  it('fails closed on malformed container status evidence', async () => {
    const listing = { code: 0, stdout: 'container-id\n', stderr: '' };
    for (const stdout of ['', 'running', 'running|healthy', '|healthy|name']) {
      await expect(
        getServiceStatus(CONFIG, METADATA, 'postgres', (args) =>
          args[0] === 'ps' ? listing : { code: 0, stdout, stderr: '' },
        ),
      ).rejects.toThrow(/Malformed docker inspect output/);
    }
    await expect(
      getServiceStatus(CONFIG, METADATA, 'postgres', (args) =>
        args[0] === 'ps'
          ? listing
          : {
              code: 0,
              stdout: 'running|healthy|/iserve-postgres-1\n',
              stderr: '',
            },
      ),
    ).resolves.toEqual({
      state: 'running',
      health: 'healthy',
      containerName: 'iserve-postgres-1',
    });
  });

  it('rejects unsupported services before invoking docker', () => {
    let calls = 0;
    const result = verifyPublishedBindings(CONFIG, METADATA, 'redis', () => {
      calls += 1;
      return listingOk;
    });
    expect(result.ok).toBe(false);
    expect(result.issues.join('\n')).toMatch(
      /Unsupported test-environment service/,
    );
    expect(calls).toBe(0);
  });
});

describe('compose environment identity', () => {
  it('passes every compose variable with distinct t1 and t2 identities and loopback ports', () => {
    const yaml = readFileSync(
      resolve(import.meta.dir, '../../compose.test-env.yaml'),
      'utf8',
    );
    const required = [...yaml.matchAll(/\$\{([A-Z0-9_]+):\?/g)].map(
      (match) => match[1] as string,
    );
    expect(required.length).toBeGreaterThan(0);
    const t1 = fixture('t1');
    const t2 = fixture('t2');
    const env1 = composeEnvironment(t1.config, t1.metadata, t1.secrets);
    const env2 = composeEnvironment(t2.config, t2.metadata, t2.secrets);
    for (const key of required) {
      expect(env1[key]).toBeTruthy();
      expect(env2[key]).toBeTruthy();
    }
    for (const [label, key] of [
      ['project', 'TEST_ENV_COMPOSE_PROJECT'],
      ['slot', 'TEST_ENV_SLOT'],
      ['generation', 'TEST_ENV_GENERATION'],
      ['environment', 'TEST_ENV_ENVIRONMENT_ID'],
      ['postgres volume', 'TEST_ENV_PG_VOLUME'],
      ['garage meta volume', 'TEST_ENV_GARAGE_META_VOLUME'],
      ['garage data volume', 'TEST_ENV_GARAGE_DATA_VOLUME'],
      ['network', 'TEST_ENV_NETWORK'],
      ['postgres user', 'POSTGRES_USER'],
      ['postgres database', 'POSTGRES_DB'],
      ['garage bucket', 'GARAGE_DEFAULT_BUCKET'],
      ['s3 access key', 'GARAGE_DEFAULT_ACCESS_KEY'],
    ] as const) {
      expect(env1[key], `${label} must differ by slot`).not.toBe(env2[key]);
    }
    expect(env1.TEST_ENV_SLOT).toBe('t1');
    expect(env2.TEST_ENV_SLOT).toBe('t2');
    expect(env1.TEST_ENV_PG_PORT).toBe('5600');
    expect(env2.TEST_ENV_PG_PORT).toBe('5700');
    expect(composeBaseArgs(t1.config, t1.metadata)).toEqual([
      'compose',
      '-p',
      t1.metadata.composeProject,
      '-f',
      t1.config.composeFile,
    ]);
    expect(yaml).not.toMatch(/0\.0\.0\.0:|:\d+:5432/);
    expect(yaml.match(/127\.0\.0\.1:\$\{TEST_ENV_/g)?.length).toBe(3);
  });

  it('refuses mismatched slot, worktree, project, volumes and secrets', () => {
    const t2 = fixture('t2');
    expect(() => composeEnvironment(t2.config, METADATA, t2.secrets)).toThrow(
      TestEnvError,
    );
    expect(() =>
      composeEnvironment(
        CONFIG,
        { ...METADATA, worktreeHash: 'ffffffffffff' },
        SECRETS,
      ),
    ).toThrow(/metadata worktree/);
    expect(() =>
      composeEnvironment(
        CONFIG,
        { ...METADATA, composeProject: 'iserve-testenv-t1-ffffffff' },
        SECRETS,
      ),
    ).toThrow(/metadata compose project/);
    expect(() =>
      composeEnvironment(
        CONFIG,
        {
          ...METADATA,
          volumes: { ...METADATA.volumes, garageData: 'foreign' },
        },
        SECRETS,
      ),
    ).toThrow(/does not belong to compose project/);
    expect(() =>
      composeEnvironment(CONFIG, METADATA, { ...SECRETS, slot: 't2' }),
    ).toThrow(/secrets slot/);
    expect(() =>
      composeEnvironment(CONFIG, METADATA, {
        ...SECRETS,
        generation: 'ffffffff',
      }),
    ).toThrow(/secrets generation/);
  });
});
