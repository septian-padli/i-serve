import type { Asset } from '../../contracts/dto';
import type { learningAssets } from '../../infrastructure/database/schema';

export function toAssetDto(row: typeof learningAssets.$inferSelect): Asset {
  return {
    assetId: row.id,
    kind: row.kind as Asset['kind'],
    contentType: row.contentType,
    byteSize: row.byteSize !== null ? String(row.byteSize) : null,
    sha256: row.sha256,
    state: row.state as Asset['state'],
    reviewedAt: row.reviewedAt ? row.reviewedAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}
