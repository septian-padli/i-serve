import { main } from './scheduler/cli';

if (import.meta.main) {
  process.exit(await main());
}
