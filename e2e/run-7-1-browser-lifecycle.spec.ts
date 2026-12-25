import {
  devices,
  expect,
  test,
  type Locator,
  type Page,
  type Response,
  type WebSocketRoute,
} from '@playwright/test';
import { SQL } from 'bun';
import type { ChildProcessWithoutNullStreams } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { e2eDatabaseUrl } from '../tests/integration/helpers';
import { startTestSmtpServer } from '../tests/setup/test-smtp-server';
import { registerStudent, uniqueStudentEmail } from './support/auth';
import {
  startWorker,
  stopWorker,
  waitForResultStatus,
  waitForWorkerReady,
  workerEnv,
} from './support/run-3-1-h5r';

/**
 * Run 7.1 R7-18: browser lifecycle, duplicate-tab, network-flap and
 * mobile-like conversation coverage.
 *
 * All browser conditions here are simulated in the local deterministic E2E
 * environment: document visibility events, Playwright offline emulation,
 * WebSocket transport closure through a route proxy and a Pixel 7 viewport
 * descriptor with touch emulation. Nothing claims physical-device, real
 * network, real microphone or live-provider behavior.
 */

const CONVERSATION_DETAIL_PATH =
  '/app/learning/telephone-courtesy/reservation-call/conversation';
const LIVE_URL_PATTERN =
  /\/app\/learning\/telephone-courtesy\/reservation-call\/conversation\/live(\?|$)/;
const SESSION_CREATE_PATH = '/api/v1/sessions';
const PENDING_TITLE = 'Post-session assessment pending';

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

interface SessionDbRow {
  id: string;
  interactionStatus: string;
  endReason: string | null;
  stateRevision: number;
  assessmentStatus: string | null;
  assessmentCount: number;
  finalScore: string | null;
  creationKey: string;
}

let storedCookies: StoredCookie[] = [];
let studentEmail = '';

async function withSql<T>(work: (sql: SQL) => Promise<T>): Promise<T> {
  const sql = new SQL(e2eDatabaseUrl(), { max: 1 });
  try {
    return await work(sql);
  } finally {
    await sql.close({ timeout: 1 });
  }
}

/** Registers once per serial file and reuses the same session cookies. */
async function ensureStudent(page: Page): Promise<void> {
  // Deterministic offline microphone denial matches the existing simulated-turn
  // journey: no physical microphone is requested and the Student turn control
  // drives each synthetic provider turn.
  await page.context().addInitScript(() => {
    if (navigator.mediaDevices) {
      Object.defineProperty(navigator.mediaDevices, 'getUserMedia', {
        configurable: true,
        value: async () => {
          throw new DOMException('offline synthetic test', 'NotAllowedError');
        },
      });
    }
  });
  if (storedCookies.length === 0) {
    studentEmail = uniqueStudentEmail();
    await page.goto('/login');
    await registerStudent(page, 'QA Run 7.1 Lifecycle Student', studentEmail);
    await expect(page).toHaveURL(/\/app(\?|$)/);
    storedCookies = (await page.context().storageState()).cookies;
    return;
  }
  await page.context().addCookies(storedCookies);
  await page.goto('/app');
}

async function waitForSessionStatus(
  slug: string,
  expected: string,
  timeout = 15_000,
): Promise<SessionDbRow> {
  await expect
    .poll(async () => (await readSessionRow(slug))?.interactionStatus ?? null, {
      timeout,
    })
    .toBe(expected);
  const row = await readSessionRow(slug);
  if (!row) throw new Error(`session ${slug} missing after ${expected}`);
  return row;
}
async function readSessionRow(slug: string): Promise<SessionDbRow | null> {
  return withSql(async (sql) => {
    const rows = (await sql`
      SELECT session.id,
             session.interaction_status,
             session.end_reason,
             session.state_revision,
             session.creation_key,
             COUNT(assessment.id)::int AS assessment_count,
             MAX(assessment.status) AS assessment_status,
             MAX(assessment.final_score) AS final_score
        FROM app.practice_sessions AS session
        LEFT JOIN app.assessment_results AS assessment
          ON assessment.session_id = session.id
       WHERE session.slug = ${slug}
       GROUP BY session.id
       LIMIT 1
    `) as Array<{
      id: string;
      interaction_status: string;
      end_reason: string | null;
      state_revision: number;
      creation_key: string;
      assessment_count: number;
      assessment_status: string | null;
      final_score: string | null;
    }>;
    const row = rows[0];
    if (!row) return null;
    return {
      id: row.id,
      interactionStatus: row.interaction_status,
      endReason: row.end_reason,
      stateRevision: row.state_revision,
      creationKey: row.creation_key,
      assessmentCount: row.assessment_count,
      assessmentStatus: row.assessment_status,
      finalScore: row.final_score,
    };
  });
}

