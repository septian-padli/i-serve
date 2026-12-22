import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expectedLabels, resolveConfig } from '../../scripts/test-env/config';
import {
  assertSafeComposeProject,
  evaluateOwnership,
  parseInspectedResources,
  validateComposeProjectLabel,
  validateOwnershipLabels,
  verifyOwnership,
  type OwnedContainer,
  type OwnedVolume,
} from '../../scripts/test-env/ownership';
import { createMetadata } from '../../scripts/test-env/metadata';
import {
  TEST_ENV_LABELS,
  TestEnvError,
  type TestEnvConfig,
  type TestEnvMetadata,
} from '../../scripts/test-env/types';

const PORTS = { postgres: 5600, garageS3: 5601, garageAdmin: 5602 };
const COMPOSE_PROJECT = 'com.docker.compose.project';

let tempRoot: string;
let config: TestEnvConfig;
let metadata: TestEnvMetadata;

function ownedLabels(): Record<string, string> {
  return expectedLabels(config, metadata);
}

function container(
  labels: Record<string, string> = ownedLabels(),
  name = 'iserve-postgres-1',
): OwnedContainer {
  return {
    id: `id-${name}`,
    name,
    service: 'postgres',
    state: 'running',
    labels: { [COMPOSE_PROJECT]: config.composeProject, ...labels },
  };
}

function volume(
  name: string = metadata.volumes.postgres,
  labels: Record<string, string> = ownedLabels(),
): OwnedVolume {
  return {
    name,
    labels: { [COMPOSE_PROJECT]: config.composeProject, ...labels },
  };
}

function snapshot(
  overrides: {
    containers?: OwnedContainer[];
    volumes?: OwnedVolume[];
    networks?: OwnedVolume[];
  } = {},
) {
  return {
    containers: overrides.containers ?? [],
    volumes: overrides.volumes ?? [],
    networks: overrides.networks ?? [],
  };
}

beforeEach(() => {
  tempRoot = mkdtempSync(join(tmpdir(), 'iserve-testenv-ownership-'));
  const worktree = join(tempRoot, 'worktree');
  mkdirSync(worktree, { recursive: true });
  config = resolveConfig(worktree, {
    ISE_TEST_ENV: 't1',
    ISE_TEST_ENV_STATE_ROOT: join(tempRoot, 'state'),
  });
  metadata = createMetadata(config, 'aabbccdd', PORTS);
});

afterEach(() => {
  rmSync(tempRoot, { recursive: true, force: true });
});

describe('compose project safety', () => {
  it('accepts a scoped test-environment project', () => {
    expect(() =>
      assertSafeComposeProject('iserve-testenv-t1-abcdef12'),
    ).not.toThrow();
  });

  it('rejects empty, default and development projects', () => {
    for (const project of ['', 'default', 'dev', 'development', 'iserve']) {
      expect(() => assertSafeComposeProject(project)).toThrow(TestEnvError);
    }
    expect(() => assertSafeComposeProject('Unsafe Project')).toThrow(
      /Unsafe compose project/,
    );
  });
});

