import assert from 'node:assert/strict';
import { BUNDLE_FILE, buildBundle, isObject, readYaml } from './lib/contracts';

const write = process.argv.includes('--write');
const { bundle } = await buildBundle();

if (write) {
  const text = `${Bun.YAML.stringify(bundle)}\n`;
  await Bun.write(BUNDLE_FILE, text);
  // Re-read to catch a serializer/parser disagreement before reporting success.
  const reparsed = await readYaml(BUNDLE_FILE);
  assert.ok(isObject(reparsed));
  assert.ok(
    Bun.deepEquals(reparsed, bundle, true),
    'written bundle does not round-trip',
  );
  console.log('PASS bundle written; semantic round-trip verified');
} else {
  const committed = await readYaml(BUNDLE_FILE);
  assert.ok(isObject(committed));
  assert.ok(
    Bun.deepEquals(committed, bundle, true),
    'bundle drift; run `bun scripts/contracts/bundle.ts --write` (canonical formatter: verification/validate_contracts.py --write-bundle)',
  );
  console.log(
    'PASS bundle drift check; regenerated bundle is semantically equal',
  );
}
