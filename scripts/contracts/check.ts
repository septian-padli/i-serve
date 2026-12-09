import assert from 'node:assert/strict';
import { dirname, resolve } from 'node:path';
import {
  API_SPEC_FILE,
  BUNDLE_FILE,
  REALTIME_FILE,
  TRACEABILITY_FILE,
  asArray,
  asObject,
  asString,
  buildBundle,
  isObject,
  listCanonicalSchemaFiles,
  listPathFiles,
  pointer,
  readYaml,
  walk,
  type JsonObject,
} from './lib/contracts';
import {
  createReferenceValidator,
  loadFixtures,
  verifyFixtures,
} from './lib/validation';

interface Operation {
  method: string;
  path: string;
  operation: JsonObject;
}

const METHODS = ['get', 'post', 'put', 'patch', 'delete'];

const { bundle, schemas } = await buildBundle();

// Canonical registry integrity.
assert.equal(schemas.size, 138, 'canonical schema count changed');
const registryFiles = [...schemas.values()]
  .map((entry) => entry.relativePath)
  .sort();
assert.deepEqual(
  registryFiles,
  listCanonicalSchemaFiles(),
  'registry does not match schema files',
);
for (const entry of schemas.values()) {
  assert.equal(
    entry.schema.$id,
    entry.id,
    `${entry.relativePath} $id mismatch`,
  );
  for (const node of walk(entry.schema)) {
    const reference = node.$ref;
    if (reference === undefined) continue;
    if (typeof reference !== 'string') {
      throw new Error(`${entry.id} has a non-string $ref`);
    }
    assert.ok(
      schemas.has(reference),
      `${entry.id} references unregistered schema ${reference}`,
    );
  }
}

// Committed bundle must be semantically equal to a fresh build.
const committed = await readYaml(BUNDLE_FILE);
assert.ok(isObject(committed), 'generated bundle is not a mapping');
assert.ok(
  Bun.deepEquals(committed, bundle, true),
  'generated bundle drift; run `bun scripts/contracts/bundle.ts --write` or `python verification/validate_contracts.py --write-bundle`',
);

// Every referenced path file path is present in the root document, and vice versa.
const root = asObject(await readYaml(API_SPEC_FILE), 'api-spec.yaml');
const rootPathKeys = Object.keys(asObject(root.paths, 'api-spec.yaml.paths'));
const filePathKeys: string[] = [];
for (const file of listPathFiles()) {
  const document = asObject(await readYaml(file), file);
  filePathKeys.push(...Object.keys(asObject(document.paths, `${file}.paths`)));
}
assert.deepEqual(
  [...filePathKeys].sort(),
  [...rootPathKeys].sort(),
  'path files and root paths differ',
);

// All bundle references resolve internally.
let referenceCount = 0;
for (const node of walk(bundle)) {
  const reference = node.$ref;
  if (reference === undefined) continue;
  if (typeof reference !== 'string') {
    throw new Error('bundle contains a non-string $ref');
  }
  assert.ok(
    reference.startsWith('#/'),
    `non-local bundle reference ${reference}`,
  );
  pointer(bundle, reference.slice(1));
  referenceCount += 1;
}

// Structural operation checks, mirroring verification/validate_contracts.py.
const paths = asObject(bundle.paths, 'bundle.paths');
const normalizedPaths = new Set<string>();
const operations = new Map<string, Operation>();
const requirements = new Set<string>();
const gates = new Set<string>();
const tables = new Set<string>();

