import { startTestSmtpServer } from './test-smtp-server';

/**
 * Process-local SMTP stub for the test preload.
 *
 * Bun loads this file before any test module. Tests never talk to a real relay
 * unless a test explicitly replaces the mailer with its own fake. The stub
 * speaks enough SMTP for nodemailer's `verify()` and `sendMail()`.
 */
const server = await startTestSmtpServer();

server.unref();
process.once('exit', () => {
  void server.close();
});

process.env.SMTP_HOST = server.host;
process.env.SMTP_PORT = String(server.port);
process.env.SMTP_SECURE = 'false';
process.env.SMTP_USER = 'test';
process.env.SMTP_PASSWORD = 'test';
process.env.EMAIL_FROM_NAME = 'i-serve test';
process.env.EMAIL_FROM_ADDRESS = 'noreply@example.test';
