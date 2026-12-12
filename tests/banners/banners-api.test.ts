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
import { createProfile } from '../database/helpers';
import { closeAuth, getAuth } from '../../src/infrastructure/auth';
import { resetAssetStorageForTests } from '../../src/infrastructure/storage';

const BASE_URL = 'http://localhost:3000';
const originalDevUrl = process.env.DATABASE_URL;
const originalStorageDriver = process.env.ASSET_STORAGE_DRIVER;
const testUrl = process.env.TEST_DATABASE_URL;

if (!testUrl) throw new Error('TEST_DATABASE_URL is required');
if (!originalDevUrl) throw new Error('DATABASE_URL is required');
assertIsolatedTestDatabase(testUrl, originalDevUrl);

type BannersRoute = typeof import('../../src/app/api/v1/banners/route');
type BannerRoute =
  typeof import('../../src/app/api/v1/banners/[bannerId]/route');
type BannerImageRoute =
  typeof import('../../src/app/api/v1/banners/[bannerId]/image/route');
type AssetRoute = typeof import('../../src/app/api/v1/assets/[assetId]/route');
type MockContentRoute =
  typeof import('../../src/app/api/v1/assets/[assetId]/mock-content/route');

let sql: SQL;
let bannersRoute: BannersRoute;
let bannerRoute: BannerRoute;
let bannerImageRoute: BannerImageRoute;
let assetRoute: AssetRoute;
let mockContentRoute: MockContentRoute;

let studentCookie = '';
let lecturerCookie = '';
let pngBytes: Uint8Array;
const password = 'Correct-Horse-Battery-9';

const FIXTURES = new URL('../fixtures/banners/', import.meta.url);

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

function bannerBody(isActive = false): Record<string, unknown> {
  return {
    isActive,
    tone: 'fuchsia',
    action: null,
    locales: {
      en: {
        badgeLabel: '',
        title: 'Welcome back',
        description: 'Start a new practice session.',
        actionLabel: '',
        imageAlt: '',
      },
      id: {
        badgeLabel: '',
        title: 'Selamat datang kembali',
        description: 'Mulai sesi latihan baru.',
        actionLabel: '',
        imageAlt: '',
      },
    },
  };
}

