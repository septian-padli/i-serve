import { describe, expect, test } from 'bun:test';
import {
  BUNDLE_FILE,
  buildBundle,
  readYaml,
} from '../../scripts/contracts/lib/contracts';
import {
  generateApiTypes,
  TYPES_FILE,
} from '../../scripts/contracts/lib/generated-types';
import { readFileSync } from 'node:fs';

describe('generated contract artifacts', () => {
  test('bundle is semantically reproducible from modular sources', async () => {
    const { bundle } = await buildBundle();
    const committed = await readYaml(BUNDLE_FILE);
    expect(Bun.deepEquals(committed, bundle, true)).toBe(true);
  });

  test('API types match the committed bundle', async () => {
    const generated = await generateApiTypes();
    expect(readFileSync(TYPES_FILE, 'utf8')).toBe(generated);
  });
});
