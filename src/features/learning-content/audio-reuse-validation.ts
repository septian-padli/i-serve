import { metadataMatchesTtsReuse } from '../../infrastructure/ai/tts/reuse';

/**
 * Cross-item reuse is valid only for teaching-reference audio synthesized in
 * the same Unit with a complete, matching synthesis identity and source text.
 * Legacy per-item assets (no reuse metadata) never match here.
 */
export function isReusableAudioForItem(input: {
  metadata: unknown;
  unitSlug: string;
  text: string;
}): boolean {
  return metadataMatchesTtsReuse({
    metadata: input.metadata,
    text: input.text,
    scopeUnitSlug: input.unitSlug,
  });
}
