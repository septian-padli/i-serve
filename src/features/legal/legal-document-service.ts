import type {
  LegalDocumentAdmin,
  LegalDocumentId,
  LegalDocumentLocale,
  LegalDocumentLocaleAdmin,
  LegalDocumentWrite,
} from '@/contracts/dto/legal';
import {
  eq,
  type DatabaseClient,
} from '@/infrastructure/database/client';
import {
  legalDocuments,
  type LegalDocumentRow,
} from '@/infrastructure/database/schema/legal';
import { resolveLegalDocumentContent } from './legal-content';

type Db = DatabaseClient['db'];

function toLocaleAdmin(row: LegalDocumentRow): LegalDocumentLocaleAdmin {
  return {
    documentId: row.documentId as LegalDocumentId,
    locale: row.locale as LegalDocumentLocale,
    content: row.content as LegalDocumentLocaleAdmin['content'],
    updatedBy: row.updatedBy,
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function getLegalDocumentAdmin(
  db: Db,
  documentId: LegalDocumentId,
): Promise<LegalDocumentAdmin> {
  const rows = await db
    .select()
    .from(legalDocuments)
    .where(eq(legalDocuments.documentId, documentId));
  const byLocale = new Map(
    rows.map((row) => [row.locale as LegalDocumentLocale, row]),
  );
  const en = byLocale.get('en');
  const id = byLocale.get('id');
  return {
    documentId,
    locales: {
      en: en ? toLocaleAdmin(en) : null,
      id: id ? toLocaleAdmin(id) : null,
    },
  };
}

export async function saveLegalDocument(
  db: Db,
  lecturerId: string,
  documentId: LegalDocumentId,
  locale: LegalDocumentLocale,
  input: LegalDocumentWrite,
): Promise<LegalDocumentLocaleAdmin> {
  const now = new Date();
  const [row] = await db
    .insert(legalDocuments)
    .values({
      documentId,
      locale,
      content: input.content,
      updatedBy: lecturerId,
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: [legalDocuments.documentId, legalDocuments.locale],
      set: {
        content: input.content,
        updatedBy: lecturerId,
        updatedAt: now,
      },
    })
    .returning();
  if (!row) throw new Error('Saved legal document disappeared');
  return toLocaleAdmin(row);
}

export interface PublicLegalDocument {
  content: LegalDocumentLocaleAdmin['content'] | null;
  updatedAt: string | null;
  resolvedLocale: LegalDocumentLocale | null;
}

export async function getPublicLegalDocument(
  db: Db,
  documentId: LegalDocumentId,
  locale: LegalDocumentLocale,
): Promise<PublicLegalDocument> {
  const admin = await getLegalDocumentAdmin(db, documentId);
  const resolved = resolveLegalDocumentContent(admin.locales, locale);
  return {
    content: resolved?.content ?? null,
    updatedAt: resolved?.updatedAt ?? null,
    resolvedLocale: resolved?.locale ?? null,
  };
}
