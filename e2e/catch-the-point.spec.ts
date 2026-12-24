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
  registerPublishedE2eProvenance,
  withE2eDatabase,
} from './support/seed-practice';

const UNIT_SLUG = 'catch-the-point';
const SCENARIO_SLUG = 'categorized-activity';
const ACTIVITY_PATH = `/app/learning/${UNIT_SLUG}/${SCENARIO_SLUG}/activity`;
const LECTURER_PATH = `/admin/learning/${UNIT_SLUG}/scenarios/${SCENARIO_SLUG}`;

async function signInAsLecturer(page: Page): Promise<void> {
  await page.goto('/login');
  await signIn(
    page,
    requireEnv(LECTURER_EMAIL, 'BOOTSTRAP_LECTURER_EMAIL'),
    requireEnv(LECTURER_PASSWORD, 'BOOTSTRAP_LECTURER_PASSWORD'),
  );
  await expect(page).toHaveURL(/\/admin(\?|$)/);
}

async function createCompletedConversation(page: Page): Promise<string> {
  const created = await page.request.post('/api/v1/sessions', {
    headers: {
      'idempotency-key': `b04-conv-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    },
    data: {
      unitSlug: UNIT_SLUG,
      scenarioSlug: SCENARIO_SLUG,
      activityType: 'conversation',
    },
  });
  expect(created.status()).toBe(201);
  const body = (await created.json()) as {
    summary: { status: { sessionSlug: string } };
  };
  const slug = body.summary.status.sessionSlug;
  const detail = await page.request.get(`/api/v1/sessions/${slug}`);
  const etag = detail.headers()['etag'];
  expect(etag).toBeTruthy();
  const finished = await page.request.post(`/api/v1/sessions/${slug}/finish`, {
    headers: etag ? { 'if-match': etag } : {},
    data: {},
  });
  expect(finished.ok()).toBe(true);
  return slug;
}

async function latestActivitySession(page: Page): Promise<{
  slug: string;
  questionTexts: string[];
  questionTypes: Array<string | null>;
  accepted: boolean[];
}> {
  const historyResponse = await page.request.get(
    `/api/v1/sessions?unitSlug=${UNIT_SLUG}&scenarioSlug=${SCENARIO_SLUG}&activityType=activity`,
  );
  expect(historyResponse.ok()).toBe(true);
  const history = (await historyResponse.json()) as {
    items: Array<{ status: { sessionSlug: string } }>;
  };
  expect(history.items.length).toBeGreaterThan(0);
  const slug = history.items[0]!.status.sessionSlug;
  const detailResponse = await page.request.get(`/api/v1/sessions/${slug}`);
  expect(detailResponse.ok()).toBe(true);
  const detail = (await detailResponse.json()) as {
    progress: {
      questions: Array<{
        questionText: string | null;
        questionType: string | null;
        accepted: boolean;
      }>;
    };
  };
  return {
    slug,
    questionTexts: detail.progress.questions.map(
      (slot) => slot.questionText ?? '',
    ),
    questionTypes: detail.progress.questions.map((slot) => slot.questionType),
    accepted: detail.progress.questions.map((slot) => slot.accepted),
  };
}

async function selectSlot(page: Page, position: number): Promise<void> {
  await page
    .getByRole('navigation', { name: /\d+ \/ 5 answered/ })
    .getByRole('button')
    .nth(position - 1)
    .click();
  await expect(
    page.getByRole('region', { name: `Question ${position} of 5` }),
  ).toBeVisible();
}

async function recordAndSubmit(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Start recording' }).click();
  const stopRecording = page.getByRole('button', { name: 'Stop recording' });
  await expect(stopRecording).toBeVisible();
  await page.waitForTimeout(650);
  await stopRecording.click();
  await expect(
    page.getByText('Recorded answer preview', { exact: true }),
  ).toBeVisible();
  await expect(
    page.locator('main [data-audio-player-type]').last(),
  ).toBeVisible();
  const preview = page.locator('main audio[src^="blob:"]').last();
  await expect(preview).toHaveAttribute('src', /^blob:/);
  const firstUrl = await preview.getAttribute('src');
  expect(firstUrl).toMatch(/^blob:/);
  await page.getByRole('button', { name: 'Record again' }).click();
  await expect(stopRecording).toBeVisible();
  await page.waitForTimeout(650);
  await stopRecording.click();
  await expect(
    page.getByText('Recorded answer preview', { exact: true }),
  ).toBeVisible();
  await expect.poll(() => preview.getAttribute('src')).not.toBe(firstUrl);
  const revoked = await page.evaluate(
    () =>
      (
        window as typeof window & {
          __revokedObjectUrls?: string[];
        }
      ).__revokedObjectUrls ?? [],
  );
  expect(revoked).toContain(firstUrl);
  await page.getByRole('button', { name: 'Submit answer' }).click();
  await expect(
    page
      .getByText('Your spoken response was recorded for this question.', {
        exact: true,
      })
      .last(),
  ).toBeVisible();
}

test.describe.serial('B04 Catch the Point browser verification', () => {
  test('lecturer configures, prepares audio, publishes, and student completes the categorized flow', async ({
    page,
  }) => {
    test.setTimeout(180_000);
    page.setDefaultTimeout(15_000);
    await page.addInitScript(() => {
      const original = URL.revokeObjectURL.bind(URL);
      const record = window as typeof window & {
        __revokedObjectUrls?: string[];
      };
      record.__revokedObjectUrls = [];
      URL.revokeObjectURL = (url: string) => {
        record.__revokedObjectUrls?.push(url);
        original(url);
      };
    });

    await signInAsLecturer(page);
    await page.goto(LECTURER_PATH);
    await page.getByRole('tab', { name: /Catch the Point/ }).click();

    await page.locator('#act-settings-replay').fill('1');
    await page.locator('#act-settings-submissions').fill('2');
    await page.locator('#act-settings-duration').fill('3');
    await page.locator('#act-settings-show-text').click();
    await page.getByRole('option', { name: 'Show question text' }).click();
    await page.getByRole('button', { name: 'Save Settings' }).click();
    await expect(
      page.getByText('Changes saved.', { exact: true }),
    ).toBeVisible();
    await expect(page.locator('#act-settings-replay')).toHaveValue('1');
    await expect(page.locator('#act-settings-duration')).toHaveValue('3');
    await expect(page.locator('#act-settings-submissions')).toHaveValue('2');

    const generateAll = page.getByRole('button', { name: 'Generate All TTS' });
    await expect(generateAll).toBeDisabled();
    for (let remaining = 8; remaining > 0; remaining -= 1) {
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
        .getByText('Generated: 0. Approved: 8. Skipped: 0. Failed: 0.', {
          exact: true,
        })
        .first(),
    ).toBeVisible({ timeout: 30_000 });
    const publish = page
      .getByRole('tabpanel')
      .getByRole('button', { name: 'Publish' });
    await expect(publish).toBeEnabled();
    await publish.click();
    await expect(publish).toBeHidden();
    await page.getByRole('tab', { name: 'Overview and availability' }).click();
    const activitySwitch = page.getByRole('switch', {
      name: 'Catch the Point',
    });
    await expect(activitySwitch).toBeEnabled();
    if (!(await activitySwitch.isChecked())) {
      await activitySwitch.click();
    }
    await expect(activitySwitch).toBeChecked();
    await withE2eDatabase((db) =>
      registerPublishedE2eProvenance(db, UNIT_SLUG, SCENARIO_SLUG),
    );
    await clearBrowserCookies(page);
    await page.context().grantPermissions(['microphone']);
    const studentEmail = uniqueStudentEmail();
    await registerStudent(page, 'QA Catch Student', studentEmail);
    await page.goto(ACTIVITY_PATH);

    const startButton = page.getByRole('button', {
      name: 'Start Catch the Point',
    });
    await expect(startButton).toBeEnabled();
    await startButton.click();
    await expect(
      page.getByText('Meet the Guest required first', { exact: true }),
    ).toBeVisible();

    await createCompletedConversation(page);
    await startButton.click();
    await expect(
      page.getByRole('region', { name: 'Question 1 of 5' }),
    ).toBeVisible();

    const firstSession = await latestActivitySession(page);
    expect(firstSession.questionTypes).toEqual([
      'true_false',
      'short_answer',
      'sentence_completion',
      'case_study',
      'case_study',
    ]);
    expect(firstSession.accepted).toEqual([false, false, false, false, false]);

    await expect(
      page.getByRole('group', { name: 'Select your answer' }),
    ).toBeVisible();
    await expect(
      page.getByText('[SYNTHETIC] E2E true_false question', { exact: false }),
    ).toBeVisible();

    // Audio playback, replay counting, expired/limit failure and authorized retry.
    await page.getByRole('button', { name: 'Play question audio' }).click();
    const audio = page.locator('main audio').first();
    await expect(audio).toHaveAttribute('src', /\/api\/v1\/assets\//);
    await expect
      .poll(() =>
        audio.evaluate((element) => (element as HTMLAudioElement).currentTime),
      )
      .toBeGreaterThan(0);
    await expect(page.getByRole('button', { name: 'Replay' })).toBeVisible();
    await page.getByRole('button', { name: 'Replay' }).click();
    await expect(page.getByText('Plays: 2 / 2', { exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Replay' })).toHaveCount(0);
    const sessionResponse = await page.request.get(
      `/api/v1/sessions/${firstSession.slug}`,
    );
    expect(sessionResponse.ok()).toBe(true);
    const blockedReplay = await page.request.post(
      `/api/v1/sessions/${firstSession.slug}/activity/questions/1/audio`,
      {
        headers: {
          'if-match': sessionResponse.headers()['etag'] ?? '',
        },
      },
    );
    expect(blockedReplay.status()).toBe(409);
    expect(await blockedReplay.json()).toMatchObject({
      code: 'RETRY_NOT_ALLOWED',
      detail: 'Question audio replay limit reached',
    });

    // Boolean False survives a network failure retry with the same operation key.
    await page.getByRole('button', { name: 'False' }).click();
    await page.context().setOffline(true);
    await page.getByRole('button', { name: 'Submit answer' }).click();
    await expect(
      page.getByText('The answer could not be uploaded', { exact: false }),
    ).toBeVisible();
    await page.context().setOffline(false);
    await page.getByRole('button', { name: 'Submit answer' }).click();
    await expect(
      page
        .getByText('Your choice was recorded for this question.', {
          exact: true,
        })
        .last(),
    ).toBeVisible();
    const afterBoolean = await latestActivitySession(page);
    expect(afterBoolean.accepted).toEqual([true, false, false, false, false]);
    const detailAfterBoolean = await page.request.get(
      `/api/v1/sessions/${afterBoolean.slug}`,
    );
    const detailBody = (await detailAfterBoolean.json()) as {
      progress: {
        questions: Array<{ position: number; acceptedValue: boolean | null }>;
      };
    };
    expect(detailBody.progress.questions[0]?.acceptedValue).toBe(false);

    // Spoken slot: simulated microphone denial, then real browser recording,
    // preview, Record Again, conversion to PCM WAV and upload.
    await selectSlot(page, 2);
    await page.evaluate(() => {
      const media = navigator.mediaDevices;
      const original = media.getUserMedia.bind(media);
      (
        window as typeof window & {
          __iserveOriginalGetUserMedia?: typeof original;
        }
      ).__iserveOriginalGetUserMedia = original;
      media.getUserMedia = () =>
        Promise.reject(
          new DOMException('Permission denied', 'NotAllowedError'),
        );
    });
    await page.getByRole('button', { name: 'Start recording' }).click();
    await expect(
      page.getByText('Microphone permission was denied', { exact: false }),
    ).toBeVisible();
    await page.evaluate(() => {
      const media = navigator.mediaDevices;
      const original = (
        window as typeof window & {
          __iserveOriginalGetUserMedia?: typeof media.getUserMedia;
        }
      ).__iserveOriginalGetUserMedia;
      if (original) media.getUserMedia = original;
    });

    // The configured 3-second duration stops the recorder automatically.
    await page.getByRole('button', { name: 'Start recording' }).click();
    await expect(
      page.getByText('Recorded answer preview', { exact: true }),
    ).toBeVisible({ timeout: 10_000 });
    await expect(
      page.getByRole('button', { name: 'Stop recording' }),
    ).toHaveCount(0);
    const autoPreviewUrl = await page
      .locator('main audio[src^="blob:"]')
      .last()
      .getAttribute('src');
    expect(autoPreviewUrl).toMatch(/^blob:/);
    await page.getByRole('button', { name: 'Record again' }).click();
    const stopAfterRetry = page.getByRole('button', {
      name: 'Stop recording',
    });
    await expect(stopAfterRetry).toBeVisible();
    await page.waitForTimeout(650);
    await stopAfterRetry.click();
    await expect(
      page.getByText('Recorded answer preview', { exact: true }),
    ).toBeVisible();
    await expect
      .poll(() =>
        page.locator('main audio[src^="blob:"]').last().getAttribute('src'),
      )
      .not.toBe(autoPreviewUrl);
    const revokedAfterRetry = await page.evaluate(
      () =>
        (
          window as typeof window & {
            __revokedObjectUrls?: string[];
          }
        ).__revokedObjectUrls ?? [],
    );
    expect(revokedAfterRetry).toContain(autoPreviewUrl);
    await page.getByRole('button', { name: 'Submit answer' }).click();
    await expect(
      page
        .getByText('Your spoken response was recorded for this question.', {
          exact: true,
        })
        .last(),
    ).toBeVisible();
    const afterAudioEntry = await latestActivitySession(page);
    expect(afterAudioEntry.accepted).toEqual([true, true, false, false, false]);
    await expect(
      page.getByText('Recorded answer preview', { exact: true }),
    ).toHaveCount(0);

    // Refresh restores progress and accepted False from the backend.
    await page.reload();
    await expect(
      page.getByText('Session resumed', { exact: true }),
    ).toBeVisible();
    await expect(
      page.getByText('2 / 5 answered', { exact: true }),
    ).toBeVisible();
    await selectSlot(page, 1);
    await expect(page.getByRole('button', { name: 'False' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await expect(
      page.getByRole('button', {
        name: 'Question 1 of 5: Response recorded',
        exact: true,
      }),
    ).toBeVisible();
    await expect(
      page.getByRole('button', { name: 'Submit answer' }),
    ).toBeDisabled();
    await selectSlot(page, 2);
    await expect(
      page.getByRole('button', {
        name: 'Question 2 of 5: Response recorded',
        exact: true,
      }),
    ).toBeVisible();
    await expect(
      page.getByRole('button', { name: 'Record again' }),
    ).toBeVisible();

    // Clearing browser storage still resumes through the backend history endpoint.
    await page.evaluate(() => window.sessionStorage.clear());
    await page.reload();
    await expect(
      page.getByText('Session resumed', { exact: true }),
    ).toBeVisible();
    await expect(
      page.getByText('2 / 5 answered', { exact: true }),
    ).toBeVisible();
    await expect(
      page.getByRole('region', { name: 'Question 3 of 5' }),
    ).toBeVisible();

    await recordAndSubmit(page);
    await selectSlot(page, 4);
    await recordAndSubmit(page);
    await selectSlot(page, 5);
    await recordAndSubmit(page);
    await expect(
      page.getByText('5 / 5 answered', { exact: true }),
    ).toBeVisible();

    const finishResponsePromise = page.waitForResponse(
      (response) =>
        response.request().method() === 'POST' &&
        new URL(response.url()).pathname ===
          `/api/v1/sessions/${firstSession.slug}/finish`,
    );
    await page.getByRole('button', { name: 'Submit all 5 answers' }).click();
    const finishResponse = await finishResponsePromise;
    expect(finishResponse.ok()).toBe(true);
    const startAnother = page.getByRole('button', {
      name: 'Start another attempt',
    });
    await expect(startAnother).toBeVisible({ timeout: 20_000 });
    const completedDetailResponse = await page.request.get(
      `/api/v1/sessions/${firstSession.slug}`,
    );
    expect(completedDetailResponse.ok()).toBe(true);
    const completedDetail = (await completedDetailResponse.json()) as {
      summary: {
        status: {
          interactionStatus: string;
          assessmentStatus: string | null;
        };
      };
    };
    expect(completedDetail.summary.status.interactionStatus).toBe('finished');
    expect(['pending', 'withheld', null]).toContain(
      completedDetail.summary.status.assessmentStatus,
    );

    // Another attempt keeps the fixed composition and category non-repetition.
    await startAnother.click();
    await expect(
      page.getByRole('region', { name: 'Question 1 of 5' }),
    ).toBeVisible();
    const secondSession = await latestActivitySession(page);
    expect(secondSession.slug).not.toBe(firstSession.slug);
    expect(secondSession.questionTypes).toEqual(firstSession.questionTypes);
    expect(secondSession.questionTexts[0]).not.toBe(
      firstSession.questionTexts[0],
    );
    expect(secondSession.questionTexts[1]).not.toBe(
      firstSession.questionTexts[1],
    );
    expect(secondSession.questionTexts[2]).not.toBe(
      firstSession.questionTexts[2],
    );
  });
});
