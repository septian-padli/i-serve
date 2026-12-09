import assert from 'node:assert/strict';
import {
  createReferenceValidator,
  type ReferenceValidator,
} from './validation';
import {
  dtoValidators,
  loadDtoParityCases,
  type DtoParityCase,
} from './parity-cases';
import type { SchemaEntry } from './contracts';
import type { DtoName } from '../../../src/contracts/dto';

export interface DtoParityResult {
  cases: number;
  perDto: Record<DtoName, { valid: number; invalid: number }>;
}

export function verifyDtoParity(
  schemas: Map<string, SchemaEntry>,
  cases: DtoParityCase[] = loadDtoParityCases(),
  validator: ReferenceValidator = createReferenceValidator(schemas),
): DtoParityResult {
  const perDto: Record<DtoName, { valid: number; invalid: number }> = {
    currentUser: { valid: 0, invalid: 0 },
    health: { valid: 0, invalid: 0 },
    problem: { valid: 0, invalid: 0 },
  };

  for (const testCase of cases) {
    const referenceValid = validator.validate(testCase.schemaId, testCase.data);
    const zodResult = dtoValidators[testCase.dto].safeParse(testCase.data);

    assert.equal(
      referenceValid,
      testCase.expectedValid,
      `${testCase.origin}: reference validator disagrees with expected validity (${testCase.note})`,
    );
    assert.equal(
      zodResult.success,
      testCase.expectedValid,
      `${testCase.origin}: Zod disagrees with expected validity (${testCase.note})`,
    );
    assert.equal(
      zodResult.success,
      referenceValid,
      `${testCase.origin}: Zod and reference validator disagree (${testCase.note})`,
    );

    if (zodResult.success) {
      assert.ok(
        Bun.deepEquals(zodResult.data, testCase.data, true),
        `${testCase.origin}: Zod transformed a valid payload (${testCase.note})`,
      );
      perDto[testCase.dto].valid += 1;
    } else {
      perDto[testCase.dto].invalid += 1;
    }
  }

  for (const [dto, counts] of Object.entries(perDto)) {
    assert.ok(counts.valid > 0, `${dto} lacks a positive parity case`);
    assert.ok(counts.invalid > 0, `${dto} lacks a negative parity case`);
  }

  return { cases: cases.length, perDto };
}
