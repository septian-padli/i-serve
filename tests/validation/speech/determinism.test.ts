import { describe, expect, spyOn, test } from 'bun:test';
import { computeAudioSha256Hex } from '../../../src/features/activity/audio-validation';
import {
  makeWav,
  VALID_AUDIO_FIXTURES,
} from '../../../scripts/validation/speech/fixtures';
import {
  INVALID_AUDIO_FIXTURES,
  RESPONSE_FIXTURES,
} from '../../../scripts/validation/speech/fixtures-cases';
import {
  assessWithFixture,
  createAdapter,
  createFakeFetch,
  responseOutcome,
} from '../../../scripts/validation/speech/fake-provider';
import { makeSegmentInput } from '../../../scripts/validation/speech/fixtures-cases';
import { runCli } from '../../../scripts/validation/speech/run';

describe('P03 offline speech determinism and report integrity (A06, A08, A15, A20)', () => {
  test('all audio fixtures are pure deterministic functions', () => {
    for (const fixture of VALID_AUDIO_FIXTURES) {
      expect(computeAudioSha256Hex(fixture.bytes()), fixture.id).toBe(
        computeAudioSha256Hex(fixture.bytes()),
      );
    }
    for (const fixture of INVALID_AUDIO_FIXTURES) {
      expect(computeAudioSha256Hex(fixture.bytes()), fixture.id).toBe(
        computeAudioSha256Hex(fixture.bytes()),
      );
    }
    expect(makeWav({ frames: 100 })).toEqual(makeWav({ frames: 100 }));
  });

  test('repeated synthetic adapter calls yield byte-identical evidence and usage', async () => {
    for (const fixture of RESPONSE_FIXTURES) {
      const first = await assessWithFixture(fixture.id);
      const second = await assessWithFixture(fixture.id);
      expect(first.result, fixture.id).toEqual(second.result);
    }
  });

  test('fake provider never constructs a real Azure endpoint or credential', async () => {
    const fetchImpl = createFakeFetch(responseOutcome('valid-nested'));
    await createAdapter(fetchImpl).assessSegment(makeSegmentInput());
    expect(fetchImpl.calls.length).toBe(1);
    expect(fetchImpl.calls[0].url).toMatch(
      /^https:\/\/[^/]+\.stt\.speech\.microsoft\.com\//,
    );
    expect(fetchImpl.calls[0].headers['Ocp-Apim-Subscription-Key']).toBe(
      'synthetic-key-not-a-real-secret',
    );
  });

  test('CLI emits complete brief-aligned A01-A20 matrix with exact statuses', async () => {
    const result = await runCli(['--format', 'json']);
    expect(result.exitCode).toBe(0);
    expect(result.report.checks.map((c) => c.id)).toEqual(
      Array.from(
        { length: 20 },
        (_, i) => `A${String(i + 1).padStart(2, '0')}`,
      ),
    );
    expect(result.report.checks.find((c) => c.id === 'A01')?.title).toBe(
      'Document supported input audio contract',
    );
    expect(result.report.checks.find((c) => c.id === 'A20')?.title).toContain(
      'Remaining Azure config',
    );
    expect(result.report.summary.PASS_OFFLINE).toBe(14);
    expect(result.report.summary.PREPARED_NOT_EXECUTED).toBe(4);
    expect(result.report.summary.PARTIALLY_VERIFIED_OFFLINE).toBe(1);
    expect(result.report.summary.BLOCKED_ENVIRONMENT).toBe(1);
    expect(result.report.publicStatements.join(' ')).toContain(
      'No real student voice',
    );
  });

  test('CLI emits identical deterministic JSON and markdown reports', async () => {
    const first = await runCli(['--format', 'json']);
    const second = await runCli(['--format', 'json']);
    const markdown = await runCli(['--format', 'markdown']);
    expect(first.stdout).toBe(second.stdout);
    expect(markdown.exitCode).toBe(0);
    expect(markdown.stdout).toContain('A01');
    expect(markdown.stdout).toContain('A20');
  });

  test('ordinary logs and reports contain no sensitive audio or credential data', async () => {
    const logs: string[] = [];
    const methods = ['log', 'info', 'warn', 'error'] as const;
    const spies = methods.map((method) =>
      spyOn(console, method).mockImplementation((...args: unknown[]) => {
        logs.push(args.map(String).join(' '));
      }),
    );
    try {
      const result = await runCli(['--format', 'json']);
      await assessWithFixture('valid-nested');
      expect(result.stdout).not.toContain('synthetic-key-not-a-real-secret');
      expect(result.stdout).not.toContain('"bodyBytes"');
      expect(logs.join(' ')).not.toContain('synthetic-key-not-a-real-secret');
      expect(logs.join(' ')).not.toContain('Ocp-Apim-Subscription-Key');
    } finally {
      for (const spy of spies) spy.mockRestore();
    }
  });

  test('CLI rejects unknown arguments without emitting a report', async () => {
    const result = await runCli(['--unknown']);
    expect(result.exitCode).toBe(2);
    expect(result.errors).toEqual(['Unknown argument: --unknown']);
  });
});
