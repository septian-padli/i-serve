import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  test,
} from 'bun:test';
import { SQL } from 'bun';
import { assertIsolatedTestDatabase } from '../../scripts/database/guard';
import { runMigrations } from '../../scripts/database/migrate';
import type { RichTextDocument } from '../../src/components/patterns/rich-text-types';
import { closeAuth, getAuth } from '../../src/infrastructure/auth';
import { createProfile } from '../database/helpers';

const BASE_URL = 'http://localhost:3000';
const originalDevUrl = process.env.DATABASE_URL;
const testUrl = process.env.TEST_DATABASE_URL;
if (!testUrl) throw new Error('TEST_DATABASE_URL is required');
if (!originalDevUrl) throw new Error('DATABASE_URL is required');
assertIsolatedTestDatabase(testUrl, originalDevUrl);

type LegalDocumentRoute =
  typeof import('../../src/app/api/v1/admin/legal-documents/[documentId]/route');
type LegalLocaleRoute =
  typeof import('../../src/app/api/v1/admin/legal-documents/[documentId]/[locale]/route');

let sql: SQL;
let documentRoute: LegalDocumentRoute;
let localeRoute: LegalLocaleRoute;
let studentCookie = '';
let lecturerCookie = '';
const password = 'Correct-Horse-Battery-9';

const sampleContent: RichTextDocument = {
  type: 'doc',
  content: [
    {
      type: 'heading',
      attrs: { level: 2 },
      content: [{ type: 'text', text: 'Scope' }],
    },
    {
      type: 'paragraph',
      content: [{ type: 'text', text: 'Privacy content body.' }],
    },
  ],
};

const emptyContent: RichTextDocument = {
  type: 'doc',
  content: [{ type: 'paragraph', content: [{ type: 'text', text: '' }] }],
};

function cookieHeader(response: Response): string {
  return response.headers
    .getSetCookie()
    .map((value) => value.split(';', 1)[0])
    .filter(Boolean)
    .join('; ');
}

async function provisionUserCookie(
  role: 'student' | 'lecturer',
  email: string,
): Promise<string> {
  const info = await createProfile(sql, role);
  const { hashPassword } = await import('better-auth/crypto');
  await sql`
    UPDATE app.users SET email = ${email} WHERE id = ${info.authUserId}
  `;
  await sql`
    INSERT INTO app.accounts ("id", "accountId", "providerId", "userId", "password", "createdAt", "updatedAt")
    VALUES (${`acc_${crypto.randomUUID()}`}, ${info.authUserId}, 'credential', ${info.authUserId}, ${await hashPassword(password)}, now(), now())
  `;
  const res = await getAuth().api.signInEmail({
    body: { email, password },
    asResponse: true,
  });
  expect(res.status).toBe(200);
  return cookieHeader(res);
}

function getRequest(documentId: string, cookie?: string): Request {
  return new Request(
    `${BASE_URL}/api/v1/admin/legal-documents/${documentId}`,
    {
      headers: cookie ? { cookie } : {},
    },
  );
}

function putRequest(
  documentId: string,
  locale: string,
  body: unknown,
  cookie: string,
): Request {
  return new Request(
    `${BASE_URL}/api/v1/admin/legal-documents/${documentId}/${locale}`,
    {
      method: 'PUT',
      headers: {
        origin: BASE_URL,
        cookie,
        'content-type': 'application/json',
      },
      body: JSON.stringify(body),
    },
  );
}

beforeAll(async () => {
  process.env.DATABASE_URL = testUrl;
  await closeAuth();
  sql = new SQL(testUrl, { max: 2 });
  await sql`DROP SCHEMA IF EXISTS app CASCADE`;
  await sql`DROP SCHEMA IF EXISTS drizzle CASCADE`;
  await sql`DROP SCHEMA IF EXISTS pgboss CASCADE`;
  await runMigrations(testUrl);
  documentRoute = await import(
    '../../src/app/api/v1/admin/legal-documents/[documentId]/route'
  );
  localeRoute = await import(
    '../../src/app/api/v1/admin/legal-documents/[documentId]/[locale]/route'
  );
  const suffix = Date.now().toString(36);
  studentCookie = await provisionUserCookie(
    'student',
    `legal-s.${suffix}@example.test`,
  );
  lecturerCookie = await provisionUserCookie(
    'lecturer',
    `legal-l.${suffix}@example.test`,
  );
});

beforeEach(async () => {
  await sql`DELETE FROM app.legal_documents`;
});

afterAll(async () => {
  await closeAuth();
  await sql.close();
  process.env.DATABASE_URL = originalDevUrl;
});

