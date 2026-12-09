import { expect, test, type Page } from '@playwright/test';
import { registerStudent, uniqueStudentEmail } from './support/auth';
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

async function ensureStudent(page: Page) {
  if (studentCookies.length === 0) {
    await registerStudent(page, 'QA Activity Student', uniqueStudentEmail());
    studentCookies = (await page.context().storageState()).cookies;
    return;
  }
  await page.context().addCookies(studentCookies);
}

test.describe('Student practice journeys', () => {
  test('AI Activity selects exactly five unique questions and keeps the result unscored', async ({
    page,
  }) => {
    await ensureStudent(page);
    await page.goto(
      '/app/learning/telephone-courtesy/reservation-call/activity',
    );
    await page
      .getByRole('button', { name: 'Start 5-question Activity' })
      .click();

    const questionKeys: string[] = [];
    for (let position = 1; position <= 5; position += 1) {
      await page
        .locator('main nav')
        .first()
        .getByRole('button')
        .nth(position - 1)
        .click();
      const key = await page.locator('main code').first().textContent();
      expect(key, `question key at slot ${position}`).toBeTruthy();
      questionKeys.push(key?.trim() ?? '');
      await page
        .getByRole('button', { name: 'Simulate spoken answer' })
        .click();
    }
    expect(questionKeys).toHaveLength(5);
    expect(new Set(questionKeys).size).toBe(5);
    for (const key of questionKeys) {
      expect(key).toMatch(/^res-[1-5]$/);
    }

    await page.getByRole('button', { name: 'Submit all 5 answers' }).click();
    await expect(
      page.getByText('All 5 simulated responses recorded', { exact: true }),
    ).toBeVisible();
    await expect(
      page.getByText(
        'Final assessment runs only after all five responses in production. This local attempt is recorded with Assessment pending status and no fabricated score.',
        { exact: true },
      ),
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
    await page.goto('/app/history/sess-demo-activity');
    await expect(
      page.getByRole('heading', { name: 'AI Activity question slots' }),
    ).toBeVisible();
    await expect(
      page.getByText('Question text hidden per O-05 visibility policy', {
        exact: true,
      }),
    ).toHaveCount(5);
    await expect(
      page.getByText('Could I book a table for four at seven this evening?', {
        exact: true,
      }),
    ).toHaveCount(0);
  });

  test('independent results keep numeric zero distinct from pending, failed and withheld', async ({
    page,
  }) => {
    await ensureStudent(page);
    await page.goto('/app/history/sess-demo-zero');
    await expect(
      page.getByText(
        'Numeric 0 is an assessed result and remains distinct from withheld, pending, or failed outcomes.',
        { exact: true },
      ),
    ).toBeVisible();
    await expect(page.getByText('0', { exact: true }).first()).toBeVisible();

    await page.goto('/app/history/sess-demo-pending');
    await expect(
      page.getByText(
        'Assessment is pending or still processing. No score has been computed.',
        { exact: true },
      ),
    ).toBeVisible();
    await expect(
      page.getByText(
        'Numeric 0 is an assessed result and remains distinct from withheld, pending, or failed outcomes.',
        { exact: true },
      ),
    ).toHaveCount(0);

    await page.goto('/app/history/sess-demo-failed');
    await expect(
      page.getByText(
        'This attempt encountered a technical or assessment failure. Technical failures are kept separate from numeric zero scores.',
        { exact: true },
      ),
    ).toBeVisible();

    await page.goto('/app/history/sess-demo-vocab');
    await expect(
      page.getByText(
        'Assessment is withheld (NE). Score and CEFR remain null when evidence is insufficient or academic rules are pending.',
        {
          exact: true,
        },
      ),
    ).toBeVisible();

    await page.goto('/app/history');
    await expect(
      page.getByText(
        'Conversation, AI Activity, and Vocab Focus remain independent. No combined score is computed.',
        { exact: true },
      ),
    ).toBeVisible();
  });

  test('Vocab Focus completes a simulated reference-text journey without inventing a score', async ({
    page,
  }) => {
    await ensureStudent(page);
    await page.goto('/app/learning/menu-talk/menu-explanation/vocab-focus');
    await page
      .getByRole('button', { name: 'Start Vocab Focus simulation' })
      .click();
    await expect(
      page.getByText('Item 1 of 3', { exact: true }).first(),
    ).toBeVisible();
    await page
      .getByRole('button', { name: 'Simulate reading (standard met)' })
      .click();
    await expect(
      page.getByText('Item reading marked', { exact: true }),
    ).toBeVisible();
    await page.getByRole('button', { name: 'Next item' }).click();
    await page
      .getByRole('button', { name: 'Simulate reading (retry needed)' })
      .click();
    await expect(
      page.getByText('Retry preview state', { exact: true }),
    ).toBeVisible();
    await page
      .getByRole('button', { name: 'Simulate reading (standard met)' })
      .click();
    await page.getByRole('button', { name: 'Finish Vocab Focus' }).click();
    await expect(
      page
        .getByText('Vocab Focus simulation finished', { exact: true })
        .first(),
    ).toBeVisible();
    await expect(
      page.getByText(
        'Session saved locally with Assessment pending status and null score until academic scoring formulas (O-03/O-06) are approved.',
        { exact: true },
      ),
    ).toBeVisible();
  });

  test('AI Conversation completes a simulated turn, barge-in and pending assessment journey', async ({
    page,
  }) => {
    await ensureStudent(page);
    await page.goto(
      '/app/learning/telephone-courtesy/reservation-call/conversation',
    );
    await page
      .getByRole('button', { name: 'Start Conversation simulation' })
      .click();
    await page.getByRole('button', { name: 'Simulate student speech' }).click();
    await expect(
      page.getByRole('button', { name: 'Interrupt Guest (barge-in)' }),
    ).toBeVisible();
    await page
      .getByRole('button', { name: 'Interrupt Guest (barge-in)' })
      .click();
    await expect(
      page.getByText('Guest interrupted (barge-in)', { exact: true }),
    ).toBeVisible();
    await page.getByRole('button', { name: 'Resume listening' }).click();
    await page.getByRole('button', { name: 'Finish conversation' }).click();
    await expect(
      page.getByText('Post-session assessment pending', { exact: true }),
    ).toBeVisible();
    await expect(
      page.getByText(
        'In production, rubric evaluation runs asynchronously after the call ends. This local simulation keeps the score unset (null) and records the attempt in your session history.',
        { exact: true },
      ),
    ).toBeVisible();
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
        text: 'No approved vocabulary reference set is configured for this scenario.',
      },
      {
        path: '/app/learning/menu-talk/menu-explanation/activity',
        text: 'No five-question Activity bank is configured for this scenario.',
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
          name: /Start .* simulation|Start 5-question/i,
        }),
      ).toHaveCount(0);
    }
  });

  test('practice causes no microphone, audio, WebSocket, storage or backend requests', async ({
    page,
  }) => {
    await ensureStudent(page);
    await collectPracticeEffects(page);
    const backendRequests: string[] = [];
    const socketRequests: string[] = [];
    page.on('request', (request) => {
      const url = new URL(request.url());
      if (url.pathname.startsWith('/api/')) {
        backendRequests.push(url.pathname);
      }
      if (url.protocol === 'ws:' || url.protocol === 'wss:') {
        socketRequests.push(url.href);
      }
    });
    await page.goto(
      '/app/learning/telephone-courtesy/reservation-call/activity',
    );
    await page
      .getByRole('button', { name: 'Start 5-question Activity' })
      .click();
    await page
      .getByRole('button', { name: 'Simulate question playback' })
      .click();
    await page.getByRole('button', { name: 'Simulate spoken answer' }).click();
    await page.getByRole('button', { name: 'End session early' }).click();
    await page
      .getByRole('dialog')
      .getByRole('button', { name: 'End session early' })
      .click();
    await expect(
      page.getByText('Activity ended early (manual finish)', { exact: true }),
    ).toBeVisible();
    const effects = await readPracticeEffects(page);
    expect(effects).toEqual({
      microphone: 0,
      mediaStream: 0,
      audioContext: 0,
      websocket: 0,
      storageWrites: 0,
    });
    expect(backendRequests).toEqual([]);
    expect(socketRequests).toEqual([]);
  });
});