for (const [path, rawItem] of Object.entries(paths)) {
  const normalized = path.replace(/\{[^}]+\}/g, '{}');
  assert.ok(
    !normalizedPaths.has(normalized),
    `duplicate normalized path ${normalized}`,
  );
  normalizedPaths.add(normalized);

  const methods = asObject(rawItem, `path ${path}`);
  for (const [method, rawOperation] of Object.entries(methods)) {
    assert.ok(
      METHODS.includes(method),
      `${path} uses unsupported method ${method}`,
    );
    const operation = asObject(rawOperation, `${method} ${path}`);
    const operationId = asString(
      operation.operationId,
      `${method} ${path}.operationId`,
    );
    assert.ok(
      !operations.has(operationId),
      `duplicate operationId ${operationId}`,
    );
    operations.set(operationId, { method, path, operation });

    const parameters = asArray(
      operation.parameters ?? [],
      `${operationId}.parameters`,
    ).map((parameter) => asObject(parameter, `${operationId}.parameters`));
    const pairs = parameters.map(
      (parameter) =>
        `${asString(parameter.in, `${operationId}.parameter.in`)}:${asString(parameter.name, `${operationId}.parameter.name`)}`,
    );
    assert.equal(
      pairs.length,
      new Set(pairs).size,
      `${operationId} has duplicate parameters`,
    );

    const placeholders = new Set(
      [...path.matchAll(/\{([^}]+)\}/g)].map((match) => match[1]),
    );
    const pathParameters = parameters.filter(
      (parameter) => parameter.in === 'path',
    );
    assert.deepEqual(
      new Set(
        pathParameters.map((parameter) =>
          asString(parameter.name, `${operationId}.name`),
        ),
      ),
      placeholders,
      `${operationId} path parameters do not match placeholders`,
    );
    assert.ok(
      pathParameters.every((parameter) => parameter.required === true),
      `${operationId} path parameters must be required`,
    );

    const security = asArray(operation.security, `${operationId}.security`);
    assert.equal(
      security.length === 0,
      operation['x-access'] === 'public',
      `${operationId} security and x-access disagree`,
    );

    const responses = asObject(operation.responses, `${operationId}.responses`);
    const successCodes = Object.keys(responses).filter((code) =>
      code.startsWith('2'),
    );
    assert.equal(
      successCodes.length,
      1,
      `${operationId} must declare one success response`,
    );
    for (const [code, rawResponse] of Object.entries(responses)) {
      const response = asObject(
        rawResponse,
        `${operationId}.responses.${code}`,
      );
      if (code.startsWith('4') || code.startsWith('5')) {
        assert.equal(
          response.$ref,
          '#/components/responses/Problem',
          `${operationId} ${code} ref`,
        );
      }
      if (code === '204')
        assert.ok(!('content' in response), `${operationId} 204 has content`);
    }

    if (operation['x-concurrency'] === 'if-match') {
      assert.ok(
        pairs.includes('header:If-Match'),
        `${operationId} lacks If-Match`,
      );
      assert.ok(
        '412' in responses && '428' in responses,
        `${operationId} lacks 412/428`,
      );
    }
    if (operation['x-idempotency'] === 'required') {
      assert.ok(
        pairs.includes('header:Idempotency-Key'),
        `${operationId} lacks Idempotency-Key`,
      );
    }

    for (const item of asArray(
      operation['x-requirements'],
      `${operationId}.x-requirements`,
    )) {
      requirements.add(asString(item, `${operationId}.x-requirements item`));
    }
    for (const item of asArray(
      operation['x-open-dependencies'],
      `${operationId}.x-open-dependencies`,
    )) {
      gates.add(asString(item, `${operationId}.x-open-dependencies item`));
    }
    for (const item of asArray(
      operation['x-database-tables'],
      `${operationId}.x-database-tables`,
    )) {
      tables.add(asString(item, `${operationId}.x-database-tables item`));
    }
  }
}

assert.equal(normalizedPaths.size, 79, 'HTTP path count changed');
assert.equal(operations.size, 95, 'operation count changed');
for (const gate of gates) {
  assert.match(
    gate,
    /^O-(0[1-9]|1[0-3])$/,
    `invalid open-dependency gate ${gate}`,
  );
}

