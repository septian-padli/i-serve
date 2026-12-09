import { describe, expect, test } from 'bun:test';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  toHistoryPage,
  toResultDetail,
  toScenarioPublicSummary,
  toSessionSummary,
  toUnitPublic,
  toUnitPublicSummary,
} from './adapters';
import { PROTOTYPE_FIXTURES } from './fixtures';
import { useUnits } from './hooks';
import { PrototypeProvider } from './provider';
import { createPrototypeState } from './store';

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

  test('student unit, scenario and history projections exclude lecturer-only configurations', () => {
    const state = createPrototypeState();
    const forbidden = [
      'referenceanswer',
      'expectedpoints',
      'referencedialogues',
      'guestprofile',
      'simulationfacts',
      'questiondetails',
      'vocabdetails',
      'lecturerscenarioconfigs',
      'rules',
    ];
    const studentPayloads = [
      ...state.units.map(toUnitPublicSummary),
      ...state.units.map((unit) => toUnitPublic(unit, state.scenarios)),
      ...state.scenarios.map(toScenarioPublicSummary),
      ...state.sessions.map(toSessionSummary),
      toHistoryPage(state.sessions),
    ];
    for (const payload of studentPayloads) {
      const keys = collectKeys(payload, new Set());
      for (const key of keys) {
        expect(forbidden, `leaked lecturer key ${key}`).not.toContain(key);
      }
    }
  });
  test('student state starts without any lecturer scenario configuration', () => {
    const state = createPrototypeState();
    expect(Object.keys(state.lecturerScenarioConfigs ?? {})).toHaveLength(0);
  });
});
