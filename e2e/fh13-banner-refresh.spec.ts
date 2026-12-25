import { expect, test, type Page } from '@playwright/test';
import {
  addLecturerSession,
  createFixtureBanner,
  deleteAllFixtureBanners,
  lecturerCookie,
} from './support/banners';

/**
 * FH-13: the banner management screen must not issue redundant authorized
 * admin banner list reads. The mounted authorized query owns
 * GET /api/v1/banners, so each necessary refresh (initial load, discard, retry,
 * post-mutation) must produce exactly one admin list read. Access validation
 * reads (GET /api/v1/me/access) are counted separately and never removed.
 */

test.describe.configure({ mode: 'serial' });

const title = `FH13 banner ${Date.now()}`;
const fixtures = [0, 1, 2].map((index) => `${title} ${index + 1}`);
const [firstTitle, secondTitle, thirdTitle] = fixtures;
let cookie = '';

const counts = {
  listStarted: 0,
  listCompleted: 0,
  listPending: 0,
  accessStarted: 0,
  accessCompleted: 0,
  accessPending: 0,
};

function resetCounts(): void {
  counts.listStarted = 0;
  counts.listCompleted = 0;
  counts.listPending = 0;
  counts.accessStarted = 0;
  counts.accessCompleted = 0;
  counts.accessPending = 0;
}

async function installRequestObservers(page: Page): Promise<void> {
  await page.route('**/api/v1/banners**', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const isAdminList =
      request.method() === 'GET' &&
      /^\/api\/v1\/banners\/?$/.test(url.pathname);
    if (!isAdminList) {
      await route.continue();
      return;
    }
    counts.listStarted += 1;
    counts.listPending += 1;
    try {
      const response = await route.fetch();
      await route.fulfill({ response });
      counts.listCompleted += 1;
    } finally {
      counts.listPending -= 1;
    }
  });
  await page.route('**/api/v1/me/access**', async (route) => {
    counts.accessStarted += 1;
    counts.accessPending += 1;
    try {
      const response = await route.fetch();
      await route.fulfill({ response });
      counts.accessCompleted += 1;
    } finally {
      counts.accessPending -= 1;
    }
  });
}

/** Waits until no observed request is in flight for a full stable window. */
async function settle(page: Page, windowMs = 700): Promise<void> {
  const deadline = Date.now() + 20_000;
  let lastStarted = -1;
  let stableSince = Date.now();
  while (Date.now() < deadline) {
    const started = counts.listStarted + counts.accessStarted;
    const pending = counts.listPending + counts.accessPending;
    if (started === lastStarted && pending === 0) {
      if (Date.now() - stableSince >= windowMs) return;
    } else {
      lastStarted = started;
      stableSince = Date.now();
    }
    await page.waitForTimeout(100);
  }
  throw new Error('Observed requests did not settle');
}

async function summaryTop(page: Page, summary: string): Promise<number> {
  const box = await page
    .getByText(summary, { exact: true })
    .first()
    .boundingBox();
  expect(box).not.toBeNull();
  return box!.y;
}

async function expectSavedOrder(page: Page): Promise<void> {
  const tops = await Promise.all(
    fixtures.map((item) => summaryTop(page, item)),
  );
  expect(tops[0]).toBeLessThan(tops[1]!);
  expect(tops[1]).toBeLessThan(tops[2]!);
}

test.beforeAll(async () => {
  cookie = await lecturerCookie();
  await deleteAllFixtureBanners(cookie);
  for (const fixture of fixtures) {
    await createFixtureBanner(cookie, fixture, false);
  }
});

test.afterAll(async () => {
  await deleteAllFixtureBanners(cookie);
});

test('initial load issues one admin banner list read', async ({ page }) => {
  await addLecturerSession(page);
  await installRequestObservers(page);
  resetCounts();
  await page.goto('/admin/banners');
  await expect(
    page.getByRole('heading', { name: 'Student Banners' }),
  ).toBeVisible();
  await expect(page.getByLabel('Headline')).toHaveCount(1);
  await settle(page);

  expect(counts.listStarted).toBe(1);
  expect(counts.listCompleted).toBe(1);
  // Authorization checks stay: they are counted separately from owner reads.
  expect(counts.accessStarted).toBeGreaterThanOrEqual(1);
  await expectSavedOrder(page);
  await expect(page.getByLabel('Headline')).toHaveValue(firstTitle);
  await expect(page.locator('button[aria-label="Collapse"]')).toHaveCount(1);
});

