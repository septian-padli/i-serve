import { expect, test, type Page } from '@playwright/test';

const EN_HERO = 'Speaking practice for restaurant and food service English';
const ID_HERO =
  'Latihan berbicara bahasa Inggris untuk layanan restoran dan F&B';

export async function switchToIndonesian(page: Page): Promise<void> {
  await page.goto('/?locale=id');
  await expect(
    page.getByRole('link', { name: 'Bahasa Indonesia', exact: true }),
  ).toBeVisible();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(ID_HERO);
}

test.describe('public landing and infrastructure health', () => {
  test('renders the real scope with Student and Lecturer entry points', async ({
    page,
  }) => {
    await page.goto('/');

    await expect(page.getByRole('heading', { level: 1 })).toHaveText(EN_HERO);
    await expect(
      page.getByRole('link', { name: 'Register as Student', exact: true }),
    ).toHaveAttribute('href', /\/register/);
    await expect(
      page.getByRole('link', { name: 'Sign in', exact: true }),
    ).toHaveAttribute('href', /\/login/);
    await expect(page.locator('main')).toBeVisible();
  });

  test('switches interface copy to Indonesian without changing routes', async ({
    page,
  }) => {
    await switchToIndonesian(page);

    await expect(
      page.getByRole('link', { name: 'Masuk', exact: true }),
    ).toHaveAttribute('href', /\/login/);
    await expect(
      page.getByRole('link', { name: 'Daftar sebagai Mahasiswa', exact: true }),
    ).toHaveAttribute('href', /\/register/);
  });

  test('serves canonical liveness and ready payloads', async ({ request }) => {
    const liveness = await request.get('/api/health');
    expect(liveness.status()).toBe(200);
    expect(liveness.headers()['cache-control']).toBe('no-store');
    expect(await liveness.json()).toEqual({ status: 'ok' });

    const ready = await request.get('/api/health/ready');
    expect(ready.status()).toBe(200);
    expect(ready.headers()['cache-control']).toBe('no-store');
    expect(await ready.json()).toEqual({ status: 'ok' });
  });
});
