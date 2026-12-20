import assert from 'node:assert/strict';
import { loadSchemaRegistry } from './lib/contracts';
import {
  createReferenceValidator,
  loadFixtures,
  verifyFixtures,
} from './lib/validation';

const schemas = loadSchemaRegistry();
const validator = createReferenceValidator(schemas);
const summary = verifyFixtures(loadFixtures(), validator);

assert.equal(summary.total, 77, 'fixture count changed');
assert.equal(summary.valid, 38, 'valid fixture count changed');
assert.equal(summary.invalid, 39, 'invalid fixture count changed');

console.log(
  `PASS canonical fixtures; total ${summary.total}; valid ${summary.valid}; invalid ${summary.invalid}; schema roots ${summary.schemaRoots}`,
);