test('discard refreshes from the server with one admin list read', async ({
  page,
}) => {
  await addLecturerSession(page);
  await installRequestObservers(page);
  resetCounts();
  await page.goto('/admin/banners');
  const headline = page.getByLabel('Headline').first();
  await expect(headline).toHaveValue(firstTitle);
  await settle(page);
  // Expand a second banner so a reset-to-first hydration cannot pass as
  // preserved expansion.
  await page.locator('button[aria-label="Edit"]').first().click();
  await expect(page.locator('button[aria-label="Collapse"]')).toHaveCount(2);
  await headline.fill(`${firstTitle} edited`);
  await expect(
    page.getByRole('button', { name: 'Discard changes' }),
  ).toBeVisible();
  resetCounts();
  await page.getByRole('button', { name: 'Discard changes' }).click();
  await expect(headline).toHaveValue(firstTitle);
  await settle(page);
  expect(counts.listStarted).toBe(1);
  expect(counts.listCompleted).toBe(1);
  await expectSavedOrder(page);
  // Expansion is preserved by a discard refresh.
  await expect(page.locator('button[aria-label="Collapse"]')).toHaveCount(2);
});

test('retry recovers with one admin list read after a failed load', async ({
  page,
}) => {
  await addLecturerSession(page);
  await installRequestObservers(page);
  let failList = true;
  await page.route('**/api/v1/banners**', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const isAdminList =
      request.method() === 'GET' &&
      /^\/api\/v1\/banners\/?$/.test(url.pathname);
    if (!isAdminList || !failList) {
      await route.fallback();
      return;
    }
    counts.listStarted += 1;
    await route.fulfill({
      status: 500,
      contentType: 'application/problem+json',
      body: JSON.stringify({
        type: 'about:blank',
        title: 'Synthetic failure',
        status: 500,
      }),
    });
    counts.listCompleted += 1;
  });
  resetCounts();
  await page.goto('/admin/banners');
  await expect(page.getByText('Could not load banners')).toBeVisible({
    timeout: 15_000,
  });

  failList = false;
  resetCounts();
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByLabel('Headline')).toHaveValue(firstTitle);
  await settle(page);

  expect(counts.listStarted).toBe(1);
  expect(counts.listCompleted).toBe(1);
  expect(counts.accessStarted).toBeGreaterThanOrEqual(1);
  await expectSavedOrder(page);
});

test('deleting a banner refreshes once and keeps fresh ETags', async ({
  page,
}) => {
  await addLecturerSession(page);
  await installRequestObservers(page);
  resetCounts();
  await page.goto('/admin/banners');
  const firstHeadline = page.getByLabel('Headline').first();
  await expect(firstHeadline).toHaveValue(firstTitle);
  await settle(page);
  await page.locator('button[aria-label="Edit"]').first().click();
  await expect(page.locator('button[aria-label="Collapse"]')).toHaveCount(2);
  resetCounts();
  await page
    .getByRole('button', { name: 'Remove', exact: true })
    .last()
    .click();
  await expect(
    page.getByRole('dialog', { name: 'Delete this banner?' }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Delete banner' }).click();
  await expect(page.getByText(thirdTitle, { exact: true })).toHaveCount(0);
  await settle(page);

  expect(counts.listStarted).toBe(1);
  expect(counts.listCompleted).toBe(1);
  await expect(page.getByText(secondTitle, { exact: true })).toBeVisible();
  // Expansion survives the post-delete refresh (first and second expanded).
  await expect(page.locator('button[aria-label="Collapse"]')).toHaveCount(2);

  // Deletion compacts positions; a stale ETag would reject this save.
  await firstHeadline.fill(`${firstTitle} kept`);
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expect(page.getByText('Banner changes saved.')).toBeVisible();
});

test('saving an edited banner issues one admin list read', async ({ page }) => {
  await addLecturerSession(page);
  await installRequestObservers(page);
  resetCounts();
  await page.goto('/admin/banners');
  const headline = page.getByLabel('Headline').first();
  await expect(headline).toBeVisible();
  const currentTitle = await headline.inputValue();
  const savedTitle = `${currentTitle} saved`;
  await settle(page);
  await page.locator('button[aria-label="Edit"]').first().click();
  await expect(page.locator('button[aria-label="Collapse"]')).toHaveCount(2);
  await headline.fill(savedTitle);
  await expect(
    page.getByRole('button', { name: 'Save changes' }),
  ).toBeVisible();
  resetCounts();
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expect(page.getByText('Banner changes saved.')).toBeVisible();
  await settle(page);
  expect(counts.listStarted).toBe(1);
  expect(counts.listCompleted).toBe(1);
  // Authorization checks remain and are counted separately.
  expect(counts.accessStarted).toBeGreaterThanOrEqual(1);
  await expect(page.getByLabel('Headline').first()).toHaveValue(savedTitle);
  // The refreshed authoritative list keeps the first banner expanded.
  await expect(page.locator('button[aria-label="Collapse"]')).toHaveCount(1);
});
