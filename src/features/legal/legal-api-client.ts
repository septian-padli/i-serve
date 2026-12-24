import type {
  LegalDocumentAdmin,
  LegalDocumentId,
  LegalDocumentLocale,
  LegalDocumentLocaleAdmin,
  LegalDocumentWrite,
} from '@/contracts/dto/legal';
import {
  ApiProblemError,
  requestJson,
} from '@/features/learning-content/api-client';

const BASE_PATH = '/api/v1/admin/legal-documents';

export const legalDocumentsClient = {
  async get(documentId: LegalDocumentId): Promise<LegalDocumentAdmin> {
    const { data } = await requestJson<LegalDocumentAdmin>(
      `${BASE_PATH}/${documentId}`,
    );
    return data;
  },

  async save(
    documentId: LegalDocumentId,
    locale: LegalDocumentLocale,
    input: LegalDocumentWrite,
  ): Promise<LegalDocumentLocaleAdmin> {
    const { data } = await requestJson<LegalDocumentLocaleAdmin>(
      `${BASE_PATH}/${documentId}/${locale}`,
      {
        method: 'PUT',
        body: JSON.stringify(input),
      },
    );
    return data;
  },
};

export { ApiProblemError };