describe('ownership evaluation', () => {
  it('accepts a fully owned snapshot', () => {
    const report = evaluateOwnership(
      config,
      metadata,
      snapshot({
        containers: [container()],
        volumes: [volume()],
        networks: [
          {
            name: metadata.network,
            labels: {
              [COMPOSE_PROJECT]: config.composeProject,
              ...ownedLabels(),
            },
          },
        ],
      }),
    );
    expect(report.ok).toBe(true);
    expect(report.issues).toEqual([]);
  });

  it('allows a partial snapshot of owned resources', () => {
    const report = evaluateOwnership(
      config,
      metadata,
      snapshot({ containers: [container()] }),
    );
    expect(report.ok).toBe(true);
  });

  it('rejects a missing ownership label', () => {
    const labels = ownedLabels();
    delete labels[TEST_ENV_LABELS.slot];
    const report = evaluateOwnership(
      config,
      metadata,
      snapshot({ containers: [container(labels)] }),
    );
    expect(report.ok).toBe(false);
    expect(report.issues.join('\n')).toMatch(/missing label .*slot/);
  });

  it('rejects a foreign compose project label', () => {
    const labels = {
      ...ownedLabels(),
      [COMPOSE_PROJECT]: 'iserve-testenv-t1-ffffffff',
    };
    const report = evaluateOwnership(
      config,
      metadata,
      snapshot({ containers: [container(labels)] }),
    );
    expect(report.ok).toBe(false);
    expect(report.issues.join('\n')).toMatch(/belongs to compose project/);
  });

  it('rejects a missing compose project label on containers, volumes and networks', () => {
    const report = evaluateOwnership(
      config,
      metadata,
      snapshot({
        containers: [
          {
            id: 'id-container',
            name: 'iserve-postgres-1',
            service: 'postgres',
            state: 'running',
            labels: { ...ownedLabels() },
          },
        ],
        volumes: [
          {
            name: metadata.volumes.postgres,
            labels: { ...ownedLabels() },
          },
        ],
        networks: [
          {
            name: metadata.network,
            labels: { ...ownedLabels() },
          },
        ],
      }),
    );
    expect(report.ok).toBe(false);
    const issues = report.issues.join('\n');
    expect(issues).toMatch(
      /container .*missing label com\.docker\.compose\.project/,
    );
    expect(issues).toMatch(
      /volume .*missing label com\.docker\.compose\.project/,
    );
    expect(issues).toMatch(
      /network .*missing label com\.docker\.compose\.project/,
    );
  });

  it('rejects foreign compose project labels on volumes and networks', () => {
    const foreignProject = 'iserve-testenv-t1-ffffffff';
    const foreignLabels = {
      ...ownedLabels(),
      [COMPOSE_PROJECT]: foreignProject,
    };
    const report = evaluateOwnership(
      config,
      metadata,
      snapshot({
        volumes: [volume(metadata.volumes.postgres, foreignLabels)],
        networks: [{ name: metadata.network, labels: foreignLabels }],
      }),
    );
    expect(report.ok).toBe(false);
    expect(report.issues.join('\n')).toMatch(
      /volume .*belongs to compose project/,
    );
    expect(report.issues.join('\n')).toMatch(
      /network .*belongs to compose project/,
    );
  });

  it('rejects foreign worktree and generation labels', () => {
    const report = evaluateOwnership(
      config,
      metadata,
      snapshot({
        containers: [
          container({
            ...ownedLabels(),
            [TEST_ENV_LABELS.worktree]: 'ffffffffffff',
            [TEST_ENV_LABELS.generation]: 'deadbeef',
          }),
        ],
      }),
    );
    expect(report.ok).toBe(false);
    expect(report.issues.join('\n')).toMatch(/worktree/);
    expect(report.issues.join('\n')).toMatch(/generation/);
  });

  it('rejects a foreign volume name or volume labels', () => {
    const wrongName = evaluateOwnership(
      config,
      metadata,
      snapshot({ volumes: [volume('foreign-volume')] }),
    );
    expect(wrongName.ok).toBe(false);
    expect(wrongName.issues.join('\n')).toMatch(/unexpected volume/);

    const wrongLabels = evaluateOwnership(
      config,
      metadata,
      snapshot({
        volumes: [
          volume(metadata.volumes.postgres, {
            ...ownedLabels(),
            [TEST_ENV_LABELS.owner]: 'someone-else',
          }),
        ],
      }),
    );
    expect(wrongLabels.ok).toBe(false);
    expect(wrongLabels.issues.join('\n')).toMatch(/label .*owner/);
  });

  it('rejects metadata and resources belonging to another slot', () => {
    const t2Config = resolveConfig(join(tempRoot, 'worktree'), {
      ISE_TEST_ENV: 't2',
      ISE_TEST_ENV_STATE_ROOT: join(tempRoot, 'state'),
    });
    const t2Metadata = createMetadata(t2Config, '11223344', {
      postgres: 5700,
      garageS3: 5701,
      garageAdmin: 5702,
    });
    const t1Labels = ownedLabels();
    const report = evaluateOwnership(
      t2Config,
      t2Metadata,
      snapshot({
        containers: [
          container({
            ...t1Labels,
          }),
        ],
        volumes: [
          volume(t2Metadata.volumes.postgres, {
            ...t1Labels,
            [COMPOSE_PROJECT]: t2Config.composeProject,
          }),
        ],
      }),
    );
    expect(report.ok).toBe(false);
    expect(report.issues.join('\n')).toMatch(/slot/);
    expect(report.issues.join('\n')).toMatch(/generation/);
  });

  it('fails closed when metadata belongs to a different slot or worktree', () => {
    const t2Config = resolveConfig(join(tempRoot, 'worktree'), {
      ISE_TEST_ENV: 't2',
      ISE_TEST_ENV_STATE_ROOT: join(tempRoot, 'state'),
    });
    const mismatchedSlot = evaluateOwnership(t2Config, metadata, snapshot());
    expect(mismatchedSlot.ok).toBe(false);
    expect(mismatchedSlot.issues.join('\n')).toMatch(
      /metadata slot "t1" does not match selected slot "t2"/,
    );
    const mismatchedWorktree = evaluateOwnership(
      { ...config, worktreeHash: 'ffffffffffff' },
      metadata,
      snapshot(),
    );
    expect(mismatchedWorktree.ok).toBe(false);
    expect(mismatchedWorktree.issues.join('\n')).toMatch(/metadata worktree/);
    const report = verifyOwnership(t2Config, metadata);
    expect(report.ok).toBe(false);
    expect(report.issues.join('\n')).toMatch(/slot/);
  });

  it('rejects foreign slot label in an otherwise owned t1 snapshot', () => {
    const labels = { ...ownedLabels(), [TEST_ENV_LABELS.slot]: 't2' };
    const report = evaluateOwnership(
      config,
      metadata,
      snapshot({ containers: [container(labels)] }),
    );
    expect(report.ok).toBe(false);
    expect(report.issues.join('\n')).toMatch(/label .*slot is "t2"/);
    expect(
      validateComposeProjectLabel(
        { [COMPOSE_PROJECT]: 'iserve-testenv-t2-abcdef12' },
        config.composeProject,
        'container test',
      ).join('\n'),
    ).toMatch(/belongs to compose project/);
  });

  it('keeps volume and network ownership distinct across slots', () => {
    const t2Config = resolveConfig(join(tempRoot, 'worktree'), {
      ISE_TEST_ENV: 't2',
      ISE_TEST_ENV_STATE_ROOT: join(tempRoot, 'state'),
    });
    const t2Metadata = createMetadata(t2Config, '11223344', {
      postgres: 5700,
      garageS3: 5701,
      garageAdmin: 5702,
    });
    const allNames = [
      ...Object.values(metadata.volumes),
      ...Object.values(t2Metadata.volumes),
    ];
    expect(new Set(allNames).size).toBe(allNames.length);
    expect(t2Metadata.network).not.toBe(metadata.network);

    const report = evaluateOwnership(
      t2Config,
      t2Metadata,
      snapshot({
        volumes: [
          volume(metadata.volumes.postgres, {
            ...ownedLabels(),
            [COMPOSE_PROJECT]: t2Config.composeProject,
          }),
        ],
        networks: [
          {
            name: metadata.network,
            labels: {
              ...ownedLabels(),
              [COMPOSE_PROJECT]: t2Config.composeProject,
            },
          },
        ],
      }),
    );
    expect(report.ok).toBe(false);
    const issues = report.issues.join('\n');
    expect(issues).toMatch(/unexpected volume/);
    expect(issues).toMatch(/unexpected network/);
    expect(issues).toMatch(/label .*slot is "t1"/);
  });

  it('rejects a container owned by another slot under the selected project', () => {
    const t2Config = resolveConfig(join(tempRoot, 'worktree'), {
      ISE_TEST_ENV: 't2',
      ISE_TEST_ENV_STATE_ROOT: join(tempRoot, 'state'),
    });
    const t2Metadata = createMetadata(t2Config, '11223344', {
      postgres: 5700,
      garageS3: 5701,
      garageAdmin: 5702,
    });
    const report = evaluateOwnership(
      t2Config,
      t2Metadata,
      snapshot({
        containers: [
          container({
            ...ownedLabels(),
            [COMPOSE_PROJECT]: t2Config.composeProject,
          }),
        ],
      }),
    );
    expect(report.ok).toBe(false);
    const issues = report.issues.join('\n');
    expect(issues).toMatch(/label .*slot is "t1"/);
    expect(issues).toMatch(/label .*generation/);
  });

  it('rejects extra resources returned by docker inspect', () => {
    const parsed = parseInspectedResources(
      'volume',
      metadata.volumes.postgres,
      JSON.stringify([
        {
          Name: metadata.volumes.postgres,
          Labels: {
            [COMPOSE_PROJECT]: config.composeProject,
            ...ownedLabels(),
          },
        },
        {
          Name: 'foreign-volume',
          Labels: {
            [COMPOSE_PROJECT]: config.composeProject,
            ...ownedLabels(),
          },
        },
      ]),
    );
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) throw new Error('expected parsed resources');
    const report = evaluateOwnership(
      config,
      metadata,
      snapshot({ volumes: parsed.resources }),
    );
    expect(report.ok).toBe(false);
    expect(report.issues.join('\n')).toMatch(
      /volume foreign-volume: unexpected volume/,
    );
  });

  it('rejects a foreign network name', () => {
    const report = evaluateOwnership(
      config,
      metadata,
      snapshot({
        networks: [
          {
            name: 'foreign-network',
            labels: {
              [COMPOSE_PROJECT]: config.composeProject,
              ...ownedLabels(),
            },
          },
        ],
      }),
    );
    expect(report.ok).toBe(false);
    expect(report.issues.join('\n')).toMatch(/unexpected network/);
  });
});

