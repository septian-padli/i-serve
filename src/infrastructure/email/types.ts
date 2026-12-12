/**
 * Transport-agnostic email seam.
 *
 * Business code depends on this interface only, so unit tests and local runs
 * can substitute a fake without SMTP credentials. Implementations must reject
 * on any delivery failure; callers treat a rejection as "not delivered" and
 * never report success.
 */
export interface EmailMessage {
  to: string;
  subject: string;
  /** Plain-text body; always provided as the fallback part. */
  text: string;
  /** Optional HTML body delivered as the preferred part. */
  html?: string;
  /** Optional Reply-To override; defaults to the configured sender. */
  replyTo?: string;
}

export interface Mailer {
  send(message: EmailMessage): Promise<void>;
}
