import { expect, test, type Page } from '@playwright/test';
import {
  LECTURER_EMAIL,
  LECTURER_PASSWORD,
  requireEnv,
} from './support/accounts';
import {
  clearBrowserCookies,
  registerStudent,
  signIn,
  uniqueStudentEmail,
} from './support/auth';
import {
  bindDraftE2eAiBundle,
  registerPublishedE2eProvenance,
  withE2eDatabase,
} from './support/seed-practice';

const UNIT_SLUG = 'vocab-focus-b05';
const SCENARIO_SLUG = 'vocab-learning';
const ACTIVITY_PATH = `/app/learning/${UNIT_SLUG}/${SCENARIO_SLUG}/vocab-focus`;
const LECTURER_PATH = `/admin/learning/${UNIT_SLUG}/scenarios/${SCENARIO_SLUG}`;
const REFERENCE_TEXTS = [
  '[SYNTHETIC] [E2E-TECH] Please confirm the reservation.',
  '[SYNTHETIC] [E2E-EXHAUST] Could we have a table by the window?',
  "[SYNTHETIC] [E2E-PASS] Today's chef special",
  '[SYNTHETIC] [E2E-PASS] Contains dairy and gluten',
  '[SYNTHETIC] [E2E-PASS] Vegetarian option available',
  '[SYNTHETIC] [E2E-PASS] Complimentary breakfast',
];

async function signInAsLecturer(page: Page): Promise<void> {
  await page.goto('/login');
  await signIn(
    page,
    requireEnv(LECTURER_EMAIL, 'BOOTSTRAP_LECTURER_EMAIL'),
    requireEnv(LECTURER_PASSWORD, 'BOOTSTRAP_LECTURER_PASSWORD'),
  );
  await expect(page).toHaveURL(/\/admin(\?|$)/);
}

function referenceRow(page: Page, text: string) {
  return page.getByRole('row').filter({ hasText: text }).first();
}

async function recordPronunciation(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Record pronunciation' }).click();
  const stopRecording = page.getByRole('button', { name: 'Stop recording' });
  await expect(stopRecording).toBeVisible();
  await page.waitForTimeout(700);
  await stopRecording.click();
  await expect(
    page.getByText('Recording preview', { exact: true }),
  ).toBeVisible();
  await expect(
    page.locator('main [data-audio-player-type]').last(),
  ).toBeVisible();
  await expect(page.locator('main audio[src^="blob:"]')).toHaveCount(1);
}

async function submitPronunciation(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Submit pronunciation' }).click();
}

async function latestVocabSession(page: Page): Promise<{
  slug: string;
  referenceTexts: string[];
}> {
  const historyResponse = await page.request.get(
    `/api/v1/sessions?unitSlug=${UNIT_SLUG}&scenarioSlug=${SCENARIO_SLUG}&activityType=vocab_focus`,
  );
  expect(historyResponse.ok()).toBe(true);
  const history = (await historyResponse.json()) as {
    items: Array<{ status: { sessionSlug: string } }>;
  };
  const slug = history.items[0]!.status.sessionSlug;
  const detailResponse = await page.request.get(`/api/v1/sessions/${slug}`);
  expect(detailResponse.ok()).toBe(true);
  const detail = (await detailResponse.json()) as {
    progress: { items: Array<{ referenceText: string }> };
  };
  return {
    slug,
    referenceTexts: detail.progress.items.map((item) => item.referenceText),
  };
}

