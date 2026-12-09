import { describe, expect, test } from 'bun:test';
import { loadSchemaRegistry } from '../../scripts/contracts/lib/contracts';
import { createReferenceValidator } from '../../scripts/contracts/lib/validation';
import { loadDtoParityCases } from '../../scripts/contracts/lib/parity-cases';
import { dtoValidators } from '../../scripts/contracts/lib/parity-cases';

const schemas = loadSchemaRegistry();
const validator = createReferenceValidator(schemas);

describe('runtime DTO parity', () => {
  for (const testCase of loadDtoParityCases()) {
    test(`${testCase.dto}: ${testCase.note}`, () => {
      const referenceValid = validator.validate(
        testCase.schemaId,
        testCase.data,
      );
      const zodResult = dtoValidators[testCase.dto].safeParse(testCase.data);

      expect(referenceValid).toBe(testCase.expectedValid);
      expect(zodResult.success).toBe(testCase.expectedValid);
      expect(zodResult.success).toBe(referenceValid);
      if (zodResult.success) {
        expect(Bun.deepEquals(zodResult.data, testCase.data, true)).toBe(true);
      }
    });
  }
});
