import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { SQL } from 'bun';
import { spyOn } from 'bun:test';
import { assertIsolatedTestDatabase } from '../../scripts/database/guard';
import { runMigrations } from '../../scripts/database/migrate';
import { formatEmailTimestamp } from '../../src/infrastructure/email/format';
import type { EmailMessage } from '../../src/infrastructure/email';
import { getLogger } from '../../src/infrastructure/observability/logger';
import {
  buildSignInMethodChangeEmail,
  type SignInMethodChangeEvent,
} from '../../src/features/account-security/email-template';
import { sendSignInMethodChangeEmail } from '../../src/features/account-security/mailer';

const originalDevUrl = process.env.DATABASE_URL;
const testUrl = process.env.TEST_DATABASE_URL;
if (!testUrl) throw new Error('TEST_DATABASE_URL is required');
if (!originalDevUrl) throw new Error('DATABASE_URL is required');
assertIsolatedTestDatabase(
  testUrl,
  originalDevUrl === testUrl ? undefined : originalDevUrl,
);

process.env.DATABASE_URL = testUrl;

type AuthModule = typeof import('../../src/infrastructure/auth');
type SchemaModule = typeof import('../../src/infrastructure/database/schema');
type EmailModule = typeof import('../../src/infrastructure/email');

const EVENTS: SignInMethodChangeEvent[] = [
  'google_connected',
  'google_disconnected',
  'password_added',
];
const OCCURRED_AT = new Date('2026-12-13T10:20:30.000Z');
const TIMESTAMP = formatEmailTimestamp(OCCURRED_AT);
const SETTINGS_URL = 'https://i-serve.example/app/settings?locale=en';

function build(event: SignInMethodChangeEvent, settingsUrl = SETTINGS_URL) {
  return buildSignInMethodChangeEmail({
    event,
    occurredAt: OCCURRED_AT,
    settingsUrl,
  });
}

describe('buildSignInMethodChangeEmail', () => {
  test('every event renders a bilingual subject', () => {
    for (const event of EVENTS) {
      const { subject } = build(event);
      expect(subject).toContain('i-serve');
      // English marker plus the Indonesian translation of the same sentence.
      expect(subject).toMatch(/ \/ /);
      expect(subject).toContain('akun i-serve Anda');
    }
  });

  test('plain text carries both languages, the timestamp, settings URL and security notice', () => {
    for (const event of EVENTS) {
      const { text } = build(event);
      expect(text.length).toBeGreaterThan(0);
      expect(text).toContain('ACCOUNT SECURITY');
      expect(text).toContain('KEAMANAN AKUN');
      expect(text).toContain('Your sign-in methods changed.');
      expect(text).toContain('Metode masuk Anda berubah.');
      expect(text).toContain(TIMESTAMP);
      expect(text).toContain(`Changed (UTC): ${TIMESTAMP}`);
      expect(text).toContain(`Diubah (UTC): ${TIMESTAMP}`);
      expect(text).toContain(SETTINGS_URL);
      expect(text).toContain('Review sign-in methods:');
      expect(text).toContain('Tinjau metode masuk:');
      expect(text).toContain('Never share passwords or verification codes');
      expect(text).toContain(
        'Jangan pernah membagikan kata sandi atau kode verifikasi',
      );
    }
  });

  test('each event describes its own change in both languages', () => {
    const connected = build('google_connected').text;
    expect(connected).toContain(
      'Google sign-in was connected, so you can now sign in with Google.',
    );
    expect(connected).toContain(
      'Masuk dengan Google dihubungkan, sehingga Anda kini dapat masuk menggunakan Google.',
    );

    const disconnected = build('google_disconnected').text;
    expect(disconnected).toContain(
      'Google sign-in was disconnected, so that method can no longer be used to sign in.',
    );
    expect(disconnected).toContain(
      'Masuk dengan Google diputus, sehingga metode tersebut tidak dapat lagi digunakan untuk masuk.',
    );

    const password = build('password_added').text;
    expect(password).toContain(
      'A password was added, so you can now sign in with your email address and password.',
    );
    expect(password).toContain(
      'Kata sandi ditambahkan, sehingga Anda kini dapat masuk dengan alamat email dan kata sandi.',
    );
  });

  test('the three events produce distinct wording', () => {
    const texts = EVENTS.map((event) => build(event).text);
    expect(new Set(texts).size).toBe(3);
  });

  test('HTML holds both language sections, the settings CTA and no remote resources', () => {
    for (const event of EVENTS) {
      const { html } = build(event);
      expect(html).toContain('lang="en"');
      expect(html).toContain('lang="id"');
      expect(html).toContain(`href="${SETTINGS_URL}"`);
      expect(html).toContain(TIMESTAMP);
      // No images or tracking hosts in a security notification.
      expect(html.toLowerCase()).not.toContain('<img');
      expect(html.toLowerCase()).not.toContain('tracking');
      expect(html.toLowerCase()).not.toContain('pixel.gif');
      // Every anchor points at the settings URL only.
      const hrefs = [...html.matchAll(/href="([^"]+)"/g)].map(
        (match) => match[1],
      );
      expect(hrefs.length).toBeGreaterThan(0);
      for (const href of hrefs) {
        expect(href?.replaceAll('&amp;', '&')).toBe(SETTINGS_URL);
      }
    }
  });

  test('settings URL content is HTML-escaped', () => {
    const hostile =
      'https://i-serve.example/settings?next=<script>alert(1)</script>';
    const { html } = build('google_connected', hostile);
    expect(html).toContain('&lt;script&gt;');
    expect(html).not.toContain('<script>alert(1)</script>');
  });
});

