import { expect, test, type Page } from '@playwright/test';
import {
  LECTURER_EMAIL,
  LECTURER_PASSWORD,
  requireEnv,
} from './support/accounts';
import { signIn } from './support/auth';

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

let lecturerCookies: StoredCookie[] = [];

function requireLecturerCookies(): StoredCookie[] {
  if (lecturerCookies.length === 0) {
    throw new Error('Lecturer cookies were not captured by sign-in');
  }
  return lecturerCookies;
}

async function signInAsLecturer(page: Page): Promise<void> {
  await page.goto('/login');
  await signIn(
    page,
    requireEnv(LECTURER_EMAIL, 'BOOTSTRAP_LECTURER_EMAIL'),
    requireEnv(LECTURER_PASSWORD, 'BOOTSTRAP_LECTURER_PASSWORD'),
  );
  await expect(page).toHaveURL(/\/admin(\?|$)/);
}

test.describe.serial('Lecturer content and configuration journeys', () => {
  test('creates a draft unit, blocks publication until material exists, then publishes it', async ({
    page,
  }) => {
    await signInAsLecturer(page);
    lecturerCookies = (await page.context().storageState()).cookies;
    const slug = `qa-unit-${Date.now().toString(36)}`;
    await page.goto('/admin/learning/create');
    await page.getByRole('textbox', { name: 'Unit title' }).fill('QA Unit');
    await page.getByRole('textbox', { name: 'Unit slug' }).fill(slug);
    await page.getByRole('button', { name: 'Add objective' }).click();
    await page
      .getByRole('textbox', { name: 'Enter an objective statement...' })
      .fill('Handle guest requests politely.');
    await page.getByRole('button', { name: 'Create draft' }).click();
    await expect(page).toHaveURL(
      new RegExp(`/admin/learning/${slug}(\\?locale=en)?$`),
    );
    await expect(
      page.getByRole('heading', { level: 1, name: 'QA Unit' }),
    ).toBeVisible();
    await expect(
      page.getByText('Blocked by readiness requirements', { exact: true }),
    ).toBeVisible();
    await expect(
      page.getByText(
        'Add learning material content before publishing this unit.',
        {
          exact: true,
        },
      ),
    ).toBeVisible();
    await expect(
      page.getByRole('button', { name: 'Publish (synthetic)' }),
    ).toBeDisabled();

    const editor = page.locator('[contenteditable="true"]').first();
    await editor.fill('Synthetic unit material typed during the QA journey.');
    await editor.press('ControlOrMeta+a');
    await page.getByRole('button', { name: 'Bold' }).click();
    await page.getByRole('button', { name: 'Save draft' }).click();
    await expect(
      page.getByText('Saved to in-memory prototype state.', { exact: true }),
    ).toBeVisible();
    await expect(
      page.getByRole('button', { name: 'Publish (synthetic)' }),
    ).toBeEnabled();
    await page.getByRole('button', { name: 'Publish (synthetic)' }).click();
    await page
      .getByRole('dialog')
      .getByRole('button', { name: 'Confirm' })
      .click();
    await expect(
      page.getByText('Synthetic status updated.', { exact: true }),
    ).toBeVisible();
    await expect(
      page.getByText('Locked outside draft state', { exact: true }),
    ).toBeVisible();
    await expect(
      page.getByText('Published', { exact: true }).first(),
    ).toBeVisible();
  });

  test('creates and deletes another draft unit through the real form', async ({
    page,
  }) => {
    await page.context().addCookies(requireLecturerCookies());
    const slug = `qa-delete-${Date.now().toString(36)}`;
    await page.goto('/admin/learning/create');
    await page
      .getByRole('textbox', { name: 'Unit title' })
      .fill('QA Delete Unit');
    await page.getByRole('textbox', { name: 'Unit slug' }).fill(slug);
    await page.getByRole('button', { name: 'Create draft' }).click();
    await expect(page).toHaveURL(
      new RegExp(`/admin/learning/${slug}(\\?locale=en)?$`),
    );
    await page.getByRole('button', { name: 'Delete draft' }).click();
    await page
      .getByRole('dialog')
      .getByRole('button', { name: 'Confirm' })
      .click();
    await expect(page).toHaveURL(/\/admin\/learning(\?|$)/);
    await expect(page.getByText('QA Delete Unit', { exact: true })).toHaveCount(
      0,
    );
  });

  test('configures a scenario: five distinct questions, vocab, conversation and publication readiness', async ({
    page,
  }) => {
    await page.context().addCookies(requireLecturerCookies());
    const slug = `qa-scenario-${Date.now().toString(36)}`;
    await page.goto('/admin/learning/telephone-courtesy/scenarios/create');
    await page
      .getByRole('textbox', { name: 'Scenario title' })
      .fill('QA Scenario');
    await page.getByRole('textbox', { name: 'Scenario slug' }).fill(slug);
    await page
      .getByRole('textbox', { name: 'Scenario context' })
      .fill('Synthetic scenario context for the QA configuration journey.');
    await page.getByRole('button', { name: 'Create draft' }).click();
    await expect(page).toHaveURL(
      new RegExp(
        `/admin/learning/telephone-courtesy/scenarios/${slug}(\\?locale=en)?$`,
      ),
    );

    const activitySwitch = page.getByRole('switch', { name: 'AI Activity' });
    await activitySwitch.click();
    await expect(
      page.getByText(
        'At least 5 distinct eligible questions are required before enabling AI Activity.',
        { exact: true },
      ),
    ).toBeVisible();
    await expect(activitySwitch).not.toBeChecked();

    await page.getByRole('tab', { name: 'AI Activity' }).click();
    for (let index = 1; index <= 5; index += 1) {
      await page
        .locator('#act-new-question')
        .fill(`QA bank question ${index} about hospitality service.`);
      await page
        .locator('#act-new-ref-answer')
        .fill(`QA reference answer ${index}`);
      await page
        .locator('#act-new-points')
        .fill(`point ${index}a\npoint ${index}b`);
      await page.getByRole('button', { name: 'Add question to bank' }).click();
    }
    await expect(
      page.getByText('5 / 5', { exact: true }).first(),
    ).toBeVisible();

    await page.getByRole('tab', { name: 'Vocab Focus' }).click();
    await page.locator('#vocab-new-text').fill('complimentary appetizer');
    await page.getByRole('button', { name: 'Add to vocabulary pool' }).click();
    const vocabValues = await page
      .locator('main input')
      .evaluateAll((inputs) =>
        inputs.map((input) =>
          input instanceof HTMLInputElement ? input.value : '',
        ),
      );
    expect(vocabValues).toContain('complimentary appetizer');

    await page.getByRole('tab', { name: 'AI Conversation' }).click();
    await page
      .getByRole('textbox', { name: 'Virtual Guest label' })
      .fill('Virtual Guest (QA)');
    await page
      .getByRole('textbox', { name: 'Guest brief' })
      .fill('Synthetic guest brief for the QA journey.');
    await page
      .getByRole('textbox', { name: 'Communicative meaning and purpose' })
      .fill('Confirm a reservation and clarify guest needs.');
    await page.getByRole('button', { name: 'Save draft' }).click();
    await expect(
      page.getByText('Saved to in-memory prototype state.', { exact: true }),
    ).toBeVisible();

    await page.getByRole('tab', { name: 'Overview and availability' }).click();
    await activitySwitch.click();
    await expect(activitySwitch).toBeChecked();
    await page.getByRole('switch', { name: 'Vocab Focus' }).click();
    await expect(
      page.getByRole('switch', { name: 'Vocab Focus' }),
    ).toBeChecked();
    await page.getByRole('switch', { name: 'AI Conversation' }).click();
    await expect(
      page.getByRole('switch', { name: 'AI Conversation' }),
    ).toBeChecked();
    await expect(
      page
        .getByText('Ready for synthetic publication', { exact: true })
        .first(),
    ).toBeVisible();
    await expect(
      page.getByRole('button', { name: 'Publish (synthetic)' }),
    ).toBeEnabled();
    await page.getByRole('button', { name: 'Publish (synthetic)' }).click();
    await page
      .getByRole('dialog')
      .getByRole('button', { name: 'Confirm' })
      .click();
    await expect(
      page.getByText('Synthetic status updated.', { exact: true }),
    ).toBeVisible();
    await expect(
      page.getByText('Locked outside draft state', { exact: true }),
    ).toBeVisible();
  });

  test('Lecturer result views keep zero, pending and failed outcomes distinct', async ({
    page,
  }) => {
    await page.context().addCookies(requireLecturerCookies());
    await page.goto('/admin/results/sess-demo-zero');
    await expect(
      page.getByRole('heading', {
        level: 1,
        name: 'Telephone Courtesy: Taking a Reservation by Phone',
      }),
    ).toBeVisible();
    await expect(page.getByText('Final score', { exact: true })).toBeVisible();
    await expect(page.getByText('0', { exact: true }).first()).toBeVisible();

    await page.goto('/admin/results/sess-demo-pending');
    await expect(
      page.getByText('No score recorded', { exact: true }),
    ).toBeVisible();
    await expect(
      page.getByText(
        'Numeric score is null because the session is pending, withheld, failed, or cancelled.',
        { exact: true },
      ),
    ).toBeVisible();

    await page.goto('/admin/results/sess-demo-failed');
    await expect(
      page.getByText('No score recorded', { exact: true }),
    ).toBeVisible();
    await expect(
      page.getByText('Failed', { exact: true }).first(),
    ).toBeVisible();

    await page.goto('/admin/results');
    await expect(
      page.getByText(
        'Counts reflect matching synthetic sessions only. Failed, cancelled, pending, and withheld attempts stay distinct from zero scores.',
        { exact: true },
      ),
    ).toBeVisible();
  });

  test('invitation, CSV export, recovery and password controls are honestly unavailable', async ({
    page,
  }) => {
    await page.context().addCookies(requireLecturerCookies());
    await page.goto('/admin/users');
    await expect(
      page.getByText('Lecturer invitations unavailable (O-09)', {
        exact: true,
      }),
    ).toBeVisible();
    await expect(
      page.getByRole('button', { name: 'Send invitation (unavailable)' }),
    ).toBeDisabled();

    await page.goto('/admin/results');
    const exportButton = page.getByRole('button', {
      name: 'Export CSV (unavailable)',
    });
    await expect(exportButton).toBeDisabled();
    await expect(
      page.getByText('Research CSV export (FR-607 / O-08)', { exact: true }),
    ).toBeVisible();
    await expect(
      page.getByText(
        'Export column definitions, consent rules, and backend export endpoints remain open. No synthetic or fabricated CSV file is downloaded.',
        { exact: true },
      ),
    ).toBeVisible();

    await page.goto('/admin/settings');
    await expect(
      page.getByText('Profile and password updates (unavailable)', {
        exact: true,
      }),
    ).toBeVisible();
    await expect(
      page.getByRole('button', { name: 'Save profile (unavailable)' }),
    ).toBeDisabled();
    await expect(
      page.getByRole('button', { name: 'Update password (unavailable)' }),
    ).toBeDisabled();
    await expect(
      page.getByText(
        'Your authenticated session is real, while profile/password mutation endpoints remain gated.',
        { exact: false },
      ),
    ).toBeVisible();
  });

  test('invalid Lecturer slugs render honest not-found states', async ({
    page,
  }) => {
    await page.context().addCookies(requireLecturerCookies());
    const cases: Array<{ path: string; text: string }> = [
      { path: '/admin/learning/unit-missing', text: 'Unit not found' },
      {
        path: '/admin/learning/telephone-courtesy/scenarios/scenario-missing',
        text: 'Scenario not found in this unit',
      },
      { path: '/admin/users/user-missing', text: 'User not found' },
      {
        path: '/admin/results/session-missing',
        text: 'Session result not found',
      },
    ];
    for (const item of cases) {
      await page.goto(item.path);
      await expect(page.getByText(item.text, { exact: true })).toBeVisible();
      await expect(page.locator('main')).toHaveCount(1);
    }
  });
});
