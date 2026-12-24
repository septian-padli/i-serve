import { expect, test } from '@playwright/test';
import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { registerStudent, signIn, uniqueStudentEmail } from './support/auth';
import {
  LECTURER_EMAIL,
  LECTURER_PASSWORD,
  requireEnv,
} from './support/accounts';
import { e2eDatabaseUrl } from '../tests/integration/helpers';

function baseUrlForWorker(): string {
  const port = process.env.E2E_PORT ?? '3100';
  return process.env.E2E_BASE_URL ?? `http://127.0.0.1:${port}`;
}

function startWorker(): ChildProcessWithoutNullStreams {
  const secret = process.env.BETTER_AUTH_SECRET;
  if (!secret) throw new Error('BETTER_AUTH_SECRET is required for E2E worker');
  return spawn('bun', ['scripts/runtime/start-worker.ts'], {
    cwd: process.cwd(),
    env: {
      NODE_ENV: process.env.NODE_ENV ?? 'test',
      PATH: process.env.PATH ?? '',
      HOME: process.env.HOME ?? '',
      TMPDIR: process.env.TMPDIR ?? '',
      TMP: process.env.TMP ?? '',
      TEMP: process.env.TEMP ?? '',
      TZ: process.env.TZ ?? '',
      LANG: process.env.LANG ?? '',
      LC_ALL: process.env.LC_ALL ?? '',
      DATABASE_URL: e2eDatabaseUrl(),
      BETTER_AUTH_SECRET: secret,
      BETTER_AUTH_URL: baseUrlForWorker(),
      ...(process.env.TEMPORARY_EVIDENCE_DIR
        ? { TEMPORARY_EVIDENCE_DIR: process.env.TEMPORARY_EVIDENCE_DIR }
        : {}),
      ASSET_STORAGE_DRIVER: 'mock',
      AI_PROVIDER_MODE: 'mock',
      AI_LIVE_MODE: 'mock',
      AI_EVALUATOR_MODE: 'mock',
      AI_SPEECH_MODE: 'mock',
      AI_TTS_MODE: 'mock',
      GEMINI_API_KEY: '',
      GEMINI_LIVE_MODEL: '',
      GEMINI_EVALUATOR_MODEL: '',
      GEMINI_TTS_MODEL: '',
      AZURE_SPEECH_KEY: '',
      AZURE_SPEECH_REGION: '',
      AZURE_SPEECH_ENDPOINT: '',
      ENABLE_QUEUE_DISPATCH: 'false',
      SMTP_HOST: '127.0.0.1',
      SMTP_PORT: '1',
      SMTP_SECURE: 'false',
      SMTP_USER: 'e2e',
      SMTP_PASSWORD: 'e2e',
      EMAIL_FROM_NAME: 'i-serve e2e',
      EMAIL_FROM_ADDRESS: 'noreply@example.test',
      ISERVE_E2E_SPEECH_FIXTURES: 'true',
      ASSESSMENT_RECONCILE_INTERVAL_MS: '250',
      LOG_LEVEL: 'info',
    },
    stdio: 'pipe',
  });
}

function waitForWorkerReady(
  worker: ChildProcessWithoutNullStreams,
): Promise<void> {
  return new Promise((resolve, reject) => {
    let output = '';
    const timer = setTimeout(() => {
      cleanup();
      reject(new Error(`Worker readiness timed out: ${output.slice(-500)}`));
    }, 20_000);
    const onData = (chunk: Buffer) => {
      output += chunk.toString('utf8');
      if (output.includes('Background worker ready')) {
        cleanup();
        resolve();
      }
    };
    const onExit = (code: number | null) => {
      cleanup();
      reject(
        new Error(
          `Worker exited before ready (${code}): ${output.slice(-500)}`,
        ),
      );
    };
    const cleanup = () => {
      clearTimeout(timer);
      worker.stdout.off('data', onData);
      worker.stderr.off('data', onData);
      worker.off('exit', onExit);
    };
    worker.stdout.on('data', onData);
    worker.stderr.on('data', onData);
    worker.once('exit', onExit);
  });
}

async function stopWorker(
  worker: ChildProcessWithoutNullStreams,
): Promise<void> {
  if (worker.exitCode !== null) return;
  worker.kill('SIGTERM');
  const exited = new Promise<void>((resolve) => {
    worker.once('exit', () => resolve());
  });
  const timedOut = await Promise.race([
    exited.then(() => false),
    new Promise<boolean>((resolve) => setTimeout(() => resolve(true), 5_000)),
  ]);
  if (timedOut && worker.exitCode === null) {
    worker.kill('SIGKILL');
    await exited;
  }
}

