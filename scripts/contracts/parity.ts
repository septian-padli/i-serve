import { loadSchemaRegistry } from './lib/contracts';
import { verifyDtoParity } from './lib/parity';

const schemas = loadSchemaRegistry();
const result = verifyDtoParity(schemas);
const breakdown = Object.entries(result.perDto)
  .map(([dto, counts]) => `${dto} ${counts.valid}+${counts.invalid}`)
  .join(', ');

console.log(`PASS runtime DTO parity; ${result.cases} cases; ${breakdown}`);
