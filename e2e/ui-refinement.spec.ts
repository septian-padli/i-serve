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
const ACTIVITY_PATH =
  '/app/learning/telephone-courtesy/reservation-call/activity';
const DISPLAY_NAME_FIELD = new RegExp(
  String.raw`^(?:display name|nama tampilan)(?: \((?:required|wajib diisi)\))?$`,
  'i',
);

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
  test('Student shell and focused practice disclose synthetic data and simulation', async ({
    page,
  }) => {
    await ensureStudent(page);
    await page.goto('/app');
    const syntheticNotice = page
      .getByRole('status')
      .filter({ hasText: 'Synthetic learning preview' });
    await expect(syntheticNotice).toBeVisible();
    await expect(syntheticNotice).toContainText('Synthetic data');

    await page.goto(ACTIVITY_PATH);
    await expect(
      page.getByText('Simulation: no audio recorded', { exact: true }),
    ).toBeVisible();
    await expect(
      page.getByText('Simulation: no audio recorded', { exact: true }),
    ).toHaveCount(1);
  });

  test('Settings preview accepts a valid display name without saving it in EN and ID', async ({
    page,
  }) => {
    await ensureStudent(page);
    await page.goto('/app/settings');
    const writes: string[] = [];
    page.on('request', (request) => {
      if (request.method() === 'GET') {
        return;
      }
      const { pathname } = new URL(request.url());
      if (pathname.startsWith('/api/')) {
        writes.push(`${request.method()} ${pathname}`);
      }
    });

    const liveName = page.locator('dl dd').first();
    await expect(liveName).toHaveText(STUDENT_NAME);
    const displayName = page.getByRole('textbox', {
      name: DISPLAY_NAME_FIELD,
    });
    await expect(displayName).toHaveValue(STUDENT_NAME);
    await displayName.fill('QA Preview Name');
    await page
      .getByRole('button', { name: 'Preview changes', exact: true })
      .click();
    await expect(page.getByText('Preview only', { exact: true })).toBeVisible();
    await expect(
      page.getByText(
        'Your display name was not saved. The live profile is unchanged.',
        { exact: true },
      ),
    ).toBeVisible();
    await expect(liveName).toHaveText(STUDENT_NAME);
    await expect(displayName).toHaveValue('QA Preview Name');

    await page
      .getByRole('link', { name: 'Bahasa Indonesia (ID)', exact: true })
      .click();
    await expect(page).toHaveURL(/\/app\/settings\?locale=id$/);
    await expect(page.locator('html')).toHaveAttribute('lang', 'id');
    const localizedName = page.locator('dl dd').first();
    await expect(localizedName).toHaveText(STUDENT_NAME);
    const localizedField = page.getByRole('textbox', {
      name: DISPLAY_NAME_FIELD,
    });
    await localizedField.fill('QA Pratinjau');
    await page
      .getByRole('button', { name: 'Pratinjau perubahan', exact: true })
      .click();
    await expect(
      page.getByText('Hanya pratinjau', { exact: true }),
    ).toBeVisible();
    await expect(
      page.getByText(
        'Nama tampilan tidak disimpan. Profil aktif tidak berubah.',
        { exact: true },
      ),
    ).toBeVisible();
    await expect(localizedName).toHaveText(STUDENT_NAME);
    await expect(localizedField).toHaveValue('QA Pratinjau');
    expect(writes).toEqual([]);
  });

  test('Practice finish and exit dialogs focus Cancel and Enter does not finish', async ({
    page,
  }) => {
    await ensureStudent(page);
    await page.goto(ACTIVITY_PATH);
    await page
      .getByRole('button', { name: 'Start 5-question Activity', exact: true })
      .click();
    const finishEarly = page.getByRole('button', {
      name: 'End session early',
      exact: true,
    });
    await finishEarly.click();
    const finishDialog = page.getByRole('dialog');
    await expect(
      finishDialog.getByRole('heading', {
        name: 'End AI Activity before all 5 answers?',
        exact: true,
      }),
    ).toBeVisible();
    await expect(
      finishDialog.getByRole('button', {
        name: 'Keep practicing',
        exact: true,
      }),
    ).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(finishDialog).toBeHidden();
    await expect(
      page.getByText('Activity ended early (manual finish)', { exact: true }),
    ).toHaveCount(0);
    await expect(finishEarly).toBeVisible();
    await expect(
      page.getByRole('button', { name: 'Record answer', exact: true }),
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
      page.getByRole('button', { name: 'Record answer', exact: true }),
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
