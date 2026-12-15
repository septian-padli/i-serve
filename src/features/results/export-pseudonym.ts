import { createHmac, randomBytes } from 'node:crypto';

const REFERENCE_PREFIX = 'prt_';
const REFERENCE_HEX_LENGTH = 24;

export interface ExportPseudonymizer {
  /**
   * Maps a subject identifier to an opaque reference scoped to one export.
   * The reference is pseudonymous, not anonymous, and is not stable across
   * exports because each export uses a fresh random key. No mapping is stored.
   */
  participantReference(subjectId: string): string;
}

export function createExportPseudonymizer(
  key: Uint8Array = randomBytes(32),
): ExportPseudonymizer {
  if (key.length < 16) {
    throw new Error('Export pseudonymization key must be at least 16 bytes');
  }
  const secret = Buffer.from(key);
  return {
    participantReference(subjectId: string): string {
      if (subjectId.trim().length === 0) {
        throw new Error('A non-empty subject identifier is required');
      }
      const digest = createHmac('sha256', secret)
        .update(subjectId, 'utf8')
        .digest('hex')
        .slice(0, REFERENCE_HEX_LENGTH);
      return `${REFERENCE_PREFIX}${digest}`;
    },
  };
}
