import { expect, test, type Page } from '@playwright/test';
import { registerStudent, uniqueStudentEmail } from './support/auth';
import {
  seedDemoSessionsForStudent,
  type DemoSessionSlugMap,
} from './support/seed-learning';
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
let demoSlugs: DemoSessionSlugMap | null = null;

async function ensureStudent(page: Page): Promise<DemoSessionSlugMap> {
  if (studentCookies.length === 0 || !demoSlugs) {
    const email = uniqueStudentEmail();
    await registerStudent(page, 'QA Activity Student', email);
    demoSlugs = await seedDemoSessionsForStudent(email);
    studentCookies = (await page.context().storageState()).cookies;
    return demoSlugs;
  }
  await page.context().addCookies(studentCookies);
  return demoSlugs;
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

    const slotNav = page.locator('main nav').first();
    const slotLabels: string[] = [];
    for (let position = 1; position <= 5; position += 1) {
      const slotButton = slotNav.getByRole('button').nth(position - 1);
      await slotButton.click();
      await expect(
        page.getByRole('heading', { name: `Question ${position} of 5` }),
      ).toBeVisible();
      slotLabels.push((await slotButton.textContent())?.trim() ?? '');
      await page
        .getByRole('button', { name: 'Simulate spoken answer' })
        .click();
    }
    expect(slotLabels).toHaveLength(5);
    expect(new Set(slotLabels).size).toBe(5);

    await page.getByRole('button', { name: 'Submit all 5 answers' }).click();
    await expect(
      page.getByText('Post-session assessment pending', { exact: true }),
    ).toBeVisible();
    await expect(
      page
        .getByText(
          'Assessment runs after the session ends. The score will appear in your history once evaluation is complete.',
          { exact: true },
        )
        .first(),
    ).toBeVisible();

    await page.getByRole('link', { name: 'View session in history' }).click();
    await expect(page).toHaveURL(/\/app\/history\/ses-[A-Za-z0-9_-]{22,}/);
    await expect(
      page.getByText(
        'Assessment is pending or still processing. No score has been computed.',
        { exact: true },
      ),
    ).toBeVisible();
    await expect(
      page.getByText('No score recorded', { exact: true }).first(),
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
    const slugs = await ensureStudent(page);
    await page.goto(`/app/history/${slugs.activity}`);
    await expect(
      page.getByRole('heading', { name: 'AI Activity question slots' }),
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
  });

  test('independent results keep numeric zero distinct from pending, failed and withheld', async ({
    page,
  }) => {
    const slugs = await ensureStudent(page);
    await page.goto(`/app/history/${slugs.zero}`);
    await expect(
      page.getByText(
        'Numeric 0 is an assessed result and remains distinct from withheld, pending, or failed outcomes.',
        { exact: true },
      ),
    ).toBeVisible();
    await expect(page.getByText('0', { exact: true }).first()).toBeVisible();

    await page.goto(`/app/history/${slugs.pending}`);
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

    await page.goto(`/app/history/${slugs.failed}`);
    await expect(
      page.getByText(
        'This attempt encountered a technical or assessment failure. Technical failures are kept separate from numeric zero scores.',
        { exact: true },
      ),
    ).toBeVisible();

    await page.goto(`/app/history/${slugs.vocab}`);
    await expect(
      page.getByText(
        'Assessment is withheld because there is not enough evidence for a reliable score.',
        {
          exact: true,
        },
      ),
    ).toBeVisible();

    await page.goto('/app/history');
    await expect(
      page.getByText(
        'Independent counts across your sessions. Failed, cancelled, pending, and withheld attempts are never converted to zero.',
        { exact: true },
      ),
    ).toBeVisible();
  });

  test('Vocab Focus completes a simulated reference-text journey without inventing a score', async ({
    page,
  }) => {
    await ensureStudent(page);
    await page.goto('/app/learning/menu-talk/menu-explanation/vocab-focus');
    await page.getByRole('button', { name: 'Start Vocab Focus' }).click();
    await expect(
      page.getByRole('heading', { name: 'Item 1 of 3' }),
    ).toBeVisible();
    await page.getByRole('button', { name: 'Simulate reading' }).click();
    await expect(
      page.getByText('Reading passed', { exact: true }),
    ).toBeVisible();

    await page.getByRole('button', { name: 'Next item' }).click();
    await expect(
      page.getByRole('heading', { name: 'Item 2 of 3' }),
    ).toBeVisible();
    await page.getByRole('button', { name: 'Simulate reading' }).click();
    await expect(
      page.getByText('Reading passed', { exact: true }),
    ).toBeVisible();

    await page.getByRole('button', { name: 'Next item' }).click();
    await expect(
      page.getByRole('heading', { name: 'Item 3 of 3' }),
    ).toBeVisible();
    await page.getByRole('button', { name: 'Simulate reading' }).click();
    await expect(
      page.getByText('Reading passed', { exact: true }),
    ).toBeVisible();

    await page.getByRole('button', { name: 'Finish Vocab Focus' }).click();
    await expect(
      page.getByText(/Vocab Focus finished|Post-session assessment pending/),
    ).toBeVisible();
  });

  test('AI Conversation creates a session and completes cleanly when finished', async ({
    page,
  }) => {
    await ensureStudent(page);
    await page.goto(
      '/app/learning/telephone-courtesy/reservation-call/conversation',
    );
    await page.getByRole('button', { name: 'Start conversation' }).click();
    const finishButton = page.getByRole('button', {
      name: 'Finish conversation',
    });
    await expect(finishButton).toBeVisible();
    await finishButton.click();
    await expect(
      page.getByText('Post-session assessment pending', { exact: true }),
    ).toBeVisible();
    await expect(
      page
        .getByText(
          'Assessment runs after the session ends. The score will appear in your history once evaluation is complete.',
          { exact: true },
        )
        .first(),
    ).toBeVisible();
    await expect(
      page.getByRole('link', { name: 'View session in history' }),
    ).toHaveAttribute('href', /\/app\/history\/ses-[A-Za-z0-9_-]{22,}/);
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
          name: /Start conversation|Start 5-question|Start Vocab Focus/i,
        }),
      ).toHaveCount(0);
    }
  });

  test('AI Activity practice uses no microphone, WebSocket or browser storage writes when cancelling', async ({
    page,
  }) => {
    await ensureStudent(page);
    await collectPracticeEffects(page);
    const socketRequests: string[] = [];
    page.on('request', (request) => {
      const url = new URL(request.url());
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
    await page.getByRole('button', { name: 'Play question audio' }).click();
    await page.getByRole('button', { name: 'Simulate spoken answer' }).click();
    await page.getByRole('button', { name: 'Cancel session' }).click();
    await page
      .getByRole('dialog')
      .getByRole('button', { name: 'Confirm cancel' })
      .click();
    await expect(
      page.getByText('Practice session cancelled', { exact: true }).first(),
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
  });
});
