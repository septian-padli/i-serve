import type { Asset } from '@/contracts/dto';
import { m02Client } from '@/features/learning-content/api-client';

/** Load the assets behind bank rows, with a playback URL for each ready one. */
export async function loadAudioAssets(
  items: ReadonlyArray<{ audioAssetId?: string | null }>,
): Promise<{
  assets: Record<string, Asset>;
  urls: Record<string, string>;
}> {
  const assetIds = [
    ...new Set(
      items
        .map((item) => item.audioAssetId)
        .filter((id): id is string => Boolean(id)),
    ),
  ];
  const entries = await Promise.all(
    assetIds.map(async (id) => {
      try {
        const res = await m02Client.getAsset(id);
        let url: string | null = null;
        if (res.data.state === 'ready') {
          try {
            url = (await m02Client.accessAsset(id)).url;
          } catch {
            url = null;
          }
        }
        return { id, asset: res.data, url };
      } catch {
        return null;
      }
    }),
  );
  const assets: Record<string, Asset> = {};
  const urls: Record<string, string> = {};
  for (const entry of entries) {
    if (!entry) continue;
    assets[entry.id] = entry.asset;
    if (entry.url) urls[entry.id] = entry.url;
  }
  return { assets, urls };
}
