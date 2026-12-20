import {
  and,
  eq,
  type DatabaseClient,
} from '../../infrastructure/database/client';
import {
  activityConfigurationVersions,
  activityConfigurations,
  learningAssets,
  learningUnits,
  scenarios,
  vocabReferences,
} from '../../infrastructure/database/schema';
import { computeTtsSourceDigest } from '../../infrastructure/ai/tts/mock-tts-generator';
import { isReusableAudioForItem } from './audio-reuse-validation';

type DbReader = Pick<DatabaseClient['db'], 'select'>;

export interface VocabPoolRow {
  id: string;
  referenceKey: string;
  referenceText: string;
  textKind: string;
  position: number;
  eligible: boolean;
  audioAssetId: string | null;
  assetKind: string | null;
  assetState: string | null;
  assetReviewedAt: Date | null;
  assetSourceDigest: string | null;
  assetMetadata: unknown;
  unitSlug: string;
}

export function expectedVocabAudioSourceDigest(referenceText: string): string {
  return computeTtsSourceDigest({
    text: referenceText,
    kind: 'vocab_example_audio',
  });
}

/** Ready, reviewed, source-matching reference audio for one reference row. */
export function hasReviewedVocabAudio(row: VocabPoolRow): boolean {
  const sharedOk = isReusableAudioForItem({
    metadata: row.assetMetadata,
    unitSlug: row.unitSlug,
    text: row.referenceText,
  });
  return (
    row.audioAssetId !== null &&
    row.assetState === 'ready' &&
    row.assetReviewedAt !== null &&
    ((row.assetKind === 'vocab_example_audio' &&
      row.assetSourceDigest ===
        expectedVocabAudioSourceDigest(row.referenceText)) ||
      sharedOk)
  );
}

/**
 * Loads the version-scoped reference pool with audio facts. Eligibility,
 * reviewed state and source association are derived once here so publication
 * readiness and runtime selection cannot drift apart.
 */
export async function loadVocabPool(
  db: DbReader,
  configurationVersionId: string,
): Promise<VocabPoolRow[]> {
  return db
    .select({
      id: vocabReferences.id,
      referenceKey: vocabReferences.referenceKey,
      referenceText: vocabReferences.referenceText,
      textKind: vocabReferences.textKind,
      position: vocabReferences.position,
      eligible: vocabReferences.eligible,
      audioAssetId: vocabReferences.audioAssetId,
      assetKind: learningAssets.kind,
      assetState: learningAssets.state,
      assetReviewedAt: learningAssets.reviewedAt,
      assetSourceDigest: learningAssets.sourceDigest,
      assetMetadata: learningAssets.generationMetadata,
      unitSlug: learningUnits.slug,
    })
    .from(vocabReferences)
    .innerJoin(
      activityConfigurationVersions,
      eq(
        activityConfigurationVersions.id,
        vocabReferences.configurationVersionId,
      ),
    )
    .innerJoin(
      activityConfigurations,
      eq(
        activityConfigurations.id,
        activityConfigurationVersions.configurationId,
      ),
    )
    .innerJoin(
      scenarios,
      eq(scenarios.id, activityConfigurations.scenarioId),
    )
    .innerJoin(learningUnits, eq(learningUnits.id, scenarios.unitId))
    .leftJoin(
      learningAssets,
      eq(learningAssets.id, vocabReferences.audioAssetId),
    )
    .where(eq(vocabReferences.configurationVersionId, configurationVersionId));
}

export function isSelectableVocabCandidate(row: VocabPoolRow): boolean {
  return row.eligible && hasReviewedVocabAudio(row);
}

export async function loadSelectableVocabPool(
  db: DbReader,
  configurationVersionId: string,
): Promise<VocabPoolRow[]> {
  const rows = await loadVocabPool(db, configurationVersionId);
  return rows.filter(isSelectableVocabCandidate);
}

export async function loadEligibleVocabReferenceForAudio(
  db: DbReader,
  configurationVersionId: string,
  referenceKey: string,
): Promise<VocabPoolRow | null> {
  const [row] = await db
    .select({
      id: vocabReferences.id,
      referenceKey: vocabReferences.referenceKey,
      referenceText: vocabReferences.referenceText,
      textKind: vocabReferences.textKind,
      position: vocabReferences.position,
      eligible: vocabReferences.eligible,
      audioAssetId: vocabReferences.audioAssetId,
      assetKind: learningAssets.kind,
      assetState: learningAssets.state,
      assetReviewedAt: learningAssets.reviewedAt,
      assetSourceDigest: learningAssets.sourceDigest,
      assetMetadata: learningAssets.generationMetadata,
      unitSlug: learningUnits.slug,
    })
    .from(vocabReferences)
    .innerJoin(
      activityConfigurationVersions,
      eq(
        activityConfigurationVersions.id,
        vocabReferences.configurationVersionId,
      ),
    )
    .innerJoin(
      activityConfigurations,
      eq(
        activityConfigurations.id,
        activityConfigurationVersions.configurationId,
      ),
    )
    .innerJoin(
      scenarios,
      eq(scenarios.id, activityConfigurations.scenarioId),
    )
    .innerJoin(learningUnits, eq(learningUnits.id, scenarios.unitId))
    .leftJoin(
      learningAssets,
      eq(learningAssets.id, vocabReferences.audioAssetId),
    )
    .where(
      and(
        eq(vocabReferences.configurationVersionId, configurationVersionId),
        eq(vocabReferences.referenceKey, referenceKey),
      ),
    )
    .limit(1);
  return row ?? null;
}
