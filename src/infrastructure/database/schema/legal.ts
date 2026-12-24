import {
  check,
  foreignKey,
  primaryKey,
  text,
  uuid,
} from 'drizzle-orm/pg-core';
import {
  appSchema,
  createdAt,
  isJsonObject,
  jsonColumn,
  oneOf,
  updatedAt,
} from './common';
import { userProfiles } from './identity';

/** Bilingual rich-text content for the public legal documents. */
export const legalDocuments = appSchema.table(
  'legal_documents',
  {
    documentId: text('document_id').notNull(),
    locale: text().notNull(),
    content: jsonColumn('content').notNull(),
    updatedBy: uuid('updated_by').notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    primaryKey({
      name: 'legal_documents_pk',
      columns: [table.documentId, table.locale],
    }),
    foreignKey({
      name: 'legal_documents_updated_by_fk',
      columns: [table.updatedBy],
      foreignColumns: [userProfiles.id],
    })
      .onDelete('restrict')
      .onUpdate('restrict'),
    check(
      'legal_documents_document_id_chk',
      oneOf(table.documentId, ['privacy', 'terms']),
    ),
    check('legal_documents_locale_chk', oneOf(table.locale, ['en', 'id'])),
    check('legal_documents_content_object_chk', isJsonObject(table.content)),
  ],
);

export type LegalDocumentRow = typeof legalDocuments.$inferSelect;
