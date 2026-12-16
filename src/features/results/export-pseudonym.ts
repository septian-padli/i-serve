import { createHmac, randomBytes } from 'node:crypto';
const PARTICIPANT_PREFIX = 'prt_';
const RECORD_PREFIX = 'rec_';
const REFERENCE_HEX_LENGTH = 24;
export interface ExportPseudonymizer {
  /**
   * Maps a subject identifier to an opaque reference scoped to one export.
   * The reference is pseudonymous, not anonymous, and is not stable across
   * exports because each export uses a fresh random key. No mapping is stored.
   */
  participantReference(subjectId: string): string;
  /**
   * Maps a record identifier to an opaque reference scoped to one export.
   * Domain-separated from participant references and not stable across
   * exports because each export uses a fresh random key.
   */
  recordReference(recordId: string): string;
}

function scopedReference(
  secret: Buffer,
  domain: 'participant' | 'record',
  identifier: string,
  prefix: string,
): string {
  const digest = createHmac('sha256', secret)
    .update(domain, 'utf8')
    .update('\u0000', 'utf8')
    .update(identifier, 'utf8')
    .digest('hex')
    .slice(0, REFERENCE_HEX_LENGTH);
  return `${prefix}${digest}`;
}
function assertNonEmpty(identifier: string, label: string): void {
  if (identifier.trim().length === 0) {
    throw new Error(`A non-empty ${label} identifier is required`);
  }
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
      assertNonEmpty(subjectId, 'subject');
      return scopedReference(
        secret,
        'participant',
        subjectId,
        PARTICIPANT_PREFIX,
      );
    },
    recordReference(recordId: string): string {
      assertNonEmpty(recordId, 'record');
      return scopedReference(secret, 'record', recordId, RECORD_PREFIX);
    },
  };
}