test.describe.serial('RUN 2.1 worker-produced Conversation result', () => {
  test('student sees worker result without reload, history and lecturer agree, and another student is denied', async ({
    browser,
    page,
  }) => {
    test.setTimeout(90_000);
    const email = uniqueStudentEmail();
    await registerStudent(page, 'QA Worker Journey Student', email);

    await page.goto(
      '/app/learning/telephone-courtesy/reservation-call/conversation',
    );
    await page.getByRole('button', { name: 'Start conversation' }).click();
    await expect(page).toHaveURL(/\/conversation\/live(\?|$)/);
    const studentTurn = page.getByRole('button', { name: 'Student turn' });
    await studentTurn.click();
    await expect(
      page.getByRole('button', { name: 'Interrupt Guest (barge-in)' }),
    ).toBeVisible();
    await studentTurn.click();
    await page.getByRole('button', { name: 'End call' }).click();
    await page.getByRole('button', { name: 'Finish conversation' }).click();
    await expect(
      page
        .getByText('Post-session assessment pending', { exact: true })
        .first(),
    ).toBeVisible();
    await expect(
      page.getByText(
        'Assessment runs after the session ends. The score will appear in your history once evaluation is complete.',
        { exact: true },
      ),
    ).toBeVisible();

    let slug = '';
    const worker = startWorker();
    try {
      await waitForWorkerReady(worker);
      const liveUrl = page.url();
      await expect(
        page.getByText(/Assessment:\s*60\.8333*\s*\/\s*100/),
      ).toBeVisible({ timeout: 30_000 });
      expect(page.url()).toBe(liveUrl);
      await expect(
        page.getByText(
          'Review your session outcome below before opening full details in History.',
          { exact: true },
        ),
      ).toBeVisible();
      await expect(
        page.getByText('Post-session assessment pending', { exact: true }),
      ).toHaveCount(0);

      const historyLink = page.getByRole('link', {
        name: 'View session in history',
      });
      await expect(historyLink).toBeVisible();
      const href = await historyLink.getAttribute('href');
      expect(href).toMatch(/\/app\/history\/[^/?]+/);
      slug = href!.split('/').filter(Boolean).pop()!.split('?')[0]!;
      await historyLink.click();
      await expect(page).toHaveURL(new RegExp(`/app/history/${slug}`));
      await expect(
        page.getByRole('heading', { name: 'Taking a Reservation by Phone' }),
      ).toBeVisible();
      await expect(
        page.getByText('Assessed', { exact: true }).first(),
      ).toBeVisible();
      await expect(page.getByText(/60\.833/).first()).toBeVisible();

      const resultResponse = await page.request.get(
        `/api/v1/sessions/${slug}/result`,
      );
      expect(resultResponse.ok()).toBe(true);
      const result = (await resultResponse.json()) as {
        assessment: {
          status: string;
          finalScore: string;
          dimensions: Array<{ criterionKey: string; rating: string }>;
        };
      };
      expect(result.assessment.status).toBe('completed');
      expect(result.assessment.finalScore).toBe('60.833333333333');
      expect(result.assessment.dimensions).toHaveLength(6);
      expect(result.assessment.dimensions.map((d) => d.rating)).toEqual([
        '4',
        '3',
        '4',
        '3',
        '4',
        '4',
      ]);

      await page.goto('/app/history');
      const historyRow = page
        .getByRole('row')
        .filter({ hasText: 'Taking a Reservation by Phone' });
      await expect(historyRow).toBeVisible();
      await expect(
        historyRow.getByText('Assessed', { exact: true }).first(),
      ).toBeVisible();
      await expect(
        historyRow.getByText('60.833', { exact: true }).first(),
      ).toBeVisible();
    } finally {
      await stopWorker(worker);
    }

    const origin = new URL(page.url()).origin;
    const lecturerContext = await browser.newContext({ baseURL: origin });
    const lecturerPage = await lecturerContext.newPage();
    try {
      await lecturerPage.goto('/login');
      await signIn(
        lecturerPage,
        requireEnv(LECTURER_EMAIL, 'BOOTSTRAP_LECTURER_EMAIL'),
        requireEnv(LECTURER_PASSWORD, 'BOOTSTRAP_LECTURER_PASSWORD'),
      );
      await expect(lecturerPage).toHaveURL(/\/admin(\?|$)/);
      await lecturerPage.goto(`/admin/results/${slug}`);
      await expect(lecturerPage.getByText(/60\.833/).first()).toBeVisible();
      await expect(
        lecturerPage.getByText('Overall Oral Production and Coherence').first(),
      ).toBeVisible();
    } finally {
      await lecturerContext.close();
    }

    const otherStudentContext = await browser.newContext({ baseURL: origin });
    const otherStudentPage = await otherStudentContext.newPage();
    try {
      await registerStudent(
        otherStudentPage,
        'QA Other Worker Student',
        uniqueStudentEmail(),
      );
      const foreignSession = await otherStudentPage.request.get(
        `/api/v1/sessions/${slug}`,
      );
      expect(foreignSession.status()).not.toBe(200);
      const foreignResult = await otherStudentPage.request.get(
        `/api/v1/sessions/${slug}/result`,
      );
      expect(foreignResult.status()).not.toBe(200);
      await otherStudentPage.goto(`/app/history/${slug}`);
      await expect(
        otherStudentPage
          .getByText('Session or result not found', { exact: true })
          .first(),
      ).toBeVisible();
      await expect(otherStudentPage.getByText(/60\.833/)).toHaveCount(0);
    } finally {
      await otherStudentContext.close();
    }
  });
});
