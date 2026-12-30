import { expect, test, type Page } from '@playwright/test';
import {
  LECTURER_EMAIL,
  LECTURER_PASSWORD,
  requireEnv,
} from './support/accounts';
import { signIn } from './support/auth';
import { readBrowserFixtures } from './support/browser-fixtures';
import { bindDraftE2eAiBundle, withE2eDatabase } from './support/seed-practice';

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

function vocabReferenceRow(page: Page, text: string) {
  return page.getByRole('row').filter({ hasText: text }).first();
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
  test('creates a draft unit, blocks publication until objective exists, then publishes it', async ({
    page,
  }) => {
    await signInAsLecturer(page);
    lecturerCookies = (await page.context().storageState()).cookies;
    const slug = `qa-unit-${Date.now().toString(36)}`;
    await page.goto('/admin/learning/create');
    await page.getByRole('textbox', { name: 'Unit title' }).fill('QA Unit');
    await page.getByRole('textbox', { name: 'Unit slug' }).fill(slug);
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
      page.getByText('At least one unit objective is required', {
        exact: true,
      }),
    ).toBeVisible();
    await expect(page.getByRole('button', { name: 'Publish' })).toBeDisabled();

    await page
      .getByRole('textbox', { name: 'Enter an objective statement...' })
      .fill('Handle guest requests politely.');
    await page.getByRole('button', { name: 'Add objective' }).click();

    const materialsToggle = page.getByRole('button', {
      name: 'Learning materials',
    });
    if ((await materialsToggle.getAttribute('aria-expanded')) === 'false') {
      await materialsToggle.click();
    }

    const editor = page.locator('[contenteditable="true"]').first();
    await editor.fill('Synthetic unit material typed during the QA journey.');
    await editor.press('ControlOrMeta+a');
    await page.getByRole('button', { name: 'Bold' }).click();
    await page.getByRole('button', { name: 'Save draft' }).click();
    await expect(
      page.getByText('Changes saved.', { exact: true }),
    ).toBeVisible();
    await expect(page.getByRole('button', { name: 'Publish' })).toBeEnabled();
    await page.getByRole('button', { name: 'Publish' }).click();
    await page
      .getByRole('dialog')
      .getByRole('button', { name: 'Confirm' })
      .click();
    await expect(
      page.getByText('Status updated.', { exact: true }).first(),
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
    test.setTimeout(180_000);
    page.setDefaultTimeout(15_000);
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
    await page
      .getByRole('textbox', { name: 'Enter a scenario objective...' })
      .fill('Confirm reservation details politely.');
    await page.getByRole('button', { name: 'Add objective' }).click();
    await page.getByRole('button', { name: 'Create draft' }).click();
    await expect(page).toHaveURL(
      new RegExp(
        `/admin/learning/telephone-courtesy/scenarios/${slug}(\\?locale=en)?$`,
      ),
    );

    const activitySwitch = page.getByRole('switch', {
      name: 'Catch the Point',
    });
    await expect(activitySwitch).toBeDisabled();
    await expect(activitySwitch).not.toBeChecked();

    await page.getByRole('tab', { name: /Catch the Point/ }).click();
    const categories = [
      'True/False',
      'Short Answer',
      'Sentence Completion',
      'Case Study',
      'Case Study',
    ] as const;
    for (let index = 1; index <= 5; index += 1) {
      await page
        .locator('#act-new-question')
        .fill(`QA bank question ${index} about hospitality service.`);
      await page.locator('#act-new-category').click();
      await page
        .getByRole('option', { name: categories[index - 1], exact: true })
        .click();
      await page
        .locator('#act-new-ref-answer')
        .fill(`QA reference answer ${index}`);
      await page
        .locator('#act-new-points')
        .fill(`point ${index}a\npoint ${index}b`);
      await page.getByRole('button', { name: 'Add question to bank' }).click();
      await expect(
        page.getByText(new RegExp(`#${index} \\(pos ${index}\\)`)).first(),
      ).toBeVisible();
    }
    await withE2eDatabase((db) =>
      bindDraftE2eAiBundle(db, 'telephone-courtesy', slug, 'activity'),
    );
    await page.reload();
    await page.getByRole('tab', { name: /Catch the Point/ }).click();
    await expect(page.getByText(/#1 \(pos 1\)/).first()).toBeVisible();
    const generateAll = page.getByRole('button', {
      name: 'Generate All TTS',
    });
    await expect(generateAll).toBeDisabled();
    for (let remaining = 5; remaining > 0; remaining -= 1) {
      const generate = page
        .getByRole('button', { name: 'Generate Audio' })
        .first();
      await expect(generate).toBeEnabled();
      await generate.click();
      await expect(
        page.getByRole('button', { name: 'Generate Audio' }),
      ).toHaveCount(remaining - 1);
    }

    await page.getByRole('button', { name: 'Approve All Audio' }).click();
    await page
      .getByRole('dialog')
      .getByRole('button', { name: 'Confirm' })
      .click();
    await expect(
      page
        .getByText('Generated: 0. Approved: 5. Skipped: 0. Failed: 0.', {
          exact: true,
        })
        .first(),
    ).toBeVisible();

    const actPublish = page
      .getByRole('tabpanel')
      .getByRole('button', { name: 'Publish' });
    await expect(actPublish).toBeEnabled();
    await actPublish.click();
    await expect(actPublish).toBeHidden();

    await page.getByRole('tab', { name: /Language Boost/ }).click();
    await page.locator('#vocab-new-text').fill('complimentary appetizer');
    await page.getByRole('button', { name: 'Add to vocabulary pool' }).click();
    await expect(
      vocabReferenceRow(page, 'complimentary appetizer').getByRole('button', {
        name: 'Generate TTS',
      }),
    ).toBeVisible();
    await page.locator('#vocab-settings-item-count').fill('1');
    await page.locator('#vocab-settings-minimum-score').fill('80');
    await page.locator('#vocab-settings-max-attempts').fill('2');
    await page.locator('#vocab-settings-audio-enabled').click();
    await page
      .getByRole('option', { name: 'Required and reviewed', exact: true })
      .click();
    await page.getByRole('button', { name: 'Save settings' }).click();
    await expect(
      page.getByText('Language Boost settings saved.', { exact: true }),
    ).toBeVisible();
    await withE2eDatabase((db) =>
      bindDraftE2eAiBundle(db, 'telephone-courtesy', slug, 'vocab_focus'),
    );
    await page.reload();
    await page.getByRole('tab', { name: /Language Boost/ }).click();
    await expect(page.locator('#vocab-settings-item-count')).toHaveValue('1');
    const vocabRow = vocabReferenceRow(page, 'complimentary appetizer');
    await vocabRow.getByRole('button', { name: 'Generate TTS' }).click();
    await expect(
      vocabRow.getByRole('button', { name: 'Approve Audio' }),
    ).toBeVisible({ timeout: 30_000 });
    await vocabRow.getByRole('button', { name: 'Approve Audio' }).click();
    await expect(
      vocabRow.getByRole('button', { name: 'Approve Audio' }),
    ).toBeHidden();
    const vocabPublish = page
      .getByRole('tabpanel')
      .getByRole('button', { name: 'Publish' });
    await expect(vocabPublish).toBeVisible();
    await vocabRow.getByRole('button', { name: 'Expand row' }).click();
    const vocabValues = await page
      .locator('main input')
      .evaluateAll((inputs) =>
        inputs.map((input) =>
          input instanceof HTMLInputElement ? input.value : '',
        ),
      );
    expect(vocabValues).toContain('complimentary appetizer');
    await expect(vocabPublish).toBeEnabled();
    await vocabPublish.click();
    await expect(vocabPublish).toBeHidden();

    await page.getByRole('tab', { name: /Meet the Guest/ }).click();
    await page
      .getByRole('textbox', { name: 'Virtual Guest label' })
      .fill('Virtual Guest (QA)');
    await page
      .getByRole('textbox', { name: 'Guest brief' })
      .fill('Synthetic guest brief for the QA journey.');
    await page
      .getByRole('textbox', { name: 'Communicative meaning and purpose' })
      .fill('Confirm a reservation and clarify guest needs.');
    await page.getByRole('textbox', { name: 'Fact key' }).fill('restaurant');
    await page
      .getByRole('textbox', { name: 'Value' })
      .fill('The Horizon Dining Room');
    await page.getByRole('button', { name: 'Add fact' }).click();
    const conversationSaved = page.waitForResponse(
      (response) =>
        response
          .url()
          .includes(
            `/api/v1/units/telephone-courtesy/scenarios/${slug}/activities/conversation`,
          ) &&
        response.request().method() === 'PUT' &&
        response.ok(),
    );
    await page
      .getByRole('tabpanel')
      .getByRole('button', { name: 'Save draft' })
      .click();
    await conversationSaved;
    await withE2eDatabase((db) =>
      bindDraftE2eAiBundle(db, 'telephone-courtesy', slug, 'conversation'),
    );
    await page.reload();
    await page.getByRole('tab', { name: /Meet the Guest/ }).click();
    const convPublish = page
      .getByRole('tabpanel')
      .getByRole('button', { name: 'Publish' });
    await expect(convPublish).toBeVisible();
    await expect(convPublish).toBeEnabled();
    await convPublish.click();
    await expect(convPublish).toBeHidden();

    await page.getByRole('tab', { name: 'Overview and availability' }).click();
    await expect(activitySwitch).toBeEnabled();
    await activitySwitch.click();
    await expect(activitySwitch).toBeChecked();
    await page.getByRole('switch', { name: 'Language Boost' }).click();
    await expect(
      page.getByRole('switch', { name: 'Language Boost' }),
    ).toBeChecked();
    await page.getByRole('switch', { name: 'Meet the Guest' }).click();
    await expect(
      page.getByRole('switch', { name: 'Meet the Guest' }),
    ).toBeChecked();
    await expect(
      page.getByText('Ready to publish', { exact: true }).first(),
    ).toBeVisible();
    await page.getByRole('button', { name: 'Publish' }).first().click();
    await page
      .getByRole('dialog')
      .getByRole('button', { name: 'Confirm' })
      .click();
    await expect(
      page.getByText('Status updated.', { exact: true }).first(),
    ).toBeVisible();
    await expect(
      page.getByText('Published', { exact: true }).first(),
    ).toBeVisible();
  });

  test('Lecturer result views keep created and pending outcomes distinct', async ({
    page,
  }) => {
    await page.context().addCookies(requireLecturerCookies());
    const fixtures = readBrowserFixtures();
    await page.goto(`/admin/results/${fixtures.conversationSessionSlug}`);
    await expect(
      page.getByRole('heading', {
        level: 1,
        name: 'Taking a Reservation by Phone',
      }),
    ).toBeVisible();
    await expect(
      page.getByText('No score recorded', { exact: true }).first(),
    ).toBeVisible();
    await expect(
      page.getByText('Finished', { exact: true }).first(),
    ).toBeVisible();

    await page.goto(`/admin/results/${fixtures.activitySessionSlug}`);
    await expect(
      page.getByRole('heading', {
        level: 1,
        name: 'Taking a Reservation by Phone',
      }),
    ).toBeVisible();
    await expect(
      page.getByText('No score recorded', { exact: true }).first(),
    ).toBeVisible();

    await page.goto('/admin/results');
    await expect(
      page.getByText(
        'Counts reflect matching sessions only. Failed, cancelled, pending, and withheld attempts stay distinct from zero scores.',
        { exact: true },
      ),
    ).toBeVisible();
  });

  test('invitation management remains available alongside implemented controls', async ({
    page,
  }) => {
    await page.context().addCookies(requireLecturerCookies());
    await page.goto('/admin/users');
    await expect(
      page.getByText('Lecturer invitations', {
        exact: true,
      }),
    ).toBeVisible();
    await expect(
      page.getByRole('button', { name: 'Send invitation' }),
    ).toBeEnabled();

    await page.goto('/admin/results');
    const exportButton = page.getByRole('button', {
      name: 'Export Data',
    });
    await expect(exportButton).toBeEnabled();

    await page.goto('/admin/settings');
    await expect(
      page.getByRole('heading', { name: 'Profile and password' }),
    ).toBeVisible();
    await expect(
      page.getByRole('button', { name: 'Save profile' }),
    ).toBeEnabled();
    const changePasswordButton = page.getByRole('button', {
      name: 'Change password',
    });
    await expect(changePasswordButton).toBeEnabled();
    await changePasswordButton.click();
    await expect(
      page.getByRole('dialog').getByRole('button', { name: 'Update password' }),
    ).toBeEnabled();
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
