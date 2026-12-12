import { createHmac, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';

const cursorPayloadSchema = z.strictObject({
  v: z.literal(1),
  studentId: z.string().uuid(),
  filterHash: z.string().min(1),
  createdAt: z.string().datetime({ offset: true }),
  id: z.string().uuid(),
});

export interface HistoryCursorScope {
  studentId: string;
  filterHash: string;
}

export interface HistoryCursorPosition {
  createdAt: Date;
  id: string;
}

function sign(encoded: string, secret: string): string {
  return createHmac('sha256', secret).update(encoded).digest('base64url');
}

export function hashHistoryFilters(filters: Record<string, unknown>): string {
  const entries = Object.entries(filters)
    .filter(([, value]) => value !== undefined)
    .sort(([a], [b]) => a.localeCompare(b));
  return createHmac('sha256', 'history-filter-scope-v1')
    .update(JSON.stringify(entries))
    .digest('base64url');
}

export function encodeHistoryCursor(
  scope: HistoryCursorScope,
  position: HistoryCursorPosition,
  secret: string,
): string {
  const payload = {
    v: 1 as const,
    studentId: scope.studentId,
    filterHash: scope.filterHash,
    createdAt: position.createdAt.toISOString(),
    id: position.id,
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString(
    'base64url',
  );
  const signature = sign(encoded, secret);
  return `${encoded}.${signature}`;
}

export function decodeHistoryCursor(
  cursor: string,
  expectedScope: HistoryCursorScope,
  secret: string,
): HistoryCursorPosition | null {
  const parts = cursor.split('.');
  if (parts.length !== 2) return null;
  const [encoded, providedSig] = parts;
  if (!encoded || !providedSig) return null;

  const expectedSig = sign(encoded, secret);
  const providedBuf = Buffer.from(providedSig, 'utf8');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');
  if (
    providedBuf.length !== expectedBuf.length ||
    !timingSafeEqual(providedBuf, expectedBuf)
  ) {
    return null;
  }

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8'));
  } catch {
    return null;
  }

  const parsed = cursorPayloadSchema.safeParse(parsedJson);
  if (!parsed.success) return null;
  if (parsed.data.studentId !== expectedScope.studentId) return null;
  if (parsed.data.filterHash !== expectedScope.filterHash) return null;

  const createdAt = new Date(parsed.data.createdAt);
  if (Number.isNaN(createdAt.getTime())) return null;

  return {
    createdAt,
    id: parsed.data.id,
  };
}
