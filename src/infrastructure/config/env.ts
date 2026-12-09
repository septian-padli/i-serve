import { z } from 'zod';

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