test.describe.serial('B05 Language Boost browser verification', () => {
  test('lecturer configures and publishes reviewed reference audio, then student completes retries and recovery', async ({
    page,
  }) => {
    test.setTimeout(240_000);
    page.setDefaultTimeout(15_000);

    await signInAsLecturer(page);
    await page.goto(LECTURER_PATH);
    await page.getByRole('tab', { name: /Language Boost/ }).click();

    await page.locator('#vocab-settings-item-count').fill('3');
    await page.locator('#vocab-settings-minimum-score').fill('80');
    await page.locator('#vocab-settings-max-attempts').fill('2');
    await page.locator('#vocab-settings-replay-limit').fill('1');
    await page.locator('#vocab-settings-audio-enabled').click();
    await page.getByRole('option', { name: 'Required and reviewed' }).click();
    await page.getByRole('button', { name: 'Save settings' }).click();
    await expect(
      page.getByText('Language Boost settings saved.', { exact: true }),
    ).toBeVisible();
    await expect(page.locator('#vocab-settings-item-count')).toHaveValue('3');
    await withE2eDatabase((db) =>
      bindDraftE2eAiBundle(db, UNIT_SLUG, SCENARIO_SLUG, 'vocab_focus'),
    );
    await page.reload();
    await page.getByRole('tab', { name: /Language Boost/ }).click();
    await expect(page.locator('#vocab-settings-item-count')).toHaveValue('3');

    for (const text of REFERENCE_TEXTS) {
      const row = referenceRow(page, text);
      await row.getByRole('button', { name: 'Generate TTS' }).click();
      await expect(
        row.getByRole('button', { name: 'Approve Audio' }),
      ).toBeVisible({ timeout: 30_000 });
      if (text === REFERENCE_TEXTS[0]) {
        await row.getByRole('button', { name: 'Expand row' }).click();
        await row.getByRole('button', { name: 'Preview audio' }).click();
        await expect(
          page.locator('tr[data-expanded-for] audio'),
        ).toHaveAttribute('src', /\/api\/v1\/assets\//);
      }
      await row.getByRole('button', { name: 'Approve Audio' }).click();
      await expect(
        row.getByRole('button', { name: 'Approve Audio' }),
      ).toBeHidden();
    }

    const publish = page
      .getByRole('tabpanel')
      .getByRole('button', { name: 'Publish', exact: true });
    await expect(publish).toBeEnabled();
    await publish.click();
    await expect(publish).toBeHidden();

    await page.getByRole('tab', { name: 'Overview and availability' }).click();
    const availability = page.getByRole('switch', { name: 'Language Boost' });
    await expect(availability).toBeEnabled();
    if (!(await availability.isChecked())) {
      await availability.click();
    }
    await expect(availability).toBeChecked();
    await withE2eDatabase((db) =>
      registerPublishedE2eProvenance(db, UNIT_SLUG, SCENARIO_SLUG),
    );
    await clearBrowserCookies(page);
    await page.context().grantPermissions(['microphone']);
    const studentEmail = uniqueStudentEmail();
    await registerStudent(page, 'QA Vocab Student', studentEmail);
    await page.goto(ACTIVITY_PATH);

    const start = page.getByRole('button', { name: 'Start Language Boost' });
    await expect(start).toBeEnabled();
    await start.click();
    await expect(
      page.getByRole('heading', { name: 'Item 1 of 3' }),
    ).toBeVisible();

    const firstSession = await latestVocabSession(page);
    expect(firstSession.referenceTexts).toHaveLength(3);
    expect(new Set(firstSession.referenceTexts).size).toBe(3);

    let recovered = false;
    for (let index = 0; index < 3; index += 1) {
      const referenceText = await page
        .locator('main p[lang="en"]')
        .first()
        .textContent();
      expect(referenceText).toBeTruthy();

      if (referenceText!.includes('[E2E-TECH]')) {
        await recordPronunciation(page);
        await submitPronunciation(page);
        await expect(
          page.getByText('Temporary assessment failure', { exact: true }),
        ).toBeVisible({ timeout: 15_000 });
        await recordPronunciation(page);
        await submitPronunciation(page);
        await expect(
          page.getByText('Another attempt is available', { exact: true }),
        ).toBeVisible({ timeout: 15_000 });
        await recordPronunciation(page);
        await submitPronunciation(page);
        await expect(
          page.getByText('Reading passed', { exact: true }).first(),
        ).toBeVisible({ timeout: 15_000 });
      } else if (referenceText!.includes('[E2E-EXHAUST]')) {
        await recordPronunciation(page);
        await submitPronunciation(page);
        await expect(
          page.getByText('Another attempt is available', { exact: true }),
        ).toBeVisible({ timeout: 15_000 });
        await recordPronunciation(page);
        await submitPronunciation(page);
        await expect(
          page.getByText('Academic attempts exhausted', { exact: true }),
        ).toBeVisible({ timeout: 15_000 });
      } else {
        await recordPronunciation(page);
        await submitPronunciation(page);
        await expect(
          page.getByText('Reading passed', { exact: true }).first(),
        ).toBeVisible({ timeout: 15_000 });
      }

      if (index === 0) {
        // Same-device refresh and backend-only recovery after cache clearing.
        await page.reload();
        await expect(
          page.getByRole('heading', { name: 'Item 2 of 3' }),
        ).toBeVisible();
        await page.evaluate(() => sessionStorage.clear());
        await page.reload();
        await expect(
          page.getByRole('heading', { name: 'Item 2 of 3' }),
        ).toBeVisible();
        recovered = true;
      }

      if (index < 2 && !(index === 0 && recovered)) {
        await page.getByRole('button', { name: 'Next item' }).click();
        await expect(
          page.getByRole('heading', { name: `Item ${index + 2} of 3` }),
        ).toBeVisible();
      }
    }

    await page.getByRole('button', { name: 'Finish Language Boost' }).click();
    await expect(
      page.getByRole('button', { name: 'Start another attempt' }),
    ).toBeVisible({ timeout: 20_000 });
    const completed = await latestVocabSession(page);
    const completedDetail = await page.request.get(
      `/api/v1/sessions/${completed.slug}`,
    );
    expect(completedDetail.ok()).toBe(true);
    const completedBody = (await completedDetail.json()) as {
      summary: {
        status: {
          interactionStatus: string;
          assessmentStatus: string | null;
        };
      };
    };
    expect(completedBody.summary.status.interactionStatus).toBe('finished');
    expect(['pending', 'withheld', null]).toContain(
      completedBody.summary.status.assessmentStatus,
    );

    await page.getByRole('button', { name: 'Start another attempt' }).click();
    await expect(
      page.getByRole('heading', { name: 'Item 1 of 3' }),
    ).toBeVisible();
    const secondSession = await latestVocabSession(page);
    expect(secondSession.slug).not.toBe(completed.slug);
    expect(secondSession.referenceTexts).toHaveLength(3);
    expect(
      secondSession.referenceTexts.filter((text) =>
        completed.referenceTexts.includes(text),
      ),
    ).toHaveLength(0);
  });
});
