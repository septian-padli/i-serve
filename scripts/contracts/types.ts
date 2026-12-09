import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { generateApiTypes, TYPES_FILE } from './lib/generated-types';

const generated = await generateApiTypes();

if (process.argv.includes('--write')) {
  await Bun.write(TYPES_FILE, generated);
  console.log('PASS generated src/contracts/generated/api-types.ts');
} else {
  const committed = readFileSync(TYPES_FILE, 'utf8');
  assert.equal(
    committed,
    generated,
    'generated API types drift; run `bun scripts/contracts/types.ts --write`',
  );
  console.log('PASS generated API types match the committed bundle');
}
