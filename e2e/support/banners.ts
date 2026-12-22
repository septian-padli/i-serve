import { readFileSync } from 'node:fs';
import path from 'node:path';
import type { Page } from '@playwright/test';
import { LECTURER_EMAIL, LECTURER_PASSWORD } from './accounts';
import { retryDelaySeconds } from './retry-after';
import { computeEntityEtag } from '../../src/features/learning-content/etag';
import type { BannerAdmin, BannerWrite } from '../../src/contracts/dto';

export function e2eBaseUrl(): string {
  return (
    process.env.E2E_BASE_URL ??
    `http://127.0.0.1:${process.env.E2E_PORT ?? 3100}`
  );
}

function readCookieHeader(response: Response): string {
  const cookies =
    typeof response.headers.getSetCookie === 'function'
      ? response.headers.getSetCookie()
      : [];
  const raw = cookies.length
    ? cookies
    : [response.headers.get('set-cookie') ?? ''].filter(Boolean);
  return raw
    .map((cookie) => cookie.split(';')[0]?.trim() ?? '')
    .filter(Boolean)
    .join('; ');
}

interface LecturerSession {
  header: string;
  cookies: Array<{ name: string; value: string }>;
}

let cachedSession: LecturerSession | null = null;

async function signInLecturer(): Promise<LecturerSession> {
  if (!LECTURER_EMAIL || !LECTURER_PASSWORD) {
    throw new Error('Bootstrap Lecturer credentials are required for E2E');
  }
  const baseUrl = e2eBaseUrl();
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const response = await fetch(`${baseUrl}/api/auth/sign-in/email`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: baseUrl },
      body: JSON.stringify({
        email: LECTURER_EMAIL,
        password: LECTURER_PASSWORD,
      }),
    });
    if (response.status === 429 && attempt === 0) {
      const { promise, resolve } = Promise.withResolvers<void>();
      setTimeout(
        resolve,
        retryDelaySeconds(
          response.headers.get('x-retry-after'),
          response.headers.get('retry-after'),
        ) * 1000,
      );
      await promise;
      continue;
    }
    const header = readCookieHeader(response);
    const cookies = header
      .split(';')
      .map((part) => part.trim())
      .filter(Boolean)
      .map((part) => {
        const separator = part.indexOf('=');
        return {
          name: part.slice(0, separator),
          value: part.slice(separator + 1),
        };
      });
    if (!response.ok || !header || cookies.length === 0) {
      throw new Error(
        `E2E Lecturer sign-in failed with status ${response.status}`,
      );
    }
    return { header, cookies };
  }
  throw new Error('E2E Lecturer sign-in remained rate limited');
}

export async function lecturerSession(): Promise<LecturerSession> {
  cachedSession ??= await signInLecturer();
  return cachedSession;
}

export async function lecturerCookie(): Promise<string> {
  return (await lecturerSession()).header;
}

export async function addLecturerSession(page: Page): Promise<void> {
  const session = await lecturerSession();
  await page.context().addCookies(
    session.cookies.map((cookie) => ({
      name: cookie.name,
      value: cookie.value,
      url: e2eBaseUrl(),
      httpOnly: true,
      secure: false,
      sameSite: 'Lax',
    })),
  );
}

export function bannerWrite(title: string, isActive: boolean): BannerWrite {
  return {
    isActive,
    tone: 'fuchsia',
    action: { kind: 'route', route: '/app/learning' },
    locales: {
      en: {
        badgeLabel: 'E2E',
        title,
        description: `Synthetic E2E banner: ${title}`,
        actionLabel: 'Open learning',
        imageAlt: '',
      },
      id: {
        badgeLabel: 'E2E',
        title: `ID ${title}`,
        description: `Banner E2E sintetis: ${title}`,
        actionLabel: 'Buka pembelajaran',
        imageAlt: '',
      },
    },
  };
}

export async function createFixtureBanner(
  cookie: string,
  title: string,
  isActive: boolean,
): Promise<{ id: string; etag: string }> {
  const baseUrl = e2eBaseUrl();
  const response = await fetch(`${baseUrl}/api/v1/banners`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      origin: baseUrl,
      cookie,
    },
    body: JSON.stringify(bannerWrite(title, isActive)),
  });
  const body = (await response.json()) as { id?: string };
  const etag = response.headers.get('etag');
  if (response.status !== 201 || !body.id || !etag) {
    throw new Error(
      `E2E banner creation failed with status ${response.status}`,
    );
  }
  return { id: body.id, etag };
}

export function bannerEtag(banner: BannerAdmin): string {
  const action = banner.action;
  return computeEntityEtag('banner:v1', [
    banner.id,
    banner.position,
    banner.isActive,
    banner.tone,
    action?.kind ?? 'none',
    action?.kind === 'route' ? action.route : null,
    action?.kind === 'custom' ? action.href : null,
    action?.kind === 'custom' ? action.openInNewTab : true,
    banner.imageAssetId,
    banner.updatedAt,
  ]);
}

export async function listFixtureBanners(
  cookie: string,
): Promise<BannerAdmin[]> {
  const baseUrl = e2eBaseUrl();
  const response = await fetch(`${baseUrl}/api/v1/banners`, {
    headers: { origin: baseUrl, cookie },
  });
  if (!response.ok) {
    throw new Error(`E2E banner list failed with status ${response.status}`);
  }
  const body = (await response.json()) as { items: BannerAdmin[] };
  return body.items;
}

export async function deleteFixtureBanner(
  cookie: string,
  id: string,
  etag: string,
): Promise<void> {
  const baseUrl = e2eBaseUrl();
  const response = await fetch(`${baseUrl}/api/v1/banners/${id}`, {
    method: 'DELETE',
    headers: { origin: baseUrl, cookie, 'if-match': etag },
  });
  if (!response.ok && response.status !== 404) {
    throw new Error(
      `E2E banner deletion failed with status ${response.status}`,
    );
  }
}

export async function deleteAllFixtureBanners(cookie: string): Promise<void> {
  // Delete from the end so earlier positions (and their ETags) do not shift.
  const banners = (await listFixtureBanners(cookie)).sort(
    (left, right) => right.position - left.position,
  );
  for (const banner of banners) {
    await deleteFixtureBanner(cookie, banner.id, bannerEtag(banner));
  }
}

export async function uploadFixtureBannerImage(
  cookie: string,
  id: string,
  etag: string,
): Promise<void> {
  const baseUrl = e2eBaseUrl();
  const bytes = readFileSync(
    path.resolve(process.cwd(), 'tests/fixtures/banners/banner-4x1.png'),
  );
  const response = await fetch(`${baseUrl}/api/v1/banners/${id}/image`, {
    method: 'PUT',
    headers: {
      origin: baseUrl,
      cookie,
      'content-type': 'image/png',
      'if-match': etag,
    },
    body: bytes,
  });
  if (!response.ok) {
    throw new Error(
      `E2E banner image upload failed with status ${response.status}`,
    );
  }
}

export async function deleteFixtureBannerByCurrentState(
  cookie: string,
  id: string,
): Promise<void> {
  const banner = (await listFixtureBanners(cookie)).find(
    (item) => item.id === id,
  );
  if (!banner) return;
  await deleteFixtureBanner(cookie, id, bannerEtag(banner));
}
