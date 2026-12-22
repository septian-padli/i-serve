import { startTestSmtpServer } from './test-smtp-server';
import {
  SMTP_OWNERSHIP_ENV_KEY,
  applySmtpEnvironment,
  collectAncestorPids,
  ownsSmtpServer,
  resolveSmtpPreload,
} from './test-smtp-ownership';

/**
 * Process-local SMTP stub for the test preload.
 *
 * Bun loads this file before any test module. Tests never talk to a real relay
 * unless a test explicitly replaces the mailer with its own fake. The stub
 * speaks enough SMTP for nodemailer's `verify()` and `sendMail()`.
 *
 * When the suite runner owns a loopback stub and passes its ownership marker,
 * this preload reuses that endpoint and starts nothing. Otherwise it starts a
 * process-local stub and replaces any inherited SMTP configuration.
 */
const decision = resolveSmtpPreload(process.env, {
  parentPid: process.ppid,
  ancestorPids: collectAncestorPids(process.ppid),
});

if (decision.kind === 'reuse-parent') {
  applySmtpEnvironment(process.env, decision.endpoint);
} else {
  delete process.env[SMTP_OWNERSHIP_ENV_KEY];
  const server = await startTestSmtpServer();
  server.unref();
  if (ownsSmtpServer(decision)) {
    process.once('exit', () => {
      void server.close();
    });
  }
  applySmtpEnvironment(process.env, { host: server.host, port: server.port });
}