// Realtime event types must resolve to their canonical schemas.
const realtime = asObject(
  await readYaml(REALTIME_FILE),
  'realtime/conversation.yaml',
);
const controls = asObject(
  asObject(realtime.transport, 'realtime.transport').controls,
  'controls',
);
for (const side of ['client', 'server'] as const) {
  const schemaFile = resolve(
    dirname(REALTIME_FILE),
    asString(controls[`${side}_schema`], `${side}_schema`),
  );
  const wrapper = asObject(await readYaml(schemaFile), schemaFile);
  const eventTypes = asArray(wrapper.oneOf, `${schemaFile}.oneOf`).map(
    (variant) => {
      const reference = asString(
        asObject(variant, `${schemaFile}.oneOf item`).$ref,
        '$ref',
      );
      const schema = schemas.get(reference);
      assert.ok(
        schema !== undefined,
        `realtime event references unknown schema ${reference}`,
      );
      const properties = asObject(
        schema.schema.properties,
        `${reference}.properties`,
      );
      return asString(
        asObject(properties.type, `${reference}.type`).const,
        `${reference}.type.const`,
      );
    },
  );
  const declared = Object.keys(
    asObject(controls[`${side}_messages`], `${side}_messages`),
  );
  assert.deepEqual(
    new Set(eventTypes),
    new Set(declared),
    `${side} realtime event mismatch`,
  );
}

// Canonical fixtures must all validate against their reference schema.
const validator = createReferenceValidator(schemas);
const fixtures = loadFixtures();
const fixtureSummary = verifyFixtures(fixtures, validator);
assert.equal(fixtureSummary.total, 62, 'fixture count changed');
assert.equal(fixtureSummary.valid, 31, 'valid fixture count changed');
assert.equal(fixtureSummary.invalid, 31, 'invalid fixture count changed');

// Requirement traceability must be complete and bidirectional.
const trace = asObject(await readYaml(TRACEABILITY_FILE), 'traceability.yaml');
const expectedRequirements = new Set<string>();
for (const [module, count] of [
  [1, 7],
  [2, 9],
  [3, 7],
  [4, 5],
  [5, 6],
  [6, 9],
] as const) {
  for (let index = 1; index <= count; index += 1) {
    expectedRequirements.add(`FR-${module}${String(index).padStart(2, '0')}`);
  }
}
for (let index = 1; index <= 6; index += 1) {
  expectedRequirements.add(`BR-${String(index).padStart(3, '0')}`);
}
for (let index = 1; index <= 7; index += 1) {
  expectedRequirements.add(`NFR-${String(index).padStart(3, '0')}`);
}
assert.deepEqual(
  new Set(Object.keys(trace)),
  expectedRequirements,
  'requirement IDs changed',
);
for (const [requirement, rawRow] of Object.entries(trace)) {
  const row = asObject(rawRow, `traceability.${requirement}`);
  const declared = asArray(row.operations, `${requirement}.operations`).map(
    (operation) => asString(operation, `${requirement}.operations item`),
  );
  assert.ok(
    declared.every((operation) => operations.has(operation)),
    `${requirement} unknown op`,
  );
  const derived = [...operations.entries()]
    .filter(([, entry]) =>
      asArray(
        entry.operation['x-requirements'],
        `${entry.method} ${entry.path}`,
      ).includes(requirement),
    )
    .map(([operationId]) => operationId)
    .sort();
  assert.deepEqual(
    [...declared].sort(),
    derived,
    `${requirement} traceability is not bidirectional`,
  );
  const other = row.other_contracts;
  assert.ok(
    declared.length > 0 || (Array.isArray(other) && other.length > 0),
    requirement,
  );
}

console.log(
  [
    'PASS contracts',
    `schemas ${schemas.size}`,
    `refs ${referenceCount}`,
    `paths ${normalizedPaths.size}`,
    `operations ${operations.size}`,
    `fixtures ${fixtureSummary.valid}+${fixtureSummary.invalid}`,
    `fixture roots ${fixtureSummary.schemaRoots}`,
    `requirements ${expectedRequirements.size}`,
    `tables ${tables.size}`,
  ].join('; '),
);
