import nodemailer, { type Transporter } from 'nodemailer';
import type { SmtpConfig } from '../config/env';
import type { EmailMessage, Mailer } from './types';
/**
 * SMTP transport used for real delivery (Brevo relay in the pilot). Each send
 * awaits the transport's own result: nodemailer resolves only once the server
 * accepted the message, so a rejection means the mail was not delivered.
 */
export function createSmtpMailer(config: SmtpConfig): Mailer {
  const transporter: Transporter = nodemailer.createTransport({
    host: config.host,
    port: config.port,
    secure: config.secure,
    auth: { user: config.user, pass: config.password },
    // Bound the request so an unresponsive relay cannot hold the caller open.
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 15_000,
  });
  return {
    async verify() {
      // Nodemailer rejects unless the relay answers the handshake; the caller
      // bounds this with its own timeout.
      await transporter.verify();
    },
    async send(message: EmailMessage) {
      await transporter.sendMail({
        from: { name: config.fromName, address: config.fromAddress },
        to: message.to,
        subject: message.subject,
        text: message.text,
        ...(message.html === undefined ? {} : { html: message.html }),
        ...(message.replyTo === undefined ? {} : { replyTo: message.replyTo }),
      });
    },
  };
}
