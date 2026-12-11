import type { Material, RichTextNode } from '../../contracts/dto';
import {
  and,
  eq,
  inArray,
  type DatabaseClient,
} from '../../infrastructure/database/client';
import {
  learningAssetLinks,
  learningAssets,
} from '../../infrastructure/database/schema';
import type { DomainFailure } from './http';

type DbExecutor = Pick<DatabaseClient['db'], 'select' | 'insert' | 'delete'>;

/** Extracts deduplicated UUIDv7 assetIds referenced by rich-text image nodes. */
export function extractReferencedAssetIds(
  material: Material | null | undefined,
): string[] {
  if (!material) return [];
  const ids = new Set<string>();

  const walk = (node: RichTextNode) => {
    if (node.attrs?.assetId) {
      ids.add(node.attrs.assetId);
    }
    if (node.content) {
      for (const child of node.content) {
        walk(child);
      }
    }
  };

  for (const node of material.content) {
    walk(node);
  }
  return [...ids];
}

/**
 * Validates that every referenced `assetId` exists and is not failed/deleting,
 * then synchronizes `app.learning_asset_links` for an unsealed draft version.
 */
export async function syncDraftAssetLinks(
  tx: DbExecutor,
  owner:
    | { kind: 'unit'; versionId: string }
    | { kind: 'scenario'; versionId: string },
  material: Material | null,
): Promise<{ ok: true } | { ok: false; failure: DomainFailure }> {
  const assetIds = extractReferencedAssetIds(material);

  if (assetIds.length > 0) {
    const foundAssets = await tx
      .select({
        id: learningAssets.id,
        state: learningAssets.state,
      })
      .from(learningAssets)
      .where(inArray(learningAssets.id, assetIds));

    const byId = new Map(foundAssets.map((row) => [row.id, row.state]));
    for (const assetId of assetIds) {
      const state = byId.get(assetId);
      if (!state) {
        return {
          ok: false,
          failure: {
            status: 422,
            code: 'VALIDATION_FAILED',
            detail: `Referenced asset ${assetId} does not exist`,
            issues: [
              {
                path: 'materials',
                code: 'invalid_asset_reference',
                message: `Asset ${assetId} does not exist`,
              },
            ],
          },
        };
      }
      if (state === 'failed' || state === 'deleting') {
        return {
          ok: false,
          failure: {
            status: 422,
            code: 'VALIDATION_FAILED',
            detail: `Referenced asset ${assetId} is in ${state} state`,
            issues: [
              {
                path: 'materials',
                code: 'invalid_asset_state',
                message: `Asset ${assetId} cannot be referenced in state ${state}`,
              },
            ],
          },
        };
      }
    }
  }

  if (owner.kind === 'unit') {
    await tx
      .delete(learningAssetLinks)
      .where(eq(learningAssetLinks.unitVersionId, owner.versionId));
  } else {
    await tx
      .delete(learningAssetLinks)
      .where(eq(learningAssetLinks.scenarioVersionId, owner.versionId));
  }

  if (assetIds.length > 0) {
    await tx.insert(learningAssetLinks).values(
      assetIds.map((assetId) => ({
        id: Bun.randomUUIDv7(),
        assetId,
        unitVersionId: owner.kind === 'unit' ? owner.versionId : null,
        scenarioVersionId: owner.kind === 'scenario' ? owner.versionId : null,
      })),
    );
  }

  return { ok: true };
}

/** Copies existing `learning_asset_links` when auto-forking a sealed version into a new draft. */
export async function copyAssetLinksForFork(
  tx: DbExecutor,
  owner:
    | { kind: 'unit'; fromVersionId: string; toVersionId: string }
    | { kind: 'scenario'; fromVersionId: string; toVersionId: string },
): Promise<void> {
  const existing = await tx
    .select({ assetId: learningAssetLinks.assetId })
    .from(learningAssetLinks)
    .where(
      owner.kind === 'unit'
        ? eq(learningAssetLinks.unitVersionId, owner.fromVersionId)
        : eq(learningAssetLinks.scenarioVersionId, owner.fromVersionId),
    );

  if (existing.length === 0) return;

  await tx.insert(learningAssetLinks).values(
    existing.map((row) => ({
      id: Bun.randomUUIDv7(),
      assetId: row.assetId,
      unitVersionId: owner.kind === 'unit' ? owner.toVersionId : null,
      scenarioVersionId: owner.kind === 'scenario' ? owner.toVersionId : null,
    })),
  );
}

export async function findUnreadyLinkedAssetIds(
  tx: Pick<DatabaseClient['db'], 'select'>,
  owner:
    | { kind: 'unit'; versionId: string }
    | { kind: 'scenario'; versionId: string },
): Promise<string[]> {
  const rows = await tx
    .select({
      assetId: learningAssets.id,
      state: learningAssets.state,
    })
    .from(learningAssetLinks)
    .innerJoin(
      learningAssets,
      and(eq(learningAssets.id, learningAssetLinks.assetId)),
    )
    .where(
      owner.kind === 'unit'
        ? eq(learningAssetLinks.unitVersionId, owner.versionId)
        : eq(learningAssetLinks.scenarioVersionId, owner.versionId),
    );

  return rows.filter((row) => row.state !== 'ready').map((row) => row.assetId);
}
