import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

export const REPO_ROOT = resolve(import.meta.dir, '../../..');
export const DOCS_DIR = join(REPO_ROOT, 'docs');
export const CONTRACTS_DIR = join(DOCS_DIR, 'contracts');
export const API_SPEC_FILE = join(DOCS_DIR, 'api-spec.yaml');
export const BUNDLE_FILE = join(CONTRACTS_DIR, 'generated/openapi.bundle.yaml');
export const PROBLEM_RESPONSE_FILE = join(
  CONTRACTS_DIR,
  'responses/problem.yaml',
);
export const REGISTRY_FILE = join(CONTRACTS_DIR, 'schema-registry.json');
export const FIXTURES_DIR = join(CONTRACTS_DIR, 'fixtures');
export const REALTIME_FILE = join(CONTRACTS_DIR, 'realtime/conversation.yaml');
export const TRACEABILITY_FILE = join(
  REPO_ROOT,
  'verification/traceability.yaml',
);

export type JsonObject = Record<string, unknown>;

export function isObject(value: unknown): value is JsonObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function asObject(value: unknown, context: string): JsonObject {
  if (!isObject(value)) throw new Error(`${context} must be a mapping`);
  return value;
}

export function asArray(value: unknown, context: string): unknown[] {
  if (!Array.isArray(value)) throw new Error(`${context} must be an array`);
  return value;
}

export function asString(value: unknown, context: string): string {
  if (typeof value !== 'string') throw new Error(`${context} must be a string`);
  return value;
}

/** Depth-first traversal of every mapping node, mirroring the reference helper. */
export function* walk(value: unknown): Generator<JsonObject> {
  if (Array.isArray(value)) {
    for (const item of value) yield* walk(item);
    return;
  }
  if (isObject(value)) {
    yield value;
    for (const item of Object.values(value)) yield* walk(item);
  }
}

export async function readYaml(file: string): Promise<unknown> {
  const text = await Bun.file(file).text();
  return Bun.YAML.parse(text);
}

export function readYamlSync(file: string): unknown {
  return Bun.YAML.parse(readFileSync(file, 'utf8'));
}

export function readJsonSync(file: string): unknown {
  return JSON.parse(readFileSync(file, 'utf8'));
}

