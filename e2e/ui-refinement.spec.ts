import { expect, test, type Page } from '@playwright/test';
import {
  LECTURER_EMAIL,
  LECTURER_PASSWORD,
  requireEnv,
} from './support/accounts';
import { registerStudent, signIn, uniqueStudentEmail } from './support/auth';

interface StoredCookie {
  name: string;
  value: string;
  domain: string;
  path: string;
  expires: number;
  httpOnly: boolean;
  secure: boolean;
  sameSite: 'Strict' | 'Lax' | 'None';
}

interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

const STUDENT_NAME = 'QA Refinement Student';
const DISPLAY_NAME_FIELD = 'Display name';
const ACTIVITY_PATH =
  '/app/learning/telephone-courtesy/reservation-call/activity';
let studentCookies: StoredCookie[] = [];
let lecturerCookies: StoredCookie[] = [];

async function ensureStudent(page: Page): Promise<void> {
  if (studentCookies.length === 0) {
    await registerStudent(page, STUDENT_NAME, uniqueStudentEmail());
    studentCookies = (await page.context().storageState()).cookies;
    return;
  }
  await page.context().addCookies(studentCookies);
}

async function ensureLecturer(page: Page): Promise<void> {
  if (lecturerCookies.length === 0) {
    await page.goto('/login');
    await signIn(
      page,
      requireEnv(LECTURER_EMAIL, 'BOOTSTRAP_LECTURER_EMAIL'),
      requireEnv(LECTURER_PASSWORD, 'BOOTSTRAP_LECTURER_PASSWORD'),
    );
    await expect(page).toHaveURL(/\/admin(\?|$)/);
    lecturerCookies = (await page.context().storageState()).cookies;
    return;
  }
  await page.context().addCookies(lecturerCookies);
}

function requireBox(box: Box | null, label: string): Box {
  if (!box) {
    throw new Error(`${label} did not render a measurable box`);
  }
  return box;
}

interface DialogScrollState {
  dialogScrolls: boolean;
  bodyScrolls: boolean;
}

function readDialogScrollState(element: Element): DialogScrollState {
  const scrollers = Array.from(
    element.querySelectorAll<HTMLElement>('*'),
  ).filter((node) => {
    const style = window.getComputedStyle(node);
    return (
      (style.overflowY === 'auto' || style.overflowY === 'scroll') &&
      node.scrollHeight > node.clientHeight + 1
    );
  });
  return {
    dialogScrolls: element.scrollHeight > element.clientHeight + 1,
    bodyScrolls: scrollers.length > 0,
  };
}

function scrollDialogBodyToEnd(element: Element): void {
  for (const node of Array.from(element.querySelectorAll<HTMLElement>('*'))) {
    const style = window.getComputedStyle(node);
    if (
      (style.overflowY === 'auto' || style.overflowY === 'scroll') &&
      node.scrollHeight > node.clientHeight + 1
    ) {
      node.scrollTop = node.scrollHeight;
    }
  }
}

