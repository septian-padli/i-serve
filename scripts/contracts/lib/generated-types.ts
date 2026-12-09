import { join } from 'node:path';
import openapiTS, { COMMENT_HEADER, astToString } from 'openapi-typescript';
import { BUNDLE_FILE, REPO_ROOT } from './contracts';

export const TYPES_FILE = join(
  REPO_ROOT,
  'src/contracts/generated/api-types.ts',
);

export async function generateApiTypes(): Promise<string> {
  const ast = await openapiTS(new URL(`file://${BUNDLE_FILE}`));
  return `${COMMENT_HEADER}${astToString(ast)}`;
}