export function pointer(root: unknown, reference: string): unknown {
  if (reference === '') return root;
  let current: unknown = root;
  for (const encoded of reference.replace(/^\//, '').split('/')) {
    const key = encoded.replace(/~1/g, '/').replace(/~0/g, '~');
    if (!isObject(current) && !Array.isArray(current)) {
      throw new Error(
        `Cannot dereference ${reference}: ${key} is not addressable`,
      );
    }
    if (Array.isArray(current)) {
      current = current[Number(key)];
    } else {
      current = current[key];
    }
    if (current === undefined)
      throw new Error(`Cannot dereference ${reference}: missing ${key}`);
  }
  return current;
}

export function urnName(urn: string): string {
  const name = urn.split(':').pop();
  if (name === undefined || name === '')
    throw new Error(`Malformed URN: ${urn}`);
  return name;
}

export interface SchemaEntry {
  id: string;
  /** Path relative to docs/contracts, as stored in the registry. */
  relativePath: string;
  /** Absolute path. */
  file: string;
  schema: JsonObject;
}

export interface BundleResult {
  bundle: JsonObject;
  schemas: Map<string, SchemaEntry>;
}

export function loadSchemaRegistry(): Map<string, SchemaEntry> {
  const registry = asObject(
    readJsonSync(REGISTRY_FILE),
    'schema-registry.json',
  );
  const entries = asObject(registry.schemas, 'schema-registry.json.schemas');
  const schemas = new Map<string, SchemaEntry>();
  for (const [id, relative] of Object.entries(entries)) {
    const relativePath = asString(relative, `registry entry ${id}`);
    const file = resolve(CONTRACTS_DIR, relativePath);
    const schema = asObject(readYamlSync(file), relativePath);
    schemas.set(id, { id, relativePath, file, schema });
  }
  return schemas;
}

export function listCanonicalSchemaFiles(): string[] {
  const common = Array.from(
    new Bun.Glob('common/*.schema.json').scanSync({
      cwd: CONTRACTS_DIR,
      onlyFiles: true,
    }),
  );
  const nested = Array.from(
    new Bun.Glob('schemas/**/*.schema.json').scanSync({
      cwd: CONTRACTS_DIR,
      onlyFiles: true,
    }),
  );
  return [...common, ...nested]
    .map((relative) => relative.split('\\').join('/'))
    .sort();
}

function rewriteReferences(
  value: unknown,
  currentFile: string,
  schemas: Map<string, SchemaEntry>,
): unknown {
  if (Array.isArray(value)) {
    return value.map((item) => rewriteReferences(item, currentFile, schemas));
  }
  if (!isObject(value)) return value;

  const rewritten: JsonObject = {};
  for (const [key, child] of Object.entries(value)) {
    rewritten[key] = rewriteReferences(child, currentFile, schemas);
  }

  const reference = rewritten.$ref;
  if (typeof reference === 'string') {
    if (schemas.has(reference)) {
      rewritten.$ref = `#/components/schemas/${urnName(reference)}`;
    } else if (!reference.startsWith('#')) {
      const [filePart, fragment = ''] = reference.split('#');
      const target = resolve(dirname(currentFile), filePart);
      const schemaId = [...schemas.values()].find(
        (entry) => entry.file === target,
      )?.id;
      if (schemaId !== undefined) {
        if (fragment !== '')
          throw new Error(`Unexpected fragment ${fragment} in ${reference}`);
        rewritten.$ref = `#/components/schemas/${urnName(schemaId)}`;
      } else if (target === PROBLEM_RESPONSE_FILE) {
        if (fragment !== '')
          throw new Error(`Unexpected fragment ${fragment} in ${reference}`);
        rewritten.$ref = '#/components/responses/Problem';
      } else {
        throw new Error(
          `Unknown external reference ${reference} from ${currentFile}`,
        );
      }
    }
  }
  return rewritten;
}

/**
 * Build the standalone bundle from the authoritative modular sources. The
 * algorithm mirrors verification/validate_contracts.py; semantic equality is
 * the drift gate, not YAML formatting.
 */
export async function buildBundle(): Promise<BundleResult> {
  const schemas = loadSchemaRegistry();
  const root = asObject(await readYaml(API_SPEC_FILE), 'api-spec.yaml');
  const bundle: JsonObject = structuredClone(root);
  const rootPaths = asObject(root.paths, 'api-spec.yaml.paths');

  const bundledPaths: JsonObject = {};
  for (const [path, item] of Object.entries(rootPaths)) {
    const reference = asString(
      asObject(item, `path ${path}`).$ref,
      `path ${path}.$ref`,
    );
    const [filePart, fragment = ''] = reference.split('#');
    const file = resolve(DOCS_DIR, filePart);
    const pathItem = pointer(await readYaml(file), fragment);
    bundledPaths[path] = rewriteReferences(pathItem, file, schemas);
  }
  bundle.paths = bundledPaths;

  const schemaComponents: JsonObject = {};
  for (const [id, entry] of schemas) {
    const component: JsonObject = {};
    for (const [key, value] of Object.entries(entry.schema)) {
      if (key !== '$schema' && key !== '$id') component[key] = value;
    }
    schemaComponents[urnName(id)] = rewriteReferences(
      component,
      entry.file,
      schemas,
    );
  }

  const problemResponse = rewriteReferences(
    await readYaml(PROBLEM_RESPONSE_FILE),
    PROBLEM_RESPONSE_FILE,
    schemas,
  );
  const components = asObject(bundle.components, 'api-spec.yaml.components');
  components.schemas = schemaComponents;
  components.responses = { Problem: problemResponse };
  bundle.components = components;

  return { bundle, schemas };
}

export function listPathFiles(): string[] {
  return readdirSync(join(CONTRACTS_DIR, 'paths'))
    .filter((name) => name.endsWith('.yaml'))
    .sort()
    .map((name) => join(CONTRACTS_DIR, 'paths', name));
}
