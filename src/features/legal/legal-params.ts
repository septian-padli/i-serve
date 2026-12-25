import type {
  LegalDocumentId,
  LegalDocumentLocale,
} from '@/contracts/dto/legal';
import {
  isLegalDocumentId,
  isLegalDocumentLocale,
} from '@/features/legal/legal-content';
import type { DomainFailure } from '@/features/learning-content/http';

export function parseLegalDocumentIdParam(
  raw: string,
):
  { ok: true; value: LegalDocumentId } | { ok: false; failure: DomainFailure } {
  if (!isLegalDocumentId(raw)) {
    return {
      ok: false,
      failure: {
        status: 400,
        code: 'VALIDATION_FAILED',
        detail: 'documentId must be privacy or terms',
      },
    };
  }
  return { ok: true, value: raw };
}

export function parseLegalDocumentLocaleParam(
  raw: string,
):
  | { ok: true; value: LegalDocumentLocale }
  | { ok: false; failure: DomainFailure } {
  if (!isLegalDocumentLocale(raw)) {
    return {
      ok: false,
      failure: {
        status: 400,
        code: 'VALIDATION_FAILED',
        detail: 'locale must be en or id',
      },
    };
  }
  return { ok: true, value: raw };
}