function bannersRequest(
  method: 'GET' | 'POST',
  cookie: string,
  body?: unknown,
): Request {
  return new Request(`${BASE_URL}/api/v1/banners`, {
    method,
    headers: {
      origin: BASE_URL,
      cookie,
      ...(body === undefined ? {} : { 'content-type': 'application/json' }),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}

function bannerRequest(
  method: 'PUT' | 'DELETE',
  bannerId: string,
  cookie: string,
  options: { body?: unknown; ifMatch?: string } = {},
): Request {
  return new Request(`${BASE_URL}/api/v1/banners/${bannerId}`, {
    method,
    headers: {
      origin: BASE_URL,
      cookie,
      ...(options.body === undefined
        ? {}
        : { 'content-type': 'application/json' }),
      ...(options.ifMatch === undefined ? {} : { 'if-match': options.ifMatch }),
    },
    ...(options.body === undefined
      ? {}
      : { body: JSON.stringify(options.body) }),
  });
}

async function createBanner(
  cookie: string,
  isActive = false,
): Promise<Response> {
  return bannersRoute.POST(
    bannersRequest('POST', cookie, bannerBody(isActive)),
  );
}

beforeAll(async () => {
  process.env.DATABASE_URL = testUrl;
  process.env.ASSET_STORAGE_DRIVER = 'mock';
  resetAssetStorageForTests();
  await closeAuth();
  sql = new SQL(testUrl, { max: 2 });
  await sql`DROP SCHEMA IF EXISTS app CASCADE`;
  await sql`DROP SCHEMA IF EXISTS drizzle CASCADE`;
  await sql`DROP SCHEMA IF EXISTS pgboss CASCADE`;
  await runMigrations(testUrl);

  bannersRoute = await import('../../src/app/api/v1/banners/route');
  bannerRoute = await import('../../src/app/api/v1/banners/[bannerId]/route');
  bannerImageRoute =
    await import('../../src/app/api/v1/banners/[bannerId]/image/route');
  assetRoute = await import('../../src/app/api/v1/assets/[assetId]/route');
  mockContentRoute =
    await import('../../src/app/api/v1/assets/[assetId]/mock-content/route');

  pngBytes = new Uint8Array(
    await Bun.file(new URL('banner-4x1.png', FIXTURES)).bytes(),
  );

  const suffix = Date.now().toString(36);
  studentCookie = await provisionUserCookie(
    'student',
    `banner-s.${suffix}@example.test`,
  );
  lecturerCookie = await provisionUserCookie(
    'lecturer',
    `banner-l.${suffix}@example.test`,
  );
});

beforeEach(async () => {
  await sql`DELETE FROM app.banners`;
  await sql`DELETE FROM app.banner_audit_events`;
  await sql`DELETE FROM app.learning_assets`;
});

afterAll(async () => {
  await closeAuth();
  await sql.close();
  process.env.DATABASE_URL = originalDevUrl;
  if (originalStorageDriver === undefined) {
    delete process.env.ASSET_STORAGE_DRIVER;
  } else {
    process.env.ASSET_STORAGE_DRIVER = originalStorageDriver;
  }
  resetAssetStorageForTests();
});

describe('banner management API', () => {
  test('a Student cannot create a banner', async () => {
    const response = await createBanner(studentCookie);
    expect(response.status).toBe(403);
  });

  test('a Student list hides inactive banners', async () => {
    expect((await createBanner(lecturerCookie)).status).toBe(201);

    const studentList = await bannersRoute.GET(
      bannersRequest('GET', studentCookie),
    );
    expect(studentList.status).toBe(200);
    expect((await studentList.json()).items).toHaveLength(0);

    const lecturerList = await bannersRoute.GET(
      bannersRequest('GET', lecturerCookie),
    );
    expect(lecturerList.status).toBe(200);
    expect((await lecturerList.json()).items).toHaveLength(1);
  });

  test('a Lecturer creates an inactive banner and lists it', async () => {
    const created = await createBanner(lecturerCookie);
    expect(created.status).toBe(201);
    expect(created.headers.get('etag')).toMatch(/^"[A-Za-z0-9_-]+"$/);
    expect(created.headers.get('cache-control')).toBe('no-store');
    const body = await created.json();
    expect(body.isActive).toBe(false);
    expect(body.position).toBe(0);

    const list = await bannersRoute.GET(bannersRequest('GET', lecturerCookie));
    expect((await list.json()).items).toHaveLength(1);
  });

  test('update requires and verifies If-Match', async () => {
    const created = await createBanner(lecturerCookie);
    expect(created.status).toBe(201);
    const bannerId = (await created.json()).id as string;
    const etag = created.headers.get('etag')!;

    const missing = await bannerRoute.PUT(
      bannerRequest('PUT', bannerId, lecturerCookie, {
        body: bannerBody(true),
      }),
      { params: Promise.resolve({ bannerId }) },
    );
    expect(missing.status).toBe(428);

    const stale = await bannerRoute.PUT(
      bannerRequest('PUT', bannerId, lecturerCookie, {
        body: bannerBody(true),
        ifMatch: '"stale"',
      }),
      { params: Promise.resolve({ bannerId }) },
    );
    expect(stale.status).toBe(412);

    const current = await bannerRoute.PUT(
      bannerRequest('PUT', bannerId, lecturerCookie, {
        body: bannerBody(true),
        ifMatch: etag,
      }),
      { params: Promise.resolve({ bannerId }) },
    );
    expect(current.status).toBe(200);
    expect(current.headers.get('etag')).toBeTruthy();
    expect((await current.json()).isActive).toBe(true);
  });

  test('the sixth create returns 409', async () => {
    for (let index = 0; index < 5; index += 1) {
      expect((await createBanner(lecturerCookie)).status).toBe(201);
    }

    const sixth = await createBanner(lecturerCookie);
    expect(sixth.status).toBe(409);
    expect((await sixth.json()).code).toBe('INVALID_TRANSITION');
  });

  test('image PUT normalizes and returns a mock storage URL', async () => {
    const created = await createBanner(lecturerCookie);
    expect(created.status).toBe(201);
    const bannerId = (await created.json()).id as string;
    const etag = created.headers.get('etag')!;

    const response = await bannerImageRoute.PUT(
      new Request(`${BASE_URL}/api/v1/banners/${bannerId}/image`, {
        method: 'PUT',
        headers: {
          origin: BASE_URL,
          cookie: lecturerCookie,
          'content-type': 'image/png',
          'if-match': etag,
        },
        body: new Uint8Array(pngBytes).buffer,
      }),
      { params: Promise.resolve({ bannerId }) },
    );

    expect(response.status).toBe(200);
    expect(response.headers.get('etag')).toMatch(/^"[A-Za-z0-9_-]+"$/);
    const body = await response.json();
    expect(body.image.contentType).toBe('image/webp');
    expect(body.image.width).toBe(1200);
    expect(body.image.height).toBe(300);
    expect(body.image.url).toContain('/mock-content');
    expect(body.imageAssetId).toBe(body.image.assetId);
  });
  test('Student can load active banner artwork and loses access when hidden', async () => {
    const created = await createBanner(lecturerCookie, true);
    const bannerId = (await created.json()).id as string;
    const etag = created.headers.get('etag')!;

    const uploaded = await bannerImageRoute.PUT(
      new Request(`${BASE_URL}/api/v1/banners/${bannerId}/image`, {
        method: 'PUT',
        headers: {
          origin: BASE_URL,
          cookie: lecturerCookie,
          'content-type': 'image/png',
          'if-match': etag,
        },
        body: new Uint8Array(pngBytes).buffer,
      }),
      { params: Promise.resolve({ bannerId }) },
    );
    expect(uploaded.status).toBe(200);
    const uploadedBody = await uploaded.json();
    const assetId = uploadedBody.imageAssetId as string;
    const nextEtag = uploaded.headers.get('etag')!;

    const mockUrl = `${BASE_URL}/api/v1/assets/${assetId}/mock-content`;
    const visible = await mockContentRoute.GET(
      new Request(mockUrl, { headers: { cookie: studentCookie } }),
      { params: Promise.resolve({ assetId }) },
    );
    expect(visible.status).toBe(200);

    const hidden = await bannerRoute.PUT(
      bannerRequest('PUT', bannerId, lecturerCookie, {
        body: bannerBody(false),
        ifMatch: nextEtag,
      }),
      { params: Promise.resolve({ bannerId }) },
    );
    expect(hidden.status).toBe(200);

    const denied = await mockContentRoute.GET(
      new Request(mockUrl, { headers: { cookie: studentCookie } }),
      { params: Promise.resolve({ assetId }) },
    );
    expect(denied.status).toBe(403);
  });

  test('generic asset deletion refuses a referenced banner image', async () => {
    const created = await createBanner(lecturerCookie, false);
    const bannerId = (await created.json()).id as string;
    const etag = created.headers.get('etag')!;

    const uploaded = await bannerImageRoute.PUT(
      new Request(`${BASE_URL}/api/v1/banners/${bannerId}/image`, {
        method: 'PUT',
        headers: {
          origin: BASE_URL,
          cookie: lecturerCookie,
          'content-type': 'image/png',
          'if-match': etag,
        },
        body: new Uint8Array(pngBytes).buffer,
      }),
      { params: Promise.resolve({ bannerId }) },
    );
    expect(uploaded.status).toBe(200);
    const body = await uploaded.json();
    const assetId = body.imageAssetId as string;

    const assetResponse = await assetRoute.GET(
      new Request(`${BASE_URL}/api/v1/assets/${assetId}`, {
        headers: { cookie: lecturerCookie },
      }),
      { params: Promise.resolve({ assetId }) },
    );
    expect(assetResponse.status).toBe(200);
    const assetEtag = assetResponse.headers.get('etag')!;

    const deleted = await assetRoute.DELETE(
      new Request(`${BASE_URL}/api/v1/assets/${assetId}`, {
        method: 'DELETE',
        headers: {
          origin: BASE_URL,
          cookie: lecturerCookie,
          'if-match': assetEtag,
        },
      }),
      { params: Promise.resolve({ assetId }) },
    );
    expect(deleted.status).toBe(409);
    expect((await deleted.json()).code).toBe('CONTENT_REFERENCED');

    const stillThere = await assetRoute.GET(
      new Request(`${BASE_URL}/api/v1/assets/${assetId}`, {
        headers: { cookie: lecturerCookie },
      }),
      { params: Promise.resolve({ assetId }) },
    );
    expect(stillThere.status).toBe(200);
  });
});
