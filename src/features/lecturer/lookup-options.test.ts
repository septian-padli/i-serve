import { describe, expect, test } from 'bun:test';
import {
  resolveScenarioOptions,
  scenarioLookupKey,
  type ScenarioOption,
} from './lookup-options';

const unitAOptions: ScenarioOption[] = [
  { value: 'ordering', label: 'Ordering' },
];

describe('scenario lookup options', () => {
  test('options loaded for one unit never leak into another unit', () => {
    const entryA = { unitSlug: 'unit-a', options: unitAOptions };
    expect(resolveScenarioOptions('unit-a', entryA)).toEqual(unitAOptions);
    expect(resolveScenarioOptions('unit-b', entryA)).toEqual([]);
  });

  test('no unit selected or no loaded entry yields an empty list', () => {
    expect(
      resolveScenarioOptions('all', { unitSlug: 'all', options: unitAOptions }),
    ).toEqual([]);
    expect(resolveScenarioOptions('unit-a', null)).toEqual([]);
  });

  test('lookup key is unit-specific and account-scoped', () => {
    const keyA = JSON.stringify(scenarioLookupKey('lecturer-a', 'unit-a'));
    expect(keyA).not.toEqual(
      JSON.stringify(scenarioLookupKey('lecturer-a', 'unit-b')),
    );
    expect(keyA).not.toEqual(
      JSON.stringify(scenarioLookupKey('lecturer-b', 'unit-a')),
    );
  });
});
