import { z } from 'zod';
/**
 * SMTP delivery is optional at parse time so local development and the test
 * suite run without credentials. A caller that needs to send mail must read the
 * values through `resolveSmtpConfig`, which fails closed when the set is
 * incomplete.
 */
const smtpEnvironmentSchema = z.object({
  SMTP_HOST: z.string().trim().default(''),
  SMTP_PORT: z.coerce.number().int().min(1).max(65_535).default(587),
  SMTP_SECURE: z
    .enum(['true', 'false'])
    .default('false')
    .transform((value) => value === 'true'),
  SMTP_USER: z.string().trim().default(''),
  SMTP_PASSWORD: z.string().default(''),
  EMAIL_FROM_NAME: z.string().trim().default(''),
  EMAIL_FROM_ADDRESS: z.union([z.email(), z.literal('')]).default(''),
});
const serverEnvironmentSchema = z.object({
  DATABASE_URL: z.url().refine((value) => {
    return (
      URL.canParse(value) &&
      ['postgres:', 'postgresql:'].includes(new URL(value).protocol)
    );
  }, 'DATABASE_URL must use PostgreSQL'),
  BETTER_AUTH_SECRET: z.string().min(32),
  BETTER_AUTH_URL: z.url().refine((value) => {
    return (
      URL.canParse(value) &&
      ['http:', 'https:'].includes(new URL(value).protocol)
    );
  }, 'BETTER_AUTH_URL must use HTTP or HTTPS'),
  ...smtpEnvironmentSchema.shape,
});
export type ServerEnvironment = z.infer<typeof serverEnvironmentSchema>;
export function getServerEnvironment(): ServerEnvironment {
  const result = serverEnvironmentSchema.safeParse(process.env);
  if (!result.success) {
    const keys = [
      ...new Set(result.error.issues.map((issue) => issue.path[0])),
    ];
    throw new Error(`Invalid server configuration: ${keys.join(', ')}`);
  }
  return result.data;
}
export interface SmtpConfig {
  host: string;
  port: number;
  secure: boolean;
  user: string;
  password: string;
  fromName: string;
  fromAddress: string;
}
/**
 * Resolves complete SMTP configuration, or `null` when the environment holds no
 * email capability at all. A partially configured set throws, because sending
 * mail with guessed defaults would misreport delivery.
 */
export function resolveSmtpConfig(
  environment: ServerEnvironment,
): SmtpConfig | null {
  const values = [
    environment.SMTP_HOST,
    environment.SMTP_USER,
    environment.SMTP_PASSWORD,
    environment.EMAIL_FROM_NAME,
    environment.EMAIL_FROM_ADDRESS,
  ];
  const configured = values.filter((value) => value !== '').length;
  if (configured === 0) return null;
  if (configured !== values.length) {
    throw new Error(
      'Incomplete email configuration: SMTP_HOST, SMTP_USER, SMTP_PASSWORD, EMAIL_FROM_NAME and EMAIL_FROM_ADDRESS must all be set',
    );
  }
  return {
    host: environment.SMTP_HOST,
    port: environment.SMTP_PORT,
    secure: environment.SMTP_SECURE,
    user: environment.SMTP_USER,
    password: environment.SMTP_PASSWORD,
    fromName: environment.EMAIL_FROM_NAME,
    fromAddress: environment.EMAIL_FROM_ADDRESS,
  };
}
