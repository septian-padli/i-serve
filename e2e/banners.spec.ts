import { expect, test } from '@playwright/test';
import { registerStudent, uniqueStudentEmail } from './support/auth';
import {
  addLecturerSession,
  createFixtureBanner,
  deleteAllFixtureBanners,
  deleteFixtureBanner,
  deleteFixtureBannerByCurrentState,
  e2eBaseUrl,
  lecturerCookie,
  listFixtureBanners,
  uploadFixtureBannerImage,
} from './support/banners';

test.describe.configure({ mode: 'serial' });

const title = `E2E banner ${Date.now()}`;

test.beforeAll(async () => {
  const cookie = await lecturerCookie();
  await deleteAllFixtureBanners(cookie);
});

test.afterAll(async () => {
  const cookie = await lecturerCookie();
  await deleteAllFixtureBanners(cookie);
});

test('Lecturer creates, edits, activates, uploads and deletes a banner', async ({
  page,
}) => {
  await addLecturerSession(page);
  await page.goto('/admin/banners');

  await expect(
    page.getByRole('heading', { name: 'Student Banners' }),
  ).toBeVisible();

  await page.getByRole('button', { name: 'Add banner' }).first().click();
  await expect(page.getByLabel('Headline')).toBeVisible();

  await page.getByLabel('Headline').fill(title);
  await page.getByLabel('Short summary').fill('Created by the E2E suite.');

  const activeSwitch = page
    .getByRole('switch', { name: 'Show on student dashboard' })
    .last();
  await activeSwitch.check();

  await page.getByRole('button', { name: 'Save changes' }).click();
  await expect(page.getByText('Banner changes saved.')).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Save changes' }),
  ).toBeDisabled();

  const cookie = await lecturerCookie();
  const created = (await listFixtureBanners(cookie)).find(
    (banner) => banner.locales.en.title === title,
  );
  expect(created?.isActive).toBe(true);

  await page
    .locator('input[type="file"]')
    .last()
    .setInputFiles('tests/fixtures/banners/banner-4x1.png');
  await expect(
    page.getByRole('dialog', { name: 'Adjust 4:1 banner crop' }),
  ).toBeVisible();
  await expect(
    page.locator('.ReactCrop__crop-selection').first(),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Apply crop' }).click();

  await expect
    .poll(
      async () => {
        const banners = await listFixtureBanners(cookie);
        return banners.find((banner) => banner.id === created?.id)?.image
          ?.contentType;
      },
      { timeout: 15_000 },
    )
    .toBe('image/webp');
  const uploaded = (await listFixtureBanners(cookie)).find(
    (banner) => banner.id === created?.id,
  );
  expect(uploaded?.image?.url).toContain('/mock-content');

  await page.reload();
  await expect(page.getByLabel('Headline')).toHaveValue(title);

  await page
    .getByRole('switch', { name: 'Show on student dashboard' })
    .last()
    .uncheck();
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expect(page.getByText('Banner changes saved.')).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Save changes' }),
  ).toBeDisabled();

  await page
    .getByRole('button', { name: 'Remove', exact: true })
    .last()
    .click();
  await expect(
    page.getByRole('dialog', { name: 'Delete this banner?' }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Delete banner' }).click();
  await expect
    .poll(async () => (await listFixtureBanners(cookie)).length)
    .toBe(0);
});

test('Student dashboard shows only active banners and hides the empty carousel', async ({
  page,
}) => {
  const cookie = await lecturerCookie();
  const activeTitle = `${title} active`;
  const hiddenTitle = `${title} hidden`;
  const active = await createFixtureBanner(cookie, activeTitle, true);
  const hidden = await createFixtureBanner(cookie, hiddenTitle, false);
  await uploadFixtureBannerImage(cookie, active.id, active.etag);

  await registerStudent(page, 'QA Banner Student', uniqueStudentEmail());
  await expect(page).toHaveURL(/\/app(\?|$)/);
  await expect(page.getByText(activeTitle).first()).toBeVisible();
  await expect(page.getByText(hiddenTitle)).toHaveCount(0);

  const artwork = page
    .getByRole('region', { name: 'Featured learning banners' })
    .locator('img[src*="/mock-content"]')
    .first();
  await expect(artwork).toBeVisible();
  const artworkSrc = await artwork.getAttribute('src');
  expect(artworkSrc).toBeTruthy();
  const artworkResponse = await page.request.get(artworkSrc!);
  expect(artworkResponse.ok()).toBe(true);

  await deleteFixtureBannerByCurrentState(cookie, active.id);
  await deleteFixtureBannerByCurrentState(cookie, hidden.id);
  await page.reload();
  await expect(
    page.getByRole('region', { name: 'Featured learning banners' }),
  ).toHaveCount(0);
});

test('the Add action stops at five banners', async ({ page }) => {
  const cookie = await lecturerCookie();
  for (let index = 0; index < 5; index += 1) {
    await createFixtureBanner(cookie, `${title} ${index}`, false);
  }

  await addLecturerSession(page);
  await page.goto('/admin/banners');

  await expect(page.getByText('You can show up to 5 banners.')).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Add banner' }).first(),
  ).toBeDisabled();

  await deleteAllFixtureBanners(cookie);
});

test('Lecturer reorders banners and reloads the saved order', async ({
  page,
}) => {
  const cookie = await lecturerCookie();
  const firstTitle = `${title} reorder A`;
  const secondTitle = `${title} reorder B`;
  await createFixtureBanner(cookie, firstTitle, false);
  await createFixtureBanner(cookie, secondTitle, false);

  await addLecturerSession(page);
  await page.goto('/admin/banners');
  await expect(page.getByText(firstTitle, { exact: true })).toBeVisible();
  await expect(page.getByText(secondTitle, { exact: true })).toBeVisible();

  await page
    .getByRole('button', { name: 'Move banner down', exact: true })
    .first()
    .click();
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expect(page.getByText('Banner changes saved.')).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Save changes' }),
  ).toBeDisabled();

  const ordered = await listFixtureBanners(cookie);
  expect(ordered.map((banner) => banner.locales.en.title)).toEqual([
    secondTitle,
    firstTitle,
  ]);
  await deleteAllFixtureBanners(cookie);
});

test('the banner image endpoint rejects a non-4:1 image', async () => {
  const cookie = await lecturerCookie();
  const created = await createFixtureBanner(cookie, `${title} invalid`, false);
  const response = await fetch(
    `${e2eBaseUrl()}/api/v1/banners/${created.id}/image`,
    {
      method: 'PUT',
      headers: {
        origin: e2eBaseUrl(),
        cookie,
        'content-type': 'image/png',
        'if-match': created.etag,
      },
      body: new Uint8Array(
        await Bun.file('tests/fixtures/banners/banner-16x9.png').arrayBuffer(),
      ),
    },
  );
  expect(response.status).toBe(422);
  await deleteFixtureBanner(cookie, created.id, created.etag);
});
