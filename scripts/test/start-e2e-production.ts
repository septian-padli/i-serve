import { startTestSmtpServer } from '../../tests/setup/test-smtp-server';
/**
 * Production start wrapper for the browser suite. It runs the existing local
 * SMTP capture stub and forces the application process to deliver mail to it,
 * so sign-up verification never reaches an ambient relay or external inbox.
 */
const smtp = await startTestSmtpServer();
const child = Bun.spawn({
  cmd: ['bun', 'scripts/test/start-production.ts', ...process.argv.slice(2)],
  cwd: process.cwd(),
  env: {
    ...process.env,
    SMTP_HOST: smtp.host,
    SMTP_PORT: String(smtp.port),
    SMTP_SECURE: 'false',
    SMTP_USER: process.env.SMTP_USER || 'e2e',
    SMTP_PASSWORD: process.env.SMTP_PASSWORD || 'e2e',
    EMAIL_FROM_NAME: process.env.EMAIL_FROM_NAME || 'i-serve e2e',
    EMAIL_FROM_ADDRESS:
      process.env.EMAIL_FROM_ADDRESS || 'noreply@example.test',
  },
  stdout: 'inherit',
  stderr: 'inherit',
  stdin: 'inherit',
});
const forward = (signal: 'SIGINT' | 'SIGTERM'): void => {
  if (child.exitCode === null) child.kill(signal);
};
const onSigint = () => forward('SIGINT');
const onSigterm = () => forward('SIGTERM');
process.on('SIGINT', onSigint);
process.on('SIGTERM', onSigterm);
try {
  process.exitCode = await child.exited;
} finally {
  process.off('SIGINT', onSigint);
  process.off('SIGTERM', onSigterm);
  await smtp.close().catch(() => {});
}
