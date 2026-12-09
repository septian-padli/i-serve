import { describe, expect, test } from 'bun:test';
import {
  createReferenceValidator,
  loadFixtures,
} from '../../scripts/contracts/lib/validation';
import { loadSchemaRegistry } from '../../scripts/contracts/lib/contracts';

const schemas = loadSchemaRegistry();
const validator = createReferenceValidator(schemas);

describe('canonical fixtures', () => {
  for (const fixture of loadFixtures()) {
    const name = fixture.file.split('/fixtures/')[1];
    test(`${name} validates as ${String(fixture.expectedValid)}`, () => {
      expect(validator.validate(fixture.schemaId, fixture.data)).toBe(
        fixture.expectedValid,
      );
    });
  }
});