async function countConversationSessions(email: string): Promise<number> {
  return withSql(async (sql) => {
    const rows = (await sql`
      SELECT COUNT(*)::int AS count
        FROM app.practice_sessions AS session
        JOIN app.user_profiles AS profile ON profile.id = session.student_id
        JOIN app.users AS auth_user ON auth_user.id = profile.auth_user_id
       WHERE auth_user.email = ${email}
         AND session.activity_type = 'conversation'
    `) as Array<{ count: number }>;
    return rows[0]?.count ?? 0;
  });
}

function isCreateSessionResponse(response: Response): boolean {
  return (
    response.request().method() === 'POST' &&
    new URL(response.url()).pathname === SESSION_CREATE_PATH
  );
}

async function readCreatedSlug(response: Response): Promise<string> {
  expect(response.status()).toBe(201);
  const body = (await response.json()) as {
    summary?: { status?: { sessionSlug?: string } };
  };
  const slug = body.summary?.status?.sessionSlug;
  expect(slug).toBeTruthy();
  return slug!;
}

async function press(locator: Locator, touch: boolean): Promise<void> {
  if (touch) await locator.tap();
  else await locator.click();
}

function studentTurnButton(page: Page): Locator {
  return page.getByRole('button', { name: /^(Student turn|Your turn)$/ });
}

function bargeInButton(page: Page): Locator {
  return page.getByRole('button', {
    name: /^(Interrupt Guest \(barge-in\)|Interrupt)$/,
  });
}

function endCallButton(page: Page): Locator {
  return page.getByRole('button', { name: /^(End call|End)$/ });
}

async function openConversationAndStart(
  page: Page,
  options: { touch?: boolean } = {},
): Promise<string> {
  await page.goto(CONVERSATION_DETAIL_PATH);
  const created = page.waitForResponse(isCreateSessionResponse);
  await press(
    page.getByRole('button', { name: 'Start conversation' }),
    options.touch ?? false,
  );
  const response = await created;
  const slug = await readCreatedSlug(response);
  await expect(page).toHaveURL(LIVE_URL_PATTERN);
  await expect(
    page.getByText('Listening for student', { exact: true }),
  ).toBeVisible({ timeout: 15_000 });
  return slug;
}

async function openLiveUrlAndWait(
  page: Page,
  liveUrl: string,
): Promise<string> {
  const created = page.waitForResponse(isCreateSessionResponse);
  await page.goto(liveUrl);
  const response = await created;
  const slug = await readCreatedSlug(response);
  await expect(page).toHaveURL(LIVE_URL_PATTERN);
  await expect(
    page.getByText('Listening for student', { exact: true }),
  ).toBeVisible({ timeout: 15_000 });
  return slug;
}

async function waitForGuestReplyToFinish(page: Page): Promise<void> {
  await expect(bargeInButton(page)).toBeVisible({ timeout: 10_000 });
  await expect(
    page.getByText('Listening for student', { exact: true }),
  ).toBeVisible({ timeout: 15_000 });
}

async function finishConversationViaUi(
  page: Page,
  touch = false,
): Promise<void> {
  await press(endCallButton(page), touch);
  await press(page.getByRole('button', { name: 'Finish conversation' }), touch);
  await expect(
    page.getByText(PENDING_TITLE, { exact: true }).first(),
  ).toBeVisible({ timeout: 15_000 });
}

async function cancelConversationViaUi(
  page: Page,
  touch = false,
): Promise<void> {
  await press(endCallButton(page), touch);
  await press(page.getByRole('button', { name: 'Cancel session' }), touch);
  await expect(
    page.getByText('Session cancelled', { exact: true }).first(),
  ).toBeVisible({ timeout: 15_000 });
}

/** Simulated visibility event; not a physical tab-switch claim. */
async function simulateDocumentVisibility(
  page: Page,
  state: 'hidden' | 'visible',
): Promise<void> {
  await page.evaluate((nextState) => {
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      get: () => nextState,
    });
    Object.defineProperty(document, 'hidden', {
      configurable: true,
      get: () => nextState === 'hidden',
    });
    document.dispatchEvent(new Event('visibilitychange', { bubbles: true }));
  }, state);
}

interface BrowserSocketRecord {
  ws: WebSocket;
  events: Array<Record<string, unknown>>;
}