describe('resource inspect parsing', () => {
  it('parses an inspect array and keeps only relevant labels', () => {
    const parsed = parseInspectedResources(
      'volume',
      metadata.volumes.postgres,
      JSON.stringify([
        {
          Name: metadata.volumes.postgres,
          Labels: {
            [COMPOSE_PROJECT]: config.composeProject,
            ...ownedLabels(),
            unrelated: 'ignored',
          },
        },
      ]),
    );
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) throw new Error('expected parsed resources');
    expect(parsed.resources).toEqual([
      {
        name: metadata.volumes.postgres,
        labels: {
          [COMPOSE_PROJECT]: config.composeProject,
          ...ownedLabels(),
        },
      },
    ]);
  });

  it('fails closed on malformed or non-array inspect output', () => {
    const malformed = parseInspectedResources(
      'volume',
      'fallback-volume',
      '{not json',
    );
    expect(malformed.ok).toBe(false);
    if (!malformed.ok) {
      expect(malformed.issue).toMatch(
        /Unexpected docker volume inspect output for fallback-volume/,
      );
    }
    for (const stdout of ['null', '{}', '{"Name":"x"}', '"x"']) {
      const parsed = parseInspectedResources(
        'network',
        'fallback-network',
        stdout,
      );
      expect(parsed.ok).toBe(false);
      if (!parsed.ok) {
        expect(parsed.issue).toMatch(/expected a JSON array/);
      }
    }
  });

  it('fails closed on malformed entries, missing names and mismatched resources', () => {
    for (const value of [
      [],
      [null],
      ['x'],
      [[]],
      [{ Labels: ownedLabels() }],
      [{ Name: 'other-network', Labels: ownedLabels() }],
    ]) {
      const parsed = parseInspectedResources(
        'network',
        metadata.network,
        JSON.stringify(value),
      );
      expect(parsed.ok).toBe(false);
      if (!parsed.ok) {
        expect(parsed.issue).toMatch(
          /expected one resource entry|must be an object|missing its Name|does not contain the requested resource/,
        );
      }
    }
  });
});

describe('label validation', () => {
  it('returns no issues for exact labels and reports each mismatch', () => {
    expect(
      validateOwnershipLabels(config, metadata, ownedLabels(), 'resource'),
    ).toEqual([]);
    const issues = validateOwnershipLabels(
      config,
      metadata,
      { ...ownedLabels(), [TEST_ENV_LABELS.environment]: 'other' },
      'resource',
    );
    expect(issues).toHaveLength(1);
    expect(issues[0]).toMatch(/resource: label .*environment/);
  });
});
