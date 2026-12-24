import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  test,
} from 'bun:test';
import { eq } from 'drizzle-orm';
import type { SQL } from 'bun';
import {
  createDatabaseClient,
  type DatabaseClient,
} from '../../src/infrastructure/database/client';
import { legalDocuments } from '../../src/infrastructure/database/schema';
import {
  containsImageNode,
  isRichTextDocumentEmpty,
} from '../../src/features/legal/legal-content';
import {
  SEED_LEGAL_DOCUMENTS,
  seedLegalDocuments,
} from '../../scripts/database/seed-legal-documents';
import {
  createProfile,
  createSql,
  databaseUrl,
  resetAndMigrate,
} from './helpers';

let sql: SQL;
let client: DatabaseClient;
let lecturerId: string;

beforeAll(async () => {
  sql = createSql();
  await resetAndMigrate(sql);
  const lecturer = await createProfile(sql, 'lecturer');
  lecturerId = lecturer.profileId;
  client = createDatabaseClient(databaseUrl());
});

beforeEach(async () => {
  await sql`DELETE FROM app.legal_documents`;
});

afterAll(async () => {
  await client.close();
  await sql.close();
});

describe('legal document seed', () => {
  test('seeds all four locale documents with non-empty rich text and no images', async () => {
    const result = await seedLegalDocuments(client.db, lecturerId);
    expect(result).toEqual({ created: 4, existing: 0, total: 4 });

    const rows = await client.db.select().from(legalDocuments);
    expect(rows).toHaveLength(SEED_LEGAL_DOCUMENTS.length);
    expect(rows.map((row) => `${row.documentId}:${row.locale}`).sort()).toEqual(
      ['privacy:en', 'privacy:id', 'terms:en', 'terms:id'],
    );
    for (const row of rows) {
      expect(row.updatedBy).toBe(lecturerId);
      const content =
        row.content as (typeof SEED_LEGAL_DOCUMENTS)[number]['content'];
      expect(isRichTextDocumentEmpty(content)).toBe(false);
      expect(containsImageNode(content)).toBe(false);
      const serialized = JSON.stringify(content);
      expect(serialized).not.toMatch(/placeholder/i);
      expect(serialized).not.toMatch(/open decision \(o-07\)/i);
    }
  });

  test('is idempotent and never overwrites existing or edited legal content', async () => {
    await seedLegalDocuments(client.db, lecturerId);
    const customContent = {
      type: 'doc' as const,
      content: [
        {
          type: 'paragraph' as const,
          content: [{ type: 'text' as const, text: 'Lecturer edited copy.' }],
        },
      ],
    };
    await client.db
      .update(legalDocuments)
      .set({ content: customContent })
      .where(eq(legalDocuments.documentId, 'privacy'));
    await sql`
      DELETE FROM app.legal_documents
      WHERE document_id = 'terms' AND locale = 'en'
    `;

    const rerun = await seedLegalDocuments(client.db, lecturerId);
    expect(rerun).toEqual({ created: 1, existing: 3, total: 4 });

    const rows = await client.db.select().from(legalDocuments);
    expect(rows).toHaveLength(4);
    expect(
      rows
        .filter((row) => row.documentId === 'privacy')
        .map((row) => row.content),
    ).toEqual([customContent, customContent]);
    expect(
      rows.find((row) => row.documentId === 'terms' && row.locale === 'en')
        ?.content,
    ).toEqual(
      SEED_LEGAL_DOCUMENTS.find(
        (item) => item.documentId === 'terms' && item.locale === 'en',
      )?.content,
    );

    const thirdRun = await seedLegalDocuments(client.db, lecturerId);
    expect(thirdRun).toEqual({ created: 0, existing: 4, total: 4 });
  });
});
