import { describe, expect, test } from 'bun:test';
import {
  asArray,
  asObject,
  asString,
  loadSchemaRegistry,
  type SchemaEntry,
} from '../../scripts/contracts/lib/contracts';
import {
  HEALTH_SOURCE_ID,
  PROBLEM_SOURCE_ID,
  PROFILE_SOURCE_ID,
  dtoSourceIds,
  healthSchema,
  problemCodeSchema,
  problemIssueSchema,
  problemSchema,
  profileSchema,
} from '../../src/contracts/dto';

const schemas = loadSchemaRegistry();

function schemaEntry(id: string): SchemaEntry {
  const entry = schemas.get(id);
  if (entry === undefined) throw new Error(`Missing canonical schema ${id}`);
  return entry;
}

function propertyNames(entry: SchemaEntry): string[] {
  return Object.keys(
    asObject(entry.schema.properties, `${entry.id}.properties`),
  ).sort();
}

function requiredNames(entry: SchemaEntry): string[] {
  return asArray(entry.schema.required, `${entry.id}.required`)
    .map((value) => asString(value, `${entry.id}.required item`))
    .sort();
}

function shapeKeys(shape: Record<string, unknown>): string[] {
  return Object.keys(shape).sort();
}

describe('runtime DTO source alignment', () => {
  test('every runtime DTO cites a registered canonical schema', () => {
    for (const [dto, id] of Object.entries(dtoSourceIds)) {
      expect(schemas.has(id), `${dto} -> ${id}`).toBe(true);
    }
  });

  test('CurrentUser aliases the canonical Profile shape', () => {
    expect(PROFILE_SOURCE_ID).toBe(dtoSourceIds.currentUser);
    const entry = schemaEntry(PROFILE_SOURCE_ID);
    expect(shapeKeys(profileSchema.shape)).toEqual(propertyNames(entry));
    expect(shapeKeys(profileSchema.shape)).toEqual(requiredNames(entry));
  });

  test('Health mirrors canonical keys and status enum', () => {
    const entry = schemaEntry(HEALTH_SOURCE_ID);
    expect(shapeKeys(healthSchema.shape)).toEqual(propertyNames(entry));
    expect(shapeKeys(healthSchema.shape)).toEqual(requiredNames(entry));
    const canonicalStatus = asObject(
      asObject(entry.schema.properties, 'Health.properties').status,
      'Health.status',
    );
    const runtimeStatus: string[] = [...healthSchema.shape.status.options]
      .map(String)
      .sort();
    const canonicalStatuses: string[] = asArray(
      canonicalStatus.enum,
      'Health.status.enum',
    )
      .map((value) => asString(value, 'Health.status enum item'))
      .sort();
    expect(runtimeStatus).toEqual(canonicalStatuses);
  });

  test('Problem mirrors canonical keys, required fields and error codes', () => {
    const entry = schemaEntry(PROBLEM_SOURCE_ID);
    expect(shapeKeys(problemSchema.shape)).toEqual(propertyNames(entry));
    for (const required of requiredNames(entry)) {
      expect(Object.hasOwn(problemSchema.shape, required), required).toBe(true);
    }
    const properties = asObject(entry.schema.properties, 'Problem.properties');
    const canonicalCodes = asArray(
      asObject(properties.code, 'Problem.code').enum,
      'Problem.code.enum',
    ).map((value) => asString(value, 'Problem.code enum item'));
    const runtimeCodes: string[] = [...problemCodeSchema.options]
      .map(String)
      .sort();
    expect(runtimeCodes).toEqual([...canonicalCodes].sort());

    const issueProperties = asObject(
      asObject(properties.issues, 'Problem.issues').items,
      'Problem.issues.items',
    );
    expect(shapeKeys(problemIssueSchema.shape)).toEqual(
      Object.keys(
        asObject(issueProperties.properties, 'Problem.issues.properties'),
      ).sort(),
    );
    expect(shapeKeys(problemIssueSchema.shape)).toEqual(
      asArray(issueProperties.required, 'Problem.issues.required')
        .map((value) => asString(value, 'Problem.issues.required item'))
        .sort(),
    );
  });
});