let setupSql: SQL;
let auth: AuthModule;
let schema: SchemaModule;
let email: EmailModule;
let sent: EmailMessage[] = [];

async function createProfileFixture(input: {
  role: 'student' | 'lecturer';
  locale: 'en' | 'id' | null;
}): Promise<{ userId: string; email: string }> {
  const userId = `auth_${crypto.randomUUID().replaceAll('-', '')}`;
  const addr = `security.${crypto.randomUUID()}@example.test`;
  const db = auth.getAuthDb();
  await db.insert(schema.users).values({
    id: userId,
    name: 'Security Fixture',
    email: addr,
    emailVerified: true,
    createdAt: new Date(),
    updatedAt: new Date(),
  });
  await db
    .insert(schema.userProfiles)
    .values({
      authUserId: userId,
      slug: `usr-${crypto.randomUUID().replaceAll('-', '')}`,
      role: input.role,
      status: 'active',
      preferredLocale: input.locale,
    })
    .onConflictDoNothing({ target: schema.userProfiles.authUserId });
  return { userId, email: addr };
}

beforeAll(async () => {
  setupSql = new SQL(testUrl, { max: 2 });
  await setupSql`DROP SCHEMA IF EXISTS app CASCADE`;
  await setupSql`DROP SCHEMA IF EXISTS drizzle CASCADE`;
  await setupSql`DROP SCHEMA IF EXISTS pgboss CASCADE`;
  await runMigrations(testUrl);
  await runMigrations(testUrl);
  auth = await import('../../src/infrastructure/auth');
  schema = await import('../../src/infrastructure/database/schema');
  email = await import('../../src/infrastructure/email');
});

afterAll(async () => {
  email.setMailer(null);
  await auth.closeAuth();
  await setupSql.close({ timeout: 1 });
  process.env.DATABASE_URL = originalDevUrl;
});

describe('sendSignInMethodChangeEmail', () => {
  test('delivers to the user with the correct subject and locale/role settings URL', async () => {
    sent = [];
    email.setMailer({
      async send(message) {
        sent.push(message);
      },
    });

    const lecturer = await createProfileFixture({
      role: 'lecturer',
      locale: 'id',
    });
    await sendSignInMethodChangeEmail({
      userId: lecturer.userId,
      email: lecturer.email,
      name: 'Security Fixture',
      event: 'password_added',
      occurredAt: OCCURRED_AT,
    });
    expect(sent).toHaveLength(1);
    const message = sent[0]!;
    expect(message.to).toBe(lecturer.email);
    expect(message.subject).toContain('Password added');
    expect(message.text).toMatch(/https?:\/\//);
    expect(message.text).toContain('/admin/settings?locale=id');
    expect(message.html).toContain('/admin/settings?locale=id');
  });

  test('a student preference selects the app settings path', async () => {
    sent = [];
    email.setMailer({
      async send(message) {
        sent.push(message);
      },
    });

    const student = await createProfileFixture({
      role: 'student',
      locale: 'en',
    });
    await sendSignInMethodChangeEmail({
      userId: student.userId,
      email: student.email,
      name: 'Security Fixture',
      event: 'google_connected',
      occurredAt: OCCURRED_AT,
    });
    expect(sent).toHaveLength(1);
    expect(sent[0]!.text).toContain('/app/settings?locale=en');
  });

  test('a mailer failure is swallowed and no input values reach the log', async () => {
    const emailAddress = `leak.${crypto.randomUUID()}@example.test`;
    const name = 'Leak Guard Fixture';
    email.setMailer({
      async send() {
        throw new Error('synthetic SMTP failure');
      },
    });
    const warnSpy = spyOn(getLogger(), 'warn');
    try {
      const fixture = await createProfileFixture({
        role: 'student',
        locale: 'en',
      });
      await expect(
        sendSignInMethodChangeEmail({
          userId: fixture.userId,
          email: emailAddress,
          name,
          event: 'google_disconnected',
          occurredAt: OCCURRED_AT,
        }),
      ).resolves.toBeUndefined();

      const logs = warnSpy.mock.calls
        .map((call) => JSON.stringify(call))
        .join('\n');
      expect(logs).not.toContain(emailAddress);
      expect(logs).not.toContain(name);
      expect(logs).not.toContain('synthetic SMTP failure');
      expect(logs).toContain(fixture.userId);
    } finally {
      warnSpy.mockRestore();
    }
  });
});
