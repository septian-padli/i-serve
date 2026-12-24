import { describe, expect, test } from 'bun:test';
import { mkdtemp, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  assertDisposableDrillTargets,
  computeSha256,
  DisposableTargetError,
  isOwnedTempPath,
  reconcileAssetInventory,
  sanitizeDiagnostic,
  type AssetInventory,
} from '../../scripts/verification/backup-restore-drill';

const SOURCE =
  'postgresql://testrole:test-secret@127.0.0.1:5601/iserve_r5_h4_test';
const TARGET =
  'postgresql://testrole:test-secret@127.0.0.1:5601/iserve_r5_h4_restore_test';
const DEV =
  'postgresql://owner:owner-secret@127.0.0.1:5601/iserve_r5_dev';

describe('disposable backup/restore drill guards', () => {
  test('accepts only the explicit disposable source/target pair', () => {
    const result = assertDisposableDrillTargets(SOURCE, TARGET, {
      devUrl: DEV,
    });
    expect(result.source.database).toBe('iserve_r5_h4_test');
    expect(result.target.database).toBe('iserve_r5_h4_restore_test');
    expect(result.source.port).toBe('5601');
  });

  test('refuses production, non-loopback, unexpected port, and live databases', () => {
    expect(() =>
      assertDisposableDrillTargets(DEV, TARGET, { devUrl: DEV }),
    ).toThrow();
    expect(() =>
      assertDisposableDrillTargets(SOURCE, SOURCE, { devUrl: DEV }),
    ).toThrow(DisposableTargetError);
    expect(() =>
      assertDisposableDrillTargets(
        SOURCE.replace('127.0.0.1', 'db.internal'),
        TARGET,
        { devUrl: DEV },
      ),
    ).toThrow();
    expect(() =>
      assertDisposableDrillTargets(SOURCE.replace(':5601', ':5432'), TARGET, {
        devUrl: DEV,
      }),
    ).toThrow();
    expect(() =>
      assertDisposableDrillTargets(
        SOURCE,
        TARGET.replace('iserve_r5_h4_restore_test', 'iserve_live'),
        { devUrl: DEV },
      ),
    ).toThrow();
  });

  test('restricts cleanup to files inside the owned temp root', () => {
    expect(isOwnedTempPath('/tmp/iserve-drill-abc/assets/x.bin', '/tmp/iserve-drill-abc')).toBe(true);
    expect(isOwnedTempPath('/tmp/iserve-drill-abc', '/tmp/iserve-drill-abc')).toBe(false);
    expect(isOwnedTempPath('/tmp/iserve-drill-abc/../other/x.bin', '/tmp/iserve-drill-abc')).toBe(false);
    expect(isOwnedTempPath('/tmp/other/x.bin', '/tmp/iserve-drill-abc')).toBe(false);
  });

  test('redacts credentials and connection strings from diagnostics', () => {
    const text =
      'failed connecting to postgresql://testrole:test-secret@127.0.0.1:5601/iserve_r5_h4_test: test-secret';
    const cleaned = sanitizeDiagnostic(text, ['test-secret']);
    expect(cleaned).not.toContain('test-secret');
    expect(cleaned).not.toContain('testrole');
    expect(cleaned).toContain('[REDACTED]');
  });

  test('reconciles checksum inventory with missing, corrupted and orphan detection only', () => {
    const bytesA = new TextEncoder().encode('synthetic-asset-a');
    const bytesB = new TextEncoder().encode('synthetic-asset-b');
    const inventory: AssetInventory = {
      generatedAt: '2026-12-24T00:00:00.000Z',
      entryCount: 3,
      entries: [
        {
          objectKey: 'drill/a.bin',
          intendedState: 'present',
          contentType: 'application/octet-stream',
          byteSize: bytesA.length,
          sha256: computeSha256(bytesA),
          assetKind: 'image',
        },
        {
          objectKey: 'drill/missing.bin',
          intendedState: 'missing',
          contentType: 'application/octet-stream',
          byteSize: bytesB.length,
          sha256: computeSha256(bytesB),
          assetKind: 'image',
        },
        {
          objectKey: 'drill/corrupt.bin',
          intendedState: 'corrupted',
          contentType: 'application/octet-stream',
          byteSize: bytesB.length,
          sha256: computeSha256(bytesB),
          assetKind: 'activity_question_audio',
        },
      ],
      orphanObjectKeys: ['drill/orphan.bin'],
      corruptionScenario: {
        objectKey: 'drill/corrupt.bin',
        actualSha256: computeSha256(new TextEncoder().encode('bad')),
      },
    };
    const files: Record<string, Uint8Array> = {
      'drill/a.bin': bytesA,
      'drill/corrupt.bin': new TextEncoder().encode('bad'),
      'drill/orphan.bin': bytesA,
    };
    const result = reconcileAssetInventory(inventory, new Map(Object.entries(files)));
    expect(result).toEqual({
      expected: 3,
      matched: 1,
      missingDetected: 1,
      corruptedDetected: 1,
      orphanDryRun: ['drill/orphan.bin'],
      failures: [
        { objectKey: 'drill/missing.bin', reason: 'missing' },
        { objectKey: 'drill/corrupt.bin', reason: 'corrupted' },
      ],
    });
  });

  test('removes only a disposable temp root created by the drill', async () => {
    const root = await mkdtemp(join(tmpdir(), 'iserve-r5-h4-test-'));
    const child = join(root, 'assets');
    expect(isOwnedTempPath(child, root)).toBe(true);
    await rm(root, { recursive: true, force: true });
    await expect(stat(root)).rejects.toThrow();
    expect(isOwnedTempPath(root, root)).toBe(false);
    const sibling = await mkdtemp(join(tmpdir(), 'iserve-r5-h4-sibling-'));
    await rm(sibling, { recursive: true, force: true });
  });
  test('rejects quote-bearing target identifiers before SQL and redacts short secrets', () => {
    expect(() =>
      assertDisposableDrillTargets(
        SOURCE,
        TARGET.replace('iserve_r5_h4_restore_test', "iserve_test_x'"),
        { devUrl: DEV },
      ),
    ).toThrow(DisposableTargetError);
    expect(sanitizeDiagnostic('pw=abc', ['abc'])).toBe('pw=[REDACTED]');
    expect(
      sanitizeDiagnostic(
        'failed postgresql://u:secret@127.0.0.1:5601/db',
        ['secret'],
      ),
    ).not.toContain('secret');
  });
});