test.describe.serial('UI refinement contracts', () => {
  test('Focused practice discloses simulation', async ({ page }) => {
    await ensureStudent(page);
    await page.goto(ACTIVITY_PATH);
    await expect(
      page.getByText('Simulation: no audio recorded', { exact: true }),
    ).toBeVisible();
    await expect(
      page.getByText('Simulation: no audio recorded', { exact: true }),
    ).toHaveCount(1);
  });

  test('Settings persists display name and language preference in EN and ID', async ({
    page,
  }) => {
    await ensureStudent(page);
    await page.goto('/app/settings');

    const liveName = page.locator('dl dd').first();
    await expect(liveName).toHaveText(STUDENT_NAME);
    const displayName = page.getByRole('textbox', {
      name: DISPLAY_NAME_FIELD,
    });
    await expect(displayName).toHaveValue(STUDENT_NAME);
    await displayName.fill('QA Updated Name');
    await page.getByRole('button', { name: 'Save name', exact: true }).click();
    await expect(
      page.getByText('Display name updated.', { exact: true }),
    ).toBeVisible();
    await expect(liveName).toHaveText('QA Updated Name');
    await expect(displayName).toHaveValue('QA Updated Name');

    await page
      .getByRole('button', { name: 'Bahasa Indonesia (ID)', exact: true })
      .click();
    await expect(page).toHaveURL(/\/app\/settings\?locale=id$/);
    await expect(page.locator('html')).toHaveAttribute('lang', 'id');
    const localizedName = page.locator('dl dd').first();
    await expect(localizedName).toHaveText('QA Updated Name');
    const localizedField = page.getByRole('textbox', {
      name: /Display name|Nama tampilan/,
    });
    await localizedField.fill(STUDENT_NAME);
    await page
      .getByRole('button', { name: 'Simpan nama', exact: true })
      .click();
    await expect(
      page.getByText('Nama tampilan diperbarui.', { exact: true }),
    ).toBeVisible();
    await expect(localizedName).toHaveText(STUDENT_NAME);

    await page
      .getByRole('button', { name: 'English (EN)', exact: true })
      .click();
    await expect(page).toHaveURL(/\/app\/settings\?locale=en$/);
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  });

  test('Appearance defaults to dark and persists the light choice', async ({
    page,
  }) => {
    await ensureStudent(page);
    await page.goto('/app');
    await expect(page.locator('[data-appearance="dark"]')).toHaveCount(1);
    expect(
      await page.evaluate(
        () => getComputedStyle(document.body).backgroundColor,
      ),
    ).toBe('rgb(22, 16, 31)');
    await page.goto('/app/settings');
    await page
      .locator('input[type=radio][value="light"]')
      .check({ force: true });
    await expect(page.locator('[data-appearance="light"]')).toHaveCount(1);
    await expect(page.getByText(/Appearance saved/i)).toBeVisible();
    await page.reload();
    await expect(page.locator('[data-appearance="light"]')).toHaveCount(1);
    const origin = new URL(page.url()).origin;
    const publicContext = await page.context().browser()!.newContext();
    const publicPage = await publicContext.newPage();
    await publicPage.goto(`${origin}/login`);
    await expect(publicPage.locator('[data-appearance]')).toHaveCount(0);
    expect(
      await publicPage.evaluate(
        () => getComputedStyle(document.body).backgroundColor,
      ),
    ).toBe('rgb(250, 244, 233)');
    await publicContext.close();
    await page.goto('/app/settings');
    await page
      .locator('input[type=radio][value="dark"]')
      .check({ force: true });
    await expect(page.locator('[data-appearance="dark"]')).toHaveCount(1);
  });

  test('Practice exit dialog focuses Stay and Enter does not leave', async ({
    page,
  }) => {
    await ensureStudent(page);
    await page.goto(ACTIVITY_PATH);
    await page
      .getByRole('button', { name: 'Start 5-question Activity', exact: true })
      .click();
    await expect(
      page.getByRole('button', { name: 'Simulate spoken answer', exact: true }),
    ).toBeVisible();

    await page
      .getByRole('button', { name: 'Exit practice', exact: true })
      .click();
    const exitDialog = page.getByRole('dialog');
    await expect(
      exitDialog.getByRole('heading', {
        name: 'Leave current practice session?',
        exact: true,
      }),
    ).toBeVisible();
    await expect(
      exitDialog.getByRole('button', {
        name: 'Stay in session',
        exact: true,
      }),
    ).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(exitDialog).toBeHidden();
    await expect(page).toHaveURL(/\/activity(\?|$)/);
    await expect(
      page.getByRole('button', { name: 'Simulate spoken answer', exact: true }),
    ).toBeVisible();
  });

  test('Lecturer rich-text dialogs keep typed input across backdrop clicks and close on Escape', async ({
    page,
  }) => {
    await ensureLecturer(page);
    await page.goto('/admin/learning/create');

    await page
      .getByRole('button', { name: 'Optional HTTPS link', exact: true })
      .click();
    const linkDialog = page.getByRole('dialog');
    await expect(
      linkDialog.getByRole('heading', {
        name: 'Optional HTTPS link',
        exact: true,
      }),
    ).toBeVisible();
    const linkInput = linkDialog.getByRole('textbox', {
      name: 'Optional HTTPS link',
      exact: true,
    });
    await linkInput.fill('https://example.org/kept');
    // Real pointer click on the top-layer backdrop, outside the dialog box.
    await page.mouse.click(4, 4);
    await expect(linkDialog).toBeVisible();
    await expect(linkInput).toHaveValue('https://example.org/kept');
    await page.keyboard.press('Escape');
    await expect(linkDialog).toBeHidden();

    await page
      .getByRole('button', { name: 'Image placeholder', exact: true })
      .click();
    const imageDialog = page.getByRole('dialog');
    const altField = imageDialog.getByRole('textbox', {
      name: /alternative text/i,
    });
    const captionField = imageDialog.getByRole('textbox', {
      name: /caption or title/i,
    });
    await altField.fill('Synthetic image description');
    await captionField.fill('Synthetic caption');
    // Real pointer click on the top-layer backdrop, outside the dialog box.
    await page.mouse.click(4, 4);
    await expect(imageDialog).toBeVisible();
    await expect(altField).toHaveValue('Synthetic image description');
    await expect(captionField).toHaveValue('Synthetic caption');
    await page.keyboard.press('Escape');
    await expect(imageDialog).toBeHidden();
  });

  test('Lecturer image dialog keeps its footer reachable at 320x568 and 390x844', async ({
    page,
  }) => {
    await ensureLecturer(page);
    const viewports = [
      { width: 320, height: 568 },
      { width: 390, height: 844 },
    ];
    for (const { width, height } of viewports) {
      await page.setViewportSize({ width, height });
      await page.goto('/admin/learning/create');
      await page
        .getByRole('button', { name: 'Image placeholder', exact: true })
        .click();
      const dialog = page.getByRole('dialog');
      await expect(dialog).toBeVisible();

      const dialogBox = requireBox(await dialog.boundingBox(), 'Dialog');
      expect(dialogBox.x).toBeGreaterThanOrEqual(0);
      expect(dialogBox.y).toBeGreaterThanOrEqual(0);
      expect(dialogBox.x + dialogBox.width).toBeLessThanOrEqual(width + 1);
      expect(dialogBox.y + dialogBox.height).toBeLessThanOrEqual(height + 1);

      const scrollState = await dialog.evaluate(readDialogScrollState);
      expect(scrollState.dialogScrolls).toBe(false);

      const insert = dialog.getByRole('button', {
        name: 'Insert',
        exact: true,
      });
      await expect(insert).toBeVisible();
      const footerBox = requireBox(await insert.boundingBox(), 'Dialog footer');
      expect(footerBox.x).toBeGreaterThanOrEqual(0);
      expect(footerBox.y).toBeGreaterThanOrEqual(0);
      expect(footerBox.x + footerBox.width).toBeLessThanOrEqual(width + 1);
      expect(footerBox.y + footerBox.height).toBeLessThanOrEqual(height + 1);

      if (scrollState.bodyScrolls) {
        await dialog.evaluate(scrollDialogBodyToEnd);
        await expect(insert).toBeVisible();
        const scrolledFooterBox = requireBox(
          await insert.boundingBox(),
          'Dialog footer after scrolling',
        );
        expect(scrolledFooterBox.y).toBeGreaterThanOrEqual(0);
        expect(
          scrolledFooterBox.y + scrolledFooterBox.height,
        ).toBeLessThanOrEqual(height + 1);
      } else {
        await expect(
          dialog.getByRole('textbox', { name: /asset uuid/i }),
        ).toBeVisible();
        await expect(
          dialog.getByRole('textbox', { name: /alternative text/i }),
        ).toBeVisible();
        await expect(
          dialog.getByRole('textbox', { name: /caption or title/i }),
        ).toBeVisible();
      }

      await page.keyboard.press('Escape');
      await expect(dialog).toBeHidden();
    }
  });
});
