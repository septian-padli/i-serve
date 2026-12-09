import { describe, expect, test } from 'bun:test';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { renderToStaticMarkup } from 'react-dom/server';
import { toResultDetail } from './adapters';
import { PROTOTYPE_FIXTURES } from './fixtures';
import { useUnits } from './hooks';
import { PrototypeProvider } from './provider';

const sourceDir = dirname(fileURLToPath(import.meta.url));

function implementationFiles(): string[] {
  return readdirSync(sourceDir).filter(
    (name) =>
      (name.endsWith('.ts') || name.endsWith('.tsx')) &&
      !name.endsWith('.test.ts') &&
      !name.endsWith('.test.tsx'),
  );
}

function collectKeys(value: unknown, keys: Set<string>): Set<string> {
  if (Array.isArray(value)) {
    for (const item of value) collectKeys(item, keys);
  } else if (value !== null && typeof value === 'object') {
    for (const [key, item] of Object.entries(value)) {
      keys.add(key.toLowerCase());
      collectKeys(item, keys);
    }
  }
  return keys;
}

function Probe() {
  const units = useUnits();
  return <span>{units[0]?.slug}</span>;
}

describe('prototype boundaries', () => {
  test('implementation modules never touch browser storage or the network', () => {
    const forbidden = [
      /localStorage/,
      /sessionStorage/,
      /indexedDB/,
      /document\.cookie/,
      /\bfetch\s*\(/,
      /new WebSocket/,
      /getUserMedia/,
      /AudioContext/,
      /navigator\.mediaDevices/,
      /process\.env/,
    ];
    for (const file of implementationFiles()) {
      const source = readFileSync(join(sourceDir, file), 'utf8');
      for (const pattern of forbidden) {
        expect(
          pattern.test(source),
          `${file} matched forbidden pattern ${String(pattern)}`,
        ).toBe(false);
      }
    }
  });

  test('provider exposes fixtures without DOM or storage', () => {
    const markup = renderToStaticMarkup(
      <PrototypeProvider>
        <Probe />
      </PrototypeProvider>,
    );
    expect(markup).toContain('telephone-courtesy');
  });

  test('hooks require a provider', () => {
    expect(() => renderToStaticMarkup(<Probe />)).toThrow(
      /must be used within a PrototypeProvider/,
    );
  });

  test('student result projection exposes no answers, prompts or transcripts', () => {
    const forbidden = [
      'answer',
      'answerkey',
      'referenceanswer',
      'correctanswer',
      'expectedanswer',
      'answertext',
      'rubric',
      'rubricweights',
      'weights',
      'prompt',
      'systemprompt',
      'transcript',
      'audiourl',
      'recordingurl',
    ];
    for (const result of PROTOTYPE_FIXTURES.results) {
      const keys = collectKeys(toResultDetail(result), new Set());
      for (const key of keys) {
        expect(forbidden, `leaked key ${key}`).not.toContain(key);
      }
    }
  });
});
