import { createHash } from 'node:crypto';
import type { UnitCard } from '@/contracts/dto';
import {
  normalizeStudentCatalogQuery,
  type StudentCatalogQuery,
} from './catalog-query';

/**
 * Deterministic page-scoped collection revision. It binds the exact page
 * context (page/pageSize/sort/direction/normalized search), total count and
 * every card metadata field shown by the catalog. Any membership, title,
 * summary, objective, activity, scenario-count, version or ordering change
 * that affects this page changes the token; unrelated catalog pages do not.
 */
export function computeCatalogCollectionRevision(
  query: StudentCatalogQuery,
  items: readonly UnitCard[],
  total: number,
): string {
  const context = normalizeStudentCatalogQuery(query);
  const payload = {
    context,
    total,
    items: items.map((card) => ({
      slug: card.slug,
      title: card.title,
      summary: card.summary,
      objectives: card.objectives.map((objective) => [
        objective.key,
        objective.text,
      ]),
      objectiveCount: card.objectiveCount,
      scenarioCount: card.scenarioCount,
      availableActivities: card.availableActivities,
      version: card.version,
    })),
  };
  return createHash('sha256')
    .update(JSON.stringify(payload))
    .digest('base64url')
    .slice(0, 32);
}
