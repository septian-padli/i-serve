import type { DatabaseClient } from '../../src/infrastructure/database/client';
import { seedDevelopmentContent, type SeedReport } from './seed';

export const STAGING_QA_UNIT_SLUGS = [
  'menu-talk-and-order-taking',
  'handling-complaint',
] as const;

/**
 * Shared internal-QA content initialization for staging.
 *
 * Reuses the authoritative Unit 2 / Unit 5 fixture path without generating
 * practice history, assessment history, analytics, or approved participant
 * records. Sealed conversation versions are published with server-owned
 * synthetic provenance by `seedDevelopmentContent`; Catch the Point and Vocab
 * Focus stay draft until their academic/audio prerequisites are approved.
 */
export async function seedStagingQaContent(
  db: DatabaseClient['db'],
  options: { createdAt?: Date } = {},
): Promise<SeedReport> {
  return seedDevelopmentContent(db, options);
}