async function openRawConversationSocket(
  page: Page,
  key: string,
  url: string,
  ticket: string,
): Promise<void> {
  await page.evaluate(
    ({ socketKey, socketUrl, ticketValue }) =>
      new Promise<void>((resolve, reject) => {
        const holder = window as unknown as {
          __r71ConversationSockets?: Record<string, BrowserSocketRecord>;
        };
        const store = (holder.__r71ConversationSockets ??= {});
        const ws = new WebSocket(socketUrl, ['iserve.conversation.v1']);
        const record: BrowserSocketRecord = { ws, events: [] };
        store[socketKey] = record;
        const timer = window.setTimeout(
          () => reject(new Error('conversation socket ready timeout')),
          10_000,
        );
        ws.onopen = () => {
          ws.send(
            JSON.stringify({
              type: 'hello',
              sequence: '1',
              payload: {
                protocolVersion: '1.0',
                ticket: ticketValue,
                supportedInputFormats: [
                  {
                    codec: 'pcm_s16le',
                    sampleRateHz: 16_000,
                    channels: 1,
                    frameDurationMs: 100,
                  },
                ],
                supportedOutputFormats: [
                  {
                    codec: 'pcm_s16le',
                    sampleRateHz: 24_000,
                    channels: 1,
                    frameDurationMs: 100,
                  },
                ],
                resumeAfterServerSequence: null,
              },
            }),
          );
        };
        ws.onmessage = (event) => {
          if (typeof event.data !== 'string') return;
          const parsed = JSON.parse(event.data) as Record<string, unknown>;
          record.events.push(parsed);
          if (parsed.type === 'ready') {
            window.clearTimeout(timer);
            resolve();
          }
        };
        ws.onerror = () => {
          record.events.push({ type: '__socket_error' });
        };
        ws.onclose = (event) => {
          record.events.push({
            type: '__socket_close',
            code: event.code,
            reason: event.reason,
          });
          window.clearTimeout(timer);
          reject(
            new Error(
              `conversation socket closed before ready: ${event.code} ${event.reason}`,
            ),
          );
        };
      }),
    { socketKey: key, socketUrl: url, ticketValue: ticket },
  );
}

async function waitForSocketEvent(
  page: Page,
  key: string,
  type: string,
  code?: string,
): Promise<void> {
  await page.waitForFunction(
    ({ socketKey, eventType, problemCode }) => {
      const holder = window as unknown as {
        __r71ConversationSockets?: Record<string, BrowserSocketRecord>;
      };
      const record = holder.__r71ConversationSockets?.[socketKey];
      if (!record) return false;
      return record.events.some((event) => {
        if (event.type !== eventType) return false;
        if (problemCode === undefined) return true;
        const payload = event.payload as { code?: string } | undefined;
        return payload?.code === problemCode;
      });
    },
    { socketKey: key, eventType: type, problemCode: code },
    { timeout: 10_000 },
  );
}

async function readSocketEvent(
  page: Page,
  key: string,
  type: string,
): Promise<Record<string, unknown> | null> {
  return page.evaluate(
    ({ socketKey, eventType }) => {
      const holder = window as unknown as {
        __r71ConversationSockets?: Record<string, BrowserSocketRecord>;
      };
      const record = holder.__r71ConversationSockets?.[socketKey];
      return record?.events.find((event) => event.type === eventType) ?? null;
    },
    { socketKey: key, eventType: type },
  );
}

async function socketReadyState(page: Page, key: string): Promise<number> {
  return page.evaluate((socketKey) => {
    const holder = window as unknown as {
      __r71ConversationSockets?: Record<string, BrowserSocketRecord>;
    };
    return holder.__r71ConversationSockets?.[socketKey]?.ws.readyState ?? -1;
  }, key);
}

async function closeBrowserSocket(page: Page, key: string): Promise<void> {
  await page.evaluate((socketKey) => {
    const holder = window as unknown as {
      __r71ConversationSockets?: Record<string, BrowserSocketRecord>;
    };
    const ws = holder.__r71ConversationSockets?.[socketKey]?.ws;
    if (
      ws &&
      (ws.readyState === WebSocket.OPEN ||
        ws.readyState === WebSocket.CONNECTING)
    ) {
      ws.close(1000, 'test cleanup');
    }
  }, key);
}