describe('legal documents API', () => {
  test('requires an active Lecturer', async () => {
    const anonymous = await documentRoute.GET(getRequest('privacy'), {
      params: Promise.resolve({ documentId: 'privacy' }),
    });
    expect(anonymous.status).toBe(401);

    const studentRead = await documentRoute.GET(
      getRequest('privacy', studentCookie),
      { params: Promise.resolve({ documentId: 'privacy' }) },
    );
    expect(studentRead.status).toBe(403);

    const studentWrite = await localeRoute.PUT(
      putRequest('privacy', 'en', { content: sampleContent }, studentCookie),
      { params: Promise.resolve({ documentId: 'privacy', locale: 'en' }) },
    );
    expect(studentWrite.status).toBe(403);
  });

  test('loads empty locales and saves both languages directly', async () => {
    const empty = await documentRoute.GET(getRequest('privacy', lecturerCookie), {
      params: Promise.resolve({ documentId: 'privacy' }),
    });
    expect(empty.status).toBe(200);
    expect(await empty.json()).toEqual({
      documentId: 'privacy',
      locales: { en: null, id: null },
    });

    const saveEn = await localeRoute.PUT(
      putRequest('privacy', 'en', { content: sampleContent }, lecturerCookie),
      { params: Promise.resolve({ documentId: 'privacy', locale: 'en' }) },
    );
    expect(saveEn.status).toBe(200);
    const savedEn = await saveEn.json();
    expect(savedEn.documentId).toBe('privacy');
    expect(savedEn.locale).toBe('en');
    expect(savedEn.content).toEqual(sampleContent);
    expect(savedEn.updatedAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);

    const saveId = await localeRoute.PUT(
      putRequest('privacy', 'id', { content: emptyContent }, lecturerCookie),
      { params: Promise.resolve({ documentId: 'privacy', locale: 'id' }) },
    );
    expect(saveId.status).toBe(200);

    const loaded = await documentRoute.GET(
      getRequest('privacy', lecturerCookie),
      { params: Promise.resolve({ documentId: 'privacy' }) },
    );
    const body = await loaded.json();
    expect(body.locales.en.content).toEqual(sampleContent);
    expect(body.locales.id.content).toEqual(emptyContent);
  });

  test('public read falls back when the active locale holds empty content', async () => {
    await localeRoute.PUT(
      putRequest('terms', 'en', { content: sampleContent }, lecturerCookie),
      { params: Promise.resolve({ documentId: 'terms', locale: 'en' }) },
    );
    await localeRoute.PUT(
      putRequest('terms', 'id', { content: emptyContent }, lecturerCookie),
      { params: Promise.resolve({ documentId: 'terms', locale: 'id' }) },
    );
    const { getAuthDb } = await import(
      '../../src/infrastructure/auth/database'
    );
    const { getPublicLegalDocument } = await import(
      '../../src/features/legal/legal-document-service'
    );
    const resolved = await getPublicLegalDocument(
      getAuthDb(),
      'terms',
      'id',
    );
    expect(resolved.resolvedLocale).toBe('en');
    expect(resolved.content).toEqual(sampleContent);
    expect(resolved.updatedAt).not.toBeNull();

    await sql`DELETE FROM app.legal_documents`;
    const missing = await getPublicLegalDocument(getAuthDb(), 'terms', 'id');
    expect(missing).toEqual({
      content: null,
      updatedAt: null,
      resolvedLocale: null,
    });
  });

  test('rejects invalid ids, locales, payloads, and image nodes', async () => {
    const invalidDoc = await documentRoute.GET(
      getRequest('cookies', lecturerCookie),
      { params: Promise.resolve({ documentId: 'cookies' }) },
    );
    expect(invalidDoc.status).toBe(400);

    const invalidLocale = await localeRoute.PUT(
      putRequest('privacy', 'fr', { content: sampleContent }, lecturerCookie),
      { params: Promise.resolve({ documentId: 'privacy', locale: 'fr' }) },
    );
    expect(invalidLocale.status).toBe(400);

    const extraField = await localeRoute.PUT(
      putRequest(
        'privacy',
        'en',
        { content: sampleContent, extra: true },
        lecturerCookie,
      ),
      { params: Promise.resolve({ documentId: 'privacy', locale: 'en' }) },
    );
    expect(extraField.status).toBe(422);

    const withImage: RichTextDocument = {
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          content: [
            {
              type: 'image',
              attrs: {
                assetId: '019b1c2d-3e4f-7a8b-9c0d-1e2f3a4b5c6',
                alt: 'Evidence',
              },
            },
          ],
        },
      ],
    };
    const imageResponse = await localeRoute.PUT(
      putRequest('privacy', 'en', { content: withImage }, lecturerCookie),
      { params: Promise.resolve({ documentId: 'privacy', locale: 'en' }) },
    );
    expect(imageResponse.status).toBe(422);
    const [remaining] = await sql`
      SELECT count(*)::int AS count FROM app.legal_documents
    `;
    expect(remaining!.count).toBe(0);
  });
});
