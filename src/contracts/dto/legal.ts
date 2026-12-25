import { z } from 'zod';
import { dateTime } from '../formats';
import { materialSchema } from './learning';
import { uuidV7Schema } from './session';

export const legalDocumentIdSchema = z.enum(['privacy', 'terms']);
export const legalDocumentLocaleSchema = z.enum(['en', 'id']);

export const legalDocumentWriteSchema = z.strictObject({
  content: materialSchema,
});

export const legalDocumentLocaleAdminSchema = z.strictObject({
  documentId: legalDocumentIdSchema,
  locale: legalDocumentLocaleSchema,
  content: materialSchema,
  updatedBy: uuidV7Schema,
  updatedAt: dateTime(),
});

export const legalDocumentAdminSchema = z.strictObject({
  documentId: legalDocumentIdSchema,
  locales: z.strictObject({
    en: legalDocumentLocaleAdminSchema.nullable(),
    id: legalDocumentLocaleAdminSchema.nullable(),
  }),
});

export type LegalDocumentId = z.infer<typeof legalDocumentIdSchema>;
export type LegalDocumentLocale = z.infer<typeof legalDocumentLocaleSchema>;
export type LegalDocumentWrite = z.infer<typeof legalDocumentWriteSchema>;
export type LegalDocumentLocaleAdmin = z.infer<
  typeof legalDocumentLocaleAdminSchema
>;
export type LegalDocumentAdmin = z.infer<typeof legalDocumentAdminSchema>;
