import { expect, test, type Page } from '@playwright/test';
import { registerStudent, uniqueStudentEmail } from './support/auth';
import { createPracticeSession } from './support/browser-fixtures';
import { collectPracticeEffects, readPracticeEffects } from './support/ui';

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

let studentCookies: StoredCookie[] = [];

async function cancelPracticeSession(page: Page, slug: string): Promise<void> {
  const origin = new URL(page.url()).origin;
  const detail = await page.request.get(`/api/v1/sessions/${slug}`, {
    headers: { origin },
  });
  const etag = detail.headers()['etag'];
  expect(etag).toBeTruthy();
  const cancelled = await page.request.post(`/api/v1/sessions/${slug}/cancel`, {
    headers: { origin, 'if-match': etag ?? '' },
  });
  expect(cancelled.status()).toBe(200);
}

async function ensureStudent(page: Page) {
  if (studentCookies.length === 0) {
    await registerStudent(page, 'QA Activity Student', uniqueStudentEmail());
    studentCookies = (await page.context().storageState()).cookies;
    return;
  }
  await page.context().addCookies(studentCookies);
}

test.describe('Student practice journeys', () => {
  async function recordActivityAnswer(page: Page): Promise<void> {
    await page.getByRole('button', { name: 'Start recording' }).click();
    const stopRecording = page.getByRole('button', {
      name: 'Stop recording',
    });
    await expect(stopRecording).toBeVisible();
    await page.waitForTimeout(500);
    await stopRecording.click();
    await expect(
      page.getByText('Recorded answer preview', { exact: true }),
    ).toBeVisible();
    await page.getByRole('button', { name: 'Submit answer' }).click();
    await expect(
      page
        .getByText('Your spoken response was recorded for this question.', {
          exact: true,
        })
        .first(),
    ).toBeVisible();
  }

  test('Catch the Point selects exactly five unique questions and keeps the result unscored', async ({
    page,
  }) => {
    await ensureStudent(page);
    await page.goto(
      '/app/learning/telephone-courtesy/reservation-call/activity',
    );
    await page.getByRole('button', { name: 'Start Catch the Point' }).click();
    await page.context().grantPermissions(['microphone']);

    const questionAudio: string[] = [];
    for (let position = 1; position <= 5; position += 1) {
      await page
        .getByRole('navigation', { name: /^\d+ \/ 5 answered$/ })
        .getByRole('button')
        .nth(position - 1)
        .click();
      await page.getByRole('button', { name: 'Play question audio' }).click();
      const audio = page.locator('main audio');
      await expect(audio).toHaveAttribute('src', /\/api\/v1\/assets\//);
      const source = await audio.getAttribute('src');
      expect(source, `question audio at slot ${position}`).toBeTruthy();
      questionAudio.push(source ?? '');
      await recordActivityAnswer(page);
    }
    expect(questionAudio).toHaveLength(5);
    expect(new Set(questionAudio).size).toBe(5);

    await page.getByRole('button', { name: 'Submit all 5 answers' }).click();
    await expect(
      page.getByText('Post-session evaluation', { exact: true }).first(),
    ).toBeVisible();
    await expect(
      page
        .getByText('View the final result once evaluation finishes.', {
          exact: true,
        })
        .first(),
    ).toBeVisible();
    await page.getByRole('link', { name: 'View session in history' }).click();
    await expect(
      page.getByText(
        'Assessment is pending or still processing. No score has been computed.',
        { exact: true },
      ),
    ).toBeVisible();
    await expect(
      page.getByText('No score recorded', { exact: true }),
    ).toBeVisible();
    await expect(
      page.getByText(
        'Numeric 0 is an assessed result and remains distinct from withheld, pending, or failed outcomes.',
        { exact: true },
      ),
    ).toHaveCount(0);
  });

  test('historical Activity results must keep unresolved question text hidden (O-05)', async ({
    page,
  }) => {
    await ensureStudent(page);
    const slug = await createPracticeSession(
      page,
      'activity',
      `student-journeys-o05-${Date.now()}`,
    );
    await page.goto(`/app/history/${slug}`);
    await expect(
      page.getByRole('heading', { name: 'Catch the Point question slots' }),
    ).toBeVisible();
    await expect(
      page.getByText('Question text is not displayed for this attempt', {
        exact: true,
      }),
    ).toHaveCount(5);
    await expect(
      page.getByText('Could I book a table for four at seven this evening?', {
        exact: true,
      }),
    ).toHaveCount(0);
    await cancelPracticeSession(page, slug);
  });

  test('created sessions stay distinct from scored and pending attempts', async ({
    page,
  }) => {
    await ensureStudent(page);
    const slug = await createPracticeSession(
      page,
      'activity',
      `student-journeys-created-${Date.now()}`,
    );
    await page.goto(`/app/history/${slug}`);
    await expect(
      page.getByText(
        'This session has been created and has not been completed yet. Open the practice activity to continue.',
        { exact: true },
      ),
    ).toBeVisible();
    await expect(
      page.getByText(
        'Numeric 0 is an assessed result and remains distinct from withheld, pending, or failed outcomes.',
        { exact: true },
      ),
    ).toHaveCount(0);

    await page.goto('/app/history');
    await expect(
      page.getByText(
        'Meet the Guest, Catch the Point, and Language Boost remain independent. No combined score is computed.',
        { exact: true },
      ),
    ).toBeVisible();

    // Close the created attempt so later practice recovery has no resumable
    // session from this test.
    await cancelPracticeSession(page, slug);
  });

  test('Language Boost exposes the honest academic-policy block without inventing a score', async ({
    page,
  }) => {
    await ensureStudent(page);
    await page.goto('/app/learning/menu-talk/menu-explanation/vocab-focus');
    await page.getByRole('button', { name: 'Start Language Boost' }).click();
    await expect(
      page.getByText(
        'Language Boost itemCount must be configured before session start',
        { exact: true },
      ),
    ).toBeVisible();
    await expect(
      page.getByText('Finish Language Boost', { exact: true }),
    ).toHaveCount(0);
  });

  test('Meet the Guest completes a simulated turn, barge-in and pending assessment journey', async ({
    page,
  }) => {
    await ensureStudent(page);
    await page.goto(
      '/app/learning/telephone-courtesy/reservation-call/conversation',
    );
    await page.getByRole('button', { name: 'Start conversation' }).click();
    await expect(page).toHaveURL(
      /\/app\/learning\/telephone-courtesy\/reservation-call\/conversation\/live(\?|$)/,
    );

    const isViewportLocked = await page.evaluate(
      () => document.documentElement.scrollHeight <= window.innerHeight + 1,
    );
    expect(isViewportLocked).toBe(true);

    const captionsToggle = page.getByRole('button', {
      name: 'Toggle live captions',
    });
    await expect(captionsToggle).toHaveAttribute('aria-pressed', 'false');

    await page.getByRole('button', { name: 'Student turn' }).click();
    await expect(
      page.getByRole('button', { name: 'Interrupt Guest (barge-in)' }),
    ).toBeVisible();
    await page
      .getByRole('button', { name: 'Interrupt Guest (barge-in)' })
      .click();
    await expect(
      page.getByText('Guest interrupted (barge-in)', { exact: true }),
    ).toBeVisible();
    await page.getByRole('button', { name: 'Student turn' }).click();
    await page.getByRole('button', { name: 'End call' }).click();
    await page.getByRole('button', { name: 'Finish conversation' }).click();
    await expect(
      page
        .getByText('Post-session assessment pending', { exact: true })
        .first(),
    ).toBeVisible();
    await expect(
      page
        .getByText(
          'Assessment runs after the session ends. The score will appear in your history once evaluation is complete.',
          { exact: true },
        )
        .first(),
    ).toBeVisible();
  });

  test('Meet the Guest completes automatically after invalidation, reconfirmation and closing', async ({
    page,
  }) => {
    await ensureStudent(page);
    // The browser fixture normally streams a fake microphone continuously. This
    // deterministic journey uses the app's simulated-turn control instead so
    // each synthetic provider turn is observable and reproducible.
    await page.addInitScript(() => {
      if (navigator.mediaDevices) {
        Object.defineProperty(navigator.mediaDevices, 'getUserMedia', {
          configurable: true,
          value: async () => {
            throw new DOMException('offline synthetic test', 'NotAllowedError');
          },
        });
      }
    });
    await page.goto(
      '/app/learning/telephone-courtesy/reservation-call/conversation',
    );
    await page.getByRole('button', { name: 'Start conversation' }).click();
    await expect(page).toHaveURL(
      /\/app\/learning\/telephone-courtesy\/reservation-call\/conversation\/live(\?|$)/,
    );
    const listening = page.getByText('Listening for student', {
      exact: true,
    });
    await expect(listening).toBeVisible();
    const studentTurn = page.getByRole('button', { name: 'Student turn' });
    const objectivesButton = (met: number) =>
      page.getByRole('button', { name: `${met}/1 Objectives` });

    // Turn 1 records an application simulation operation; turn 2 reports the
    // verified objective. The closing objective is still pending, so the
    // session must remain active (B03).
    await studentTurn.click();
    await expect(listening).toBeVisible();
    await studentTurn.click();
    await expect(objectivesButton(1)).toBeVisible();
    await expect(
      page.getByText('Post-session assessment pending', { exact: true }),
    ).toHaveCount(0);

    // Turn 3 material change invalidates the objective; turn 4 stale evidence
    // is rejected and cannot restore progress (B09).
    await studentTurn.click();
    await expect(objectivesButton(0)).toBeVisible();
    await studentTurn.click();
    await expect(objectivesButton(0)).toBeVisible();

    // Turn 5 records reconfirmation evidence; turn 6 re-validates; turn 7
    // closes professionally and triggers automatic completion without Finish.
    await studentTurn.click();
    await studentTurn.click();
    await expect(objectivesButton(1)).toBeVisible();
    await studentTurn.click();
    await expect(
      page
        .getByText('Post-session assessment pending', { exact: true })
        .first(),
    ).toBeVisible();
    await expect(
      page.getByRole('button', { name: 'Finish conversation' }),
    ).toHaveCount(0);
    const visibleText = await page.locator('body').innerText();
    expect(visibleText).not.toContain('reservation_details');
    expect(visibleText).not.toContain('details_reconfirmed');
  });

  test('invalid, mismatched, draft and disabled slugs fail honestly without rendering practice', async ({
    page,
  }) => {
    await ensureStudent(page);
    const cases: Array<{ path: string; text: string }> = [
      {
        path: '/app/learning/unit-missing',
        text: 'Unit not found or unavailable',
      },
      {
        path: '/app/learning/menu-talk/reservation-call/activity',
        text: 'This scenario does not exist, does not belong to the selected unit, or is not published for students.',
      },
      {
        path: '/app/learning/menu-talk/order-taking/conversation',
        text: 'This scenario does not exist, does not belong to the selected unit, or is not published for students.',
      },
      {
        path: '/app/learning/menu-talk/room-service/conversation',
        text: 'This scenario does not exist, does not belong to the selected unit, or is not published for students.',
      },
      {
        path: '/app/learning/telephone-courtesy/reservation-call/vocab-focus',
        text: 'This activity is disabled or has no configured content for this scenario.',
      },
      {
        path: '/app/learning/menu-talk/menu-explanation/activity',
        text: 'This activity is disabled or has no configured content for this scenario.',
      },
    ];
    await page.goto(cases[0]?.path ?? '/app/learning');
    await expect(
      page.getByRole('heading', {
        level: 1,
        name: cases[0]?.text ?? 'Unit not found or unavailable',
      }),
    ).toBeVisible();
    for (const item of cases.slice(1)) {
      await page.goto(item.path);
      await expect(page.getByText(item.text, { exact: true })).toBeVisible();
      await expect(
        page.getByRole('button', {
          name: /Start conversation|Start Catch the Point/i,
        }),
      ).toHaveCount(0);
    }
  });

  test('practice page load causes no microphone, WebSocket or storage writes and uses same-origin APIs', async ({
    page,
  }) => {
    await ensureStudent(page);
    await collectPracticeEffects(page);
    const backendRequests: Array<{ method: string; path: string }> = [];
    const socketRequests: string[] = [];
    page.on('request', (request) => {
      const url = new URL(request.url());
      if (url.pathname.startsWith('/api/')) {
        backendRequests.push({
          method: request.method(),
          path: url.pathname,
        });
      }
      if (url.protocol === 'ws:' || url.protocol === 'wss:') {
        socketRequests.push(url.href);
      }
    });
    await page.goto(
      '/app/learning/telephone-courtesy/reservation-call/activity',
    );
    await expect(
      page.getByRole('button', { name: 'Start Catch the Point' }),
    ).toBeVisible();
    const effects = await readPracticeEffects(page);
    expect(effects).toEqual({
      microphone: 0,
      mediaStream: 0,
      audioContext: 0,
      websocket: 0,
      storageWrites: 0,
    });
    expect(socketRequests).toEqual([]);
    for (const { method, path } of backendRequests) {
      const allowedData = /^\/api\/v1\/(sessions|assets|learning)(\/|$)/.test(
        path,
      );
      const allowedAccess = method === 'GET' && path === '/api/v1/me/access';
      expect(allowedData || allowedAccess).toBe(true);
    }
  });
});
