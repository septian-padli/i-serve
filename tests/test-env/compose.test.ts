import { describe, expect, it } from 'bun:test';
import {
  evaluatePublishedBindings,
  parsePublishedBindings,
  verifyPublishedBindings,
} from '../../scripts/test-env/compose';
import type {
  CommandResult,
  TestEnvConfig,
  TestEnvMetadata,
  TestEnvPorts,
} from '../../scripts/test-env/types';

const PORTS: TestEnvPorts = {
  postgres: 5600,
  garageS3: 5601,
  garageAdmin: 5602,
};
const CONFIG = {} as unknown as TestEnvConfig;
const METADATA = {
  composeProject: 'iserve-testenv-t1-abcdef12',
  ports: PORTS,
} as unknown as TestEnvMetadata;

const postgresPublished = {
  '5432/tcp': [{ HostIp: '127.0.0.1', HostPort: '5600' }],
};

const garagePublished = {
  '3900/tcp': [{ HostIp: '127.0.0.1', HostPort: '5601' }],
  '3903/tcp': [{ HostIp: '127.0.0.1', HostPort: '5602' }],
};

function fakeDocker(
  listing: CommandResult,
  inspect: CommandResult,
  calls: string[][] = [],
): (args: string[]) => CommandResult {
  return (args) => {
    calls.push(args);
    return args[0] === 'ps' ? listing : inspect;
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
        { code: 0, stdout: JSON.stringify(garagePublished), stderr: '' },
        calls,
      ),
    );
    expect(result).toEqual({ ok: true, issues: [] });
    expect(calls).toHaveLength(2);
    expect(calls[0]?.[0]).toBe('ps');
    expect(calls[1]).toEqual([
      'inspect',
      '--format',
      '{{json .NetworkSettings.Ports}}',
      'container-id',
    ]);
  });

  it('fails closed when listing fails', () => {
    const result = verifyPublishedBindings(
      CONFIG,
      METADATA,
      'postgres',
      fakeDocker(
        { code: 1, stdout: '', stderr: 'daemon unavailable' },
        { code: 0, stdout: '', stderr: '' },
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
        { code: 0, stdout: '', stderr: '' },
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
        { code: 0, stdout: '', stderr: '' },
      ),
    );
    expect(multiple.ok).toBe(false);
    expect(multiple.issues.join('\n')).toMatch(/Multiple containers/);
  });

  it('fails closed when inspect fails or emits invalid JSON', () => {
    const failed = verifyPublishedBindings(
      CONFIG,
      METADATA,
      'postgres',
      fakeDocker(listingOk, { code: 1, stdout: '', stderr: 'inspect boom' }),
    );
    expect(failed.ok).toBe(false);
    expect(failed.issues.join('\n')).toMatch(
      /Failed to inspect published ports/,
    );

    const invalidJson = verifyPublishedBindings(
      CONFIG,
      METADATA,
      'postgres',
      fakeDocker(listingOk, { code: 0, stdout: '{not json', stderr: '' }),
    );
    expect(invalidJson.ok).toBe(false);
    expect(invalidJson.issues.join('\n')).toMatch(
      /Failed to parse published ports JSON/,
    );
  });

  it('fails closed on null or empty JSON from inspect', () => {
    for (const stdout of ['null', '{}']) {
      const result = verifyPublishedBindings(
        CONFIG,
        METADATA,
        'postgres',
        fakeDocker(listingOk, { code: 0, stdout, stderr: '' }),
      );
      expect(result.ok).toBe(false);
    }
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
