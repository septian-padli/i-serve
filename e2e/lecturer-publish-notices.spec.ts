import { expect, test, type Page } from '@playwright/test';
import {
  LECTURER_EMAIL,
  LECTURER_PASSWORD,
  requireEnv,
} from './support/accounts';
import { signIn } from './support/auth';

const SCENARIO_PATH =
  '/admin/learning/telephone-courtesy/scenarios/reservation-call';

interface State {
  hasDraft: boolean;
  enabled: boolean;
}

/**
 * Presents one publication state in the browser only: every publication
 * requirement is met and the shared fixture is never written.
 */
async function openConversationTab(page: Page, state: State): Promise<void> {
  await page.route('**/activities/conversation', async (route) => {
    if (route.request().method() !== 'GET') return route.continue();
    const response = await route.fetch();
    const body = (await response.json()) as {
      published: unknown;
      draft: unknown;
    };
    const version = body.published ?? body.draft;
    await route.fulfill({
      response,
      json: {
        ...body,
        enabled: state.enabled,
        published: version,
        draft: state.hasDraft ? version : null,
      },
    });
  });
  await page.route('**/activities/conversation/readiness', async (route) => {
    await route.fulfill({
      json: {
        ready: true,
        activities: [{ activityType: 'conversation', ready: true, issues: [] }],
      },
    });
  });

  await page.goto('/login');
  await signIn(
    page,
    requireEnv(LECTURER_EMAIL, 'BOOTSTRAP_LECTURER_EMAIL'),
    requireEnv(LECTURER_PASSWORD, 'BOOTSTRAP_LECTURER_PASSWORD'),
  );
  await expect(page).toHaveURL(/\/admin(\?|$)/);
  await page.goto(SCENARIO_PATH);
  await page.getByRole('tab', { name: /Meet the Guest/ }).click();
  await expect(page.locator('#conv-initiator')).toBeVisible();
}

const readyToast = (page: Page) =>
  page.locator('[data-sonner-toast]', { hasText: 'Ready to publish' });
const inactiveNotice = (page: Page) =>
  page.getByText('Published, but not visible to students');

test('an unpublished draft that is ready is announced by a toast only', async ({
  page,
}) => {
  await openConversationTab(page, { hasDraft: true, enabled: true });

  await expect(readyToast(page)).toBeVisible();
  await expect(
    page.getByRole('tabpanel').getByText('Ready to publish'),
  ).toHaveCount(0);
  await expect(inactiveNotice(page)).toHaveCount(0);
});

test('a published activity without a draft announces nothing', async ({
  page,
}) => {
  await openConversationTab(page, { hasDraft: false, enabled: true });

  await expect(readyToast(page)).toHaveCount(0);
  await expect(inactiveNotice(page)).toHaveCount(0);
});

test('a published activity that is switched off says students cannot see it', async ({
  page,
}) => {
  await openConversationTab(page, { hasDraft: false, enabled: false });

  await expect(inactiveNotice(page)).toBeVisible();
  await expect(readyToast(page)).toHaveCount(0);
});
