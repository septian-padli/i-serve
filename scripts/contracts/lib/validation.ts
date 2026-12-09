import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import Ajv2020 from 'ajv/dist/2020';
import addFormats from 'ajv-formats';
import {
  FIXTURES_DIR,
  asObject,
  asString,
  type SchemaEntry,
} from './contracts';

export interface FixtureCase {
  schemaId: string;
  expectedValid: boolean;
  data: unknown;
  file: string;
  kind: 'valid' | 'invalid';
}

export interface ReferenceValidator {
  validate(schemaId: string, data: unknown): boolean;
  errors(): string;
}

export function createReferenceValidator(
  schemas: Map<string, SchemaEntry>,
): ReferenceValidator {
  const ajv = new Ajv2020({
    strict: true,
    allErrors: true,
    validateFormats: true,
    allowUnionTypes: true,
  });
  addFormats(ajv);
  for (const schema of schemas.values()) {
    if (ajv.getSchema(schema.id) === undefined)
      ajv.addSchema(schema.schema, schema.id);
  }

  return {
    validate(schemaId, data) {
      const validator = ajv.getSchema(schemaId);
      if (validator === undefined)
        throw new Error(`No canonical schema registered: ${schemaId}`);
      return validator(data) === true;
    },
    errors() {
      return ajv.errorsText();
    },
  };
}

function loadFixtureFile(file: string, kind: 'valid' | 'invalid'): FixtureCase {
  const parsed = JSON.parse(readFileSync(file, 'utf8')) as unknown;
  const record = asObject(parsed, file);
  const schemaId = asString(record.schemaId, `${file}.schemaId`);
  const expectedValid = record.expectedValid;
  if (typeof expectedValid !== 'boolean') {
    throw new Error(`${file}.expectedValid must be a boolean`);
  }
  if (!('data' in record)) throw new Error(`${file}.data is required`);
  return { schemaId, expectedValid, data: record.data, file, kind };
}

export function loadFixtures(
  kinds: Array<'valid' | 'invalid'> = ['valid', 'invalid'],
): FixtureCase[] {
  const fixtures: FixtureCase[] = [];
  for (const kind of kinds) {
    const directory = join(FIXTURES_DIR, kind);
    for (const name of readdirSync(directory).sort()) {
      if (!name.endsWith('.json')) continue;
      fixtures.push(loadFixtureFile(join(directory, name), kind));
    }
  }
  return fixtures;
}

export interface FixtureSummary {
  total: number;
  valid: number;
  invalid: number;
  schemaRoots: number;
}

export function verifyFixtures(
  fixtures: FixtureCase[],
  validator: ReferenceValidator,
): FixtureSummary {
  const roots = new Set<string>();
  let valid = 0;
  let invalid = 0;
  for (const fixture of fixtures) {
    const actual = validator.validate(fixture.schemaId, fixture.data);
    if (actual !== fixture.expectedValid) {
      throw new Error(
        `${fixture.file}: expected ${String(fixture.expectedValid)} but schema ${fixture.schemaId} returned ${String(actual)}`,
      );
    }
    const expectedByDirectory = fixture.kind === 'valid';
    if (actual !== expectedByDirectory) {
      throw new Error(
        `${fixture.file}: fixture directory disagrees with expected validity`,
      );
    }
    roots.add(fixture.schemaId);
    if (actual) valid += 1;
    else invalid += 1;
  }
  return { total: fixtures.length, valid, invalid, schemaRoots: roots.size };
}