test.describe.serial('Run 7.1 browser lifecycle and recovery', () => {
  test('backgrounding an active conversation and returning foreground keeps the same session usable', async ({
    page,
  }) => {
    test.setTimeout(60_000);
    await ensureStudent(page);
    const beforeCount = await countConversationSessions(studentEmail);
    const slug = await openConversationAndStart(page);
    expect(await countConversationSessions(studentEmail)).toBe(beforeCount + 1);
    expect((await readSessionRow(slug))?.interactionStatus).toBe('active');

    // Simulated background/foreground transition, not physical tab switching.
    await simulateDocumentVisibility(page, 'hidden');
    await expect
      .poll(() => page.evaluate(() => document.visibilityState))
      .toBe('hidden');
    expect((await readSessionRow(slug))?.interactionStatus).toBe('active');
    expect(await countConversationSessions(studentEmail)).toBe(beforeCount + 1);

    await simulateDocumentVisibility(page, 'visible');
    await expect
      .poll(() => page.evaluate(() => document.visibilityState))
      .toBe('visible');
    await expect(
      page.getByText('Listening for student', { exact: true }),
    ).toBeVisible();

    // The live socket remained usable after the simulated background period.
    await studentTurnButton(page).click();
    await waitForGuestReplyToFinish(page);
    await finishConversationViaUi(page);

    const finished = await waitForSessionStatus(slug, 'finished');
    expect(finished?.endReason).toBe('manual_finish');
    expect(finished?.assessmentCount).toBe(1);
    expect(await countConversationSessions(studentEmail)).toBe(beforeCount + 1);
  });

  test('duplicate tabs create independent conversations without shared state', async ({
    page,
  }) => {
    test.setTimeout(90_000);
    await ensureStudent(page);
    const beforeCount = await countConversationSessions(studentEmail);
    const slugA = await openConversationAndStart(page);
    const duplicate = await page.context().newPage();
    try {
      const slugB = await openLiveUrlAndWait(duplicate, page.url());
      expect(slugB).not.toBe(slugA);
      expect(await countConversationSessions(studentEmail)).toBe(
        beforeCount + 2,
      );
      await expect(
        duplicate.getByText('Listening for student', { exact: true }),
      ).toBeVisible();

      // Advancing tab A must not progress, interrupt or complete tab B.
      await studentTurnButton(page).click();
      await waitForGuestReplyToFinish(page);
      expect((await readSessionRow(slugA))?.interactionStatus).toBe('active');
      expect((await readSessionRow(slugB))?.interactionStatus).toBe('active');
      await expect(
        duplicate.getByRole('button', { name: /^(Student turn|Your turn)$/ }),
      ).toBeVisible();

      await finishConversationViaUi(page);
      await expect(
        duplicate.getByText('Listening for student', { exact: true }),
      ).toBeVisible();
      const finishedA = await waitForSessionStatus(slugA, 'finished');
      const activeB = await readSessionRow(slugB);
      expect(finishedA?.assessmentCount).toBe(1);
      expect(activeB?.interactionStatus).toBe('active');
      expect(activeB?.assessmentCount).toBe(0);

      await cancelConversationViaUi(duplicate);
      const cancelledB = await waitForSessionStatus(slugB, 'cancelled');
      expect(cancelledB?.assessmentCount).toBe(0);
      expect(await countConversationSessions(studentEmail)).toBe(
        beforeCount + 2,
      );
    } finally {
      await duplicate.close();
    }
  });

  test('duplicate connections to one logical session supersede the older tab', async ({
    page,
  }) => {
    test.setTimeout(60_000);
    await ensureStudent(page);
    await page.goto('/app');
    const origin = new URL(page.url()).origin;
    const created = await page.request.post('/api/v1/sessions', {
      headers: {
        origin,
        'idempotency-key': `r71-dup-session-${randomUUID()}`,
      },
      data: {
        unitSlug: 'telephone-courtesy',
        scenarioSlug: 'reservation-call',
        activityType: 'conversation',
      },
    });
    expect(created.status()).toBe(201);
    const createdBody = (await created.json()) as {
      summary: { status: { sessionSlug: string } };
    };
    const slug = createdBody.summary.status.sessionSlug;
    const tickets: Array<{ url: string; ticket: string }> = [];
    for (let index = 0; index < 2; index += 1) {
      const issued = await page.request.post(
        `/api/v1/sessions/${slug}/conversation/ticket`,
        { headers: { origin } },
      );
      expect(issued.status()).toBe(200);
      tickets.push((await issued.json()) as { url: string; ticket: string });
    }

    const second = await page.context().newPage();
    try {
      await second.goto('/app');
      await openRawConversationSocket(
        page,
        'first',
        tickets[0]!.url,
        tickets[0]!.ticket,
      );
      await openRawConversationSocket(
        second,
        'second',
        tickets[1]!.url,
        tickets[1]!.ticket,
      );

      await waitForSocketEvent(page, 'first', 'error', 'INVALID_TRANSITION');
      await waitForSocketEvent(page, 'first', '__socket_close');
      const firstClose = await readSocketEvent(page, 'first', '__socket_close');
      expect(firstClose?.code).toBe(1008);
      expect(await socketReadyState(second, 'second')).toBe(1);
      expect((await readSessionRow(slug))?.interactionStatus).toBe('active');

      const detail = await page.request.get(`/api/v1/sessions/${slug}`);
      expect(detail.ok()).toBe(true);
      const cancelled = await page.request.post(
        `/api/v1/sessions/${slug}/cancel`,
        { headers: { 'if-match': detail.headers()['etag'] ?? '' } },
      );
      expect(cancelled.status()).toBe(200);
      expect((await readSessionRow(slug))?.interactionStatus).toBe('cancelled');
    } finally {
      await closeBrowserSocket(page, 'first').catch(() => {});
      await closeBrowserSocket(second, 'second').catch(() => {});
      await second.close();
    }
  });

  test('concurrent session creation, rapid turns and repeated finishes keep one record', async ({
    page,
  }) => {
    test.setTimeout(90_000);
    await ensureStudent(page);
    const payload = {
      unitSlug: 'telephone-courtesy',
      scenarioSlug: 'reservation-call',
      activityType: 'conversation',
    };

    // Simulated duplicate tabs submitting the same creation intent at once.
    const creationKey = `r71-concurrent-create-${randomUUID()}`;
    const concurrentCreate = await page.evaluate(
      async ({ key, body }) => {
        const responses = await Promise.all(
          Array.from({ length: 4 }, () =>
            fetch('/api/v1/sessions', {
              method: 'POST',
              headers: {
                'content-type': 'application/json',
                'idempotency-key': key,
              },
              body: JSON.stringify(body),
            }),
          ),
        );
        return Promise.all(
          responses.map(async (response) => {
            const parsed = (await response.json().catch(() => null)) as {
              summary?: { status?: { sessionSlug?: string } };
            } | null;
            return {
              status: response.status,
              slug: parsed?.summary?.status?.sessionSlug ?? null,
              etag: response.headers.get('etag'),
            };
          }),
        );
      },
      { key: creationKey, body: payload },
    );
    for (const result of concurrentCreate) {
      expect(result.status).toBe(201);
    }
    const createdSlugs = new Set(concurrentCreate.map((result) => result.slug));
    expect(createdSlugs.size).toBe(1);
    const creationRows = await withSql(async (sql) => {
      const rows = (await sql`
        SELECT COUNT(*)::int AS count
          FROM app.practice_sessions
         WHERE creation_key = ${creationKey}
      `) as Array<{ count: number }>;
      return rows[0]?.count ?? 0;
    });
    expect(creationRows).toBe(1);
    const createdSlug = concurrentCreate[0]!.slug!;
    const createdEtag = concurrentCreate[0]!.etag ?? '';
    const cancelCreated = await page.request.post(
      `/api/v1/sessions/${createdSlug}/cancel`,
      { headers: { 'if-match': createdEtag } },
    );
    expect(cancelCreated.status()).toBe(200);

    // Rapid repeated student turn submissions produce one turn per intent.
    const turnSlug = await openConversationAndStart(page);
    for (let index = 0; index < 3; index += 1) {
      await studentTurnButton(page).click();
    }
    await expect(
      page.getByRole('button', { name: '0/1 Objectives' }),
    ).toBeVisible({ timeout: 15_000 });
    await expect
      .poll(
        async () => {
          const detail = await page.request.get(`/api/v1/sessions/${turnSlug}`);
          const body = (await detail.json()) as {
            progress?: {
              studentTurnCount?: number;
              interruptionCount?: number;
            };
          };
          return {
            turns: body.progress?.studentTurnCount,
            interruptions: body.progress?.interruptionCount,
          };
        },
        { timeout: 10_000 },
      )
      .toEqual({ turns: 3, interruptions: 0 });
    await finishConversationViaUi(page);
    const rapidTurnRow = await waitForSessionStatus(turnSlug, 'finished');
    expect(rapidTurnRow?.assessmentCount).toBe(1);

    // Concurrent finalization attempts with the same ETag: one transition and
    // stale conflicts for the duplicates, never duplicate assessment rows.
    const finishSlug = await page.evaluate(
      async ({ key, body }) => {
        const response = await fetch('/api/v1/sessions', {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            'idempotency-key': key,
          },
          body: JSON.stringify(body),
        });
        const parsed = (await response.json()) as {
          summary: { status: { sessionSlug: string } };
        };
        if (response.status !== 201) {
          throw new Error(`session creation failed: ${response.status}`);
        }
        return parsed.summary.status.sessionSlug;
      },
      { key: `r71-concurrent-finish-${randomUUID()}`, body: payload },
    );
    const detailBefore = await page.request.get(
      `/api/v1/sessions/${finishSlug}`,
    );
    const etagBefore = detailBefore.headers()['etag'];
    expect(etagBefore).toBeTruthy();
    const concurrentFinish = await page.evaluate(
      async ({ slug, etag }) => {
        const send = async () => {
          const response = await fetch(`/api/v1/sessions/${slug}/finish`, {
            method: 'POST',
            headers: {
              'content-type': 'application/json',
              'if-match': etag,
            },
            body: '{}',
          });
          const body = (await response.json().catch(() => null)) as {
            code?: string;
          } | null;
          return {
            status: response.status,
            code: body?.code ?? null,
            etag: response.headers.get('etag'),
          };
        };
        return Promise.all([send(), send(), send()]);
      },
      { slug: finishSlug, etag: etagBefore! },
    );
    const accepted = concurrentFinish.filter((result) => result.status === 202);
    const stale = concurrentFinish.filter((result) => result.status === 412);
    expect(accepted).toHaveLength(1);
    expect(stale).toHaveLength(2);
    for (const staleResult of stale) {
      expect(staleResult.code).toBe('STALE_VERSION');
    }
    const detailAfter = await page.request.get(
      `/api/v1/sessions/${finishSlug}`,
    );
    const etagAfter = detailAfter.headers()['etag'];
    expect(etagAfter).toBeTruthy();
    const repeatedFinish = await page.evaluate(
      async ({ slug, etag }) => {
        const send = async () => {
          const response = await fetch(`/api/v1/sessions/${slug}/finish`, {
            method: 'POST',
            headers: {
              'content-type': 'application/json',
              'if-match': etag,
            },
            body: '{}',
          });
          return {
            status: response.status,
            etag: response.headers.get('etag'),
          };
        };
        return Promise.all([send(), send()]);
      },
      { slug: finishSlug, etag: etagAfter! },
    );
    for (const result of repeatedFinish) {
      expect(result.status).toBe(202);
    }
    expect(new Set(repeatedFinish.map((result) => result.etag)).size).toBe(1);
    const finishedRow = await waitForSessionStatus(finishSlug, 'finished');
    expect(finishedRow?.assessmentCount).toBe(1);
  });

  test('mobile-sized viewport with touch emulation completes the conversation journey', async ({
    browser,
    baseURL,
  }) => {
    test.setTimeout(90_000);
    if (!baseURL) throw new Error('baseURL fixture is required');
    const mobileContext = await browser.newContext({
      ...devices['Pixel 7'],
      baseURL,
    });
    const mobilePage = await mobileContext.newPage();
    try {
      await ensureStudent(mobilePage);
      const viewport = mobilePage.viewportSize();
      expect(viewport).toEqual(devices['Pixel 7'].viewport);
      expect(
        await mobilePage.evaluate(() => navigator.maxTouchPoints),
      ).toBeGreaterThan(0);
      expect(
        await mobilePage.evaluate(
          () => window.matchMedia('(pointer: coarse)').matches,
        ),
      ).toBe(true);

      const slug = await openConversationAndStart(mobilePage, { touch: true });
      await expect
        .poll(() =>
          mobilePage.evaluate(
            () => document.documentElement.scrollWidth <= window.innerWidth + 1,
          ),
        )
        .toBe(true);

      // Primary live-stage touch targets remain at least 44px square.
      for (const name of [
        'Exit',
        /^Toggle live captions:/,
        /Objectives, Listed objectives$/,
      ] as const) {
        const control = mobilePage.getByRole('button', { name });
        const box = await control.boundingBox();
        expect(box, `missing mobile control ${String(name)}`).not.toBeNull();
        expect(box!.height).toBeGreaterThanOrEqual(43.5);
        expect(box!.width).toBeGreaterThanOrEqual(43.5);
      }

      await studentTurnButton(mobilePage).tap();
      await expect(bargeInButton(mobilePage)).toBeVisible({ timeout: 10_000 });
      await expect(
        mobilePage.getByText('Listening for student', { exact: true }),
      ).toBeVisible({ timeout: 15_000 });
      await finishConversationViaUi(mobilePage, true);
      await expect
        .poll(() =>
          mobilePage.evaluate(
            () => document.documentElement.scrollWidth <= window.innerWidth + 1,
          ),
        )
        .toBe(true);
      const row = await waitForSessionStatus(slug, 'finished');
      expect(row?.assessmentCount).toBe(1);
    } finally {
      await mobileContext.close();
    }
  });

  test('temporary disconnect, repeated network flaps and recovery keep one consistent result', async ({
    page,
  }) => {
    test.setTimeout(180_000);
    await ensureStudent(page);
    const serverRoutes: WebSocketRoute[] = [];
    // Route proxy lets the test sever the transport without changing app code.
    await page.routeWebSocket(/\/ws\/v1\/conversation\//, (socket) => {
      serverRoutes.push(socket.connectToServer());
    });
    const slug = await openConversationAndStart(page);
    await studentTurnButton(page).click();
    await waitForGuestReplyToFinish(page);
    await studentTurnButton(page).click();
    await waitForGuestReplyToFinish(page);

    // Simulated network loss: go offline and sever the active transport.
    await page.context().setOffline(true);
    await expect.poll(() => page.evaluate(() => navigator.onLine)).toBe(false);
    const activeRoute = serverRoutes.at(-1);
    expect(activeRoute).toBeTruthy();
    await activeRoute!.close();
    await expect
      .poll(async () => (await readSessionRow(slug))?.interactionStatus, {
        timeout: 10_000,
      })
      .toBe('interrupted');
    const interrupted = await readSessionRow(slug);
    expect(interrupted?.endReason).toBeNull();
    expect(interrupted?.assessmentCount).toBe(0);

    // Bounded automatic retries fail while offline and then hand control back.
    await expect(
      page.getByText('Connection lost', { exact: true }),
    ).toBeVisible({ timeout: 45_000 });

    // Repeated flaps while interrupted preserve the interrupted state.
    for (let cycle = 0; cycle < 2; cycle += 1) {
      await page.context().setOffline(false);
      await expect.poll(() => page.evaluate(() => navigator.onLine)).toBe(true);
      await page.context().setOffline(true);
      await expect
        .poll(() => page.evaluate(() => navigator.onLine))
        .toBe(false);
      expect((await readSessionRow(slug))?.interactionStatus).toBe(
        'interrupted',
      );
    }
    await page.context().setOffline(false);
    await expect.poll(() => page.evaluate(() => navigator.onLine)).toBe(true);

    // Recovery: the student reconnects the same session, then ends it.
    await page.getByRole('button', { name: 'Try again' }).click();
    await expect(
      page.getByText('Listening for student', { exact: true }),
    ).toBeVisible({ timeout: 20_000 });
    await finishConversationViaUi(page);
    const pendingRow = await waitForSessionStatus(slug, 'finished');
    expect(pendingRow?.endReason).toBe('manual_finish');
    expect(pendingRow?.assessmentCount).toBe(1);

    // Duplicate finalization while pending stays idempotent.
    const pendingDetail = await page.request.get(`/api/v1/sessions/${slug}`);
    const pendingEtag = pendingDetail.headers()['etag'];
    expect(pendingEtag).toBeTruthy();
    const repeatedPendingFinish = await page.evaluate(
      async ({ targetSlug, etag }) => {
        const send = async () => {
          const response = await fetch(
            `/api/v1/sessions/${targetSlug}/finish`,
            {
              method: 'POST',
              headers: {
                'content-type': 'application/json',
                'if-match': etag,
              },
              body: '{}',
            },
          );
          return {
            status: response.status,
            etag: response.headers.get('etag'),
          };
        };
        return Promise.all([send(), send()]);
      },
      { targetSlug: slug, etag: pendingEtag! },
    );
    for (const result of repeatedPendingFinish) {
      expect(result.status).toBe(202);
    }
    expect(
      new Set(repeatedPendingFinish.map((result) => result.etag)).size,
    ).toBe(1);
    expect((await readSessionRow(slug))?.assessmentCount).toBe(1);

    const statusPath = `/api/v1/sessions/${slug}/status`;
    const isStatusResponse = (response: Response) =>
      new URL(response.url()).pathname === statusPath &&
      response.status() === 200;
    const firstPoll = page.waitForResponse(isStatusResponse, {
      timeout: 10_000,
    });
    await firstPoll;

    // Repeated network flaps while assessment is pending pause and resume
    // the shared polling loop without a page reload.
    for (let cycle = 0; cycle < 2; cycle += 1) {
      await page.context().setOffline(true);
      await expect
        .poll(() => page.evaluate(() => navigator.onLine))
        .toBe(false);
      const resumedPoll = page.waitForResponse(isStatusResponse, {
        timeout: 10_000,
      });
      await page.context().setOffline(false);
      await expect.poll(() => page.evaluate(() => navigator.onLine)).toBe(true);
      await resumedPoll;
    }

    let smtp: { port: number; close: () => Promise<void> } | null = null;
    let worker: ChildProcessWithoutNullStreams | null = null;
    try {
      await page.context().setOffline(true);
      await expect
        .poll(() => page.evaluate(() => navigator.onLine))
        .toBe(false);
      smtp = await startTestSmtpServer();
      worker = startWorker(workerEnv(String(smtp.port)));
      await waitForWorkerReady(worker);
      const result = await waitForResultStatus(
        slug,
        ['completed', 'withheld', 'failed'],
        60_000,
      );
      expect(result.status).toBe('completed');
      const completedRow = await readSessionRow(slug);
      expect(completedRow?.interactionStatus).toBe('finished');
      expect(completedRow?.assessmentStatus).toBe('completed');
      expect(completedRow?.assessmentCount).toBe(1);
      expect(completedRow?.finalScore).not.toBeNull();

      const finalPoll = page.waitForResponse(isStatusResponse, {
        timeout: 15_000,
      });
      await page.context().setOffline(false);
      await expect.poll(() => page.evaluate(() => navigator.onLine)).toBe(true);
      await finalPoll;
      await expect(
        page.getByText('Assessed', { exact: true }).first(),
      ).toBeVisible({ timeout: 20_000 });

      const liveScore = page.getByText(/Assessment:\s*[\d.]+\s*\/\s*100/);
      await expect(liveScore.first()).toBeVisible({ timeout: 15_000 });
      const liveScoreText = await liveScore.first().innerText();
      const liveScoreMatch = liveScoreText.match(
        /Assessment:\s*([\d.]+)\s*\/\s*100/,
      );
      expect(liveScoreMatch?.[1]).toBeTruthy();
      expect(Number(liveScoreMatch![1])).toBeCloseTo(
        Number(completedRow!.finalScore),
        6,
      );

      const resultResponse = await page.request.get(
        `/api/v1/sessions/${slug}/result`,
      );
      expect(resultResponse.status()).toBe(200);
      const resultBody = (await resultResponse.json()) as {
        session?: { status?: { interactionStatus?: string } };
        assessment?: { status?: string; finalScore?: string | null };
      };
      expect(resultBody.session?.status?.interactionStatus).toBe('finished');
      expect(resultBody.assessment?.status).toBe('completed');
      expect(Number(resultBody.assessment?.finalScore)).toBeCloseTo(
        Number(completedRow!.finalScore),
        6,
      );

      // Terminal assessment stops the polling loop, so duplicate finalize
      // requests cannot create another persisted result.
      const completedDetail = await page.request.get(
        `/api/v1/sessions/${slug}`,
      );
      const completedEtag = completedDetail.headers()['etag'];
      const repeatedCompletedFinish = await page.evaluate(
        async ({ targetSlug, etag }) => {
          const send = async () => {
            const response = await fetch(
              `/api/v1/sessions/${targetSlug}/finish`,
              {
                method: 'POST',
                headers: {
                  'content-type': 'application/json',
                  'if-match': etag,
                },
                body: '{}',
              },
            );
            return {
              status: response.status,
              etag: response.headers.get('etag'),
            };
          };
          return Promise.all([send(), send()]);
        },
        { targetSlug: slug, etag: completedEtag! },
      );
      for (const result of repeatedCompletedFinish) {
        expect(result.status).toBe(202);
      }
      expect(
        new Set(repeatedCompletedFinish.map((result) => result.etag)).size,
      ).toBe(1);
      const afterRepeats = await readSessionRow(slug);
      expect(afterRepeats?.assessmentCount).toBe(1);
      expect(afterRepeats?.finalScore).toBe(completedRow?.finalScore);

      const expectedFormatted = Number(
        Number(completedRow!.finalScore).toFixed(3),
      ).toString();
      await page.goto(`/app/history/${slug}`);
      await expect(
        page.getByText('Assessed', { exact: true }).first(),
      ).toBeVisible({ timeout: 20_000 });
      await expect(
        page.getByText(expectedFormatted, { exact: true }).first(),
      ).toBeVisible();
    } finally {
      if (worker) await stopWorker(worker);
      if (smtp) await smtp.close();
    }
  });
});
