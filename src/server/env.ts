import crypto from 'node:crypto';
import { z } from 'zod';

const optionalNonEmptyString = z
  .string()
  .optional()
  .transform((v) => {
    const trimmed = v?.trim();
    return trimmed ? trimmed : undefined;
  });

const optionalUrlString = z
  .string()
  .optional()
  .transform((v) => {
    const trimmed = v?.trim();
    return trimmed ? trimmed : undefined;
  })
  .refine((v) => !v || /^https?:\/\//i.test(v), {
    message: 'Must be a valid http:// or https:// URL when provided.',
  });

export const serverEnvSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().min(1).max(65535).default(3000),
    APP_URL: optionalUrlString,
    DATABASE_URL: optionalNonEmptyString.default('file:./data/orbia.db'),
    POSTGRES_URL: optionalNonEmptyString,
    SESSION_SECRET: optionalNonEmptyString,
    ENFORCE_ENV: z
      .string()
      .optional()
      .transform((v) => v === 'true' || v === '1'),
    STRIPE_SECRET_KEY: optionalNonEmptyString,
    STRIPE_WEBHOOK_SECRET: optionalNonEmptyString,
    UPSTASH_REDIS_REST_URL: optionalUrlString,
    UPSTASH_REDIS_REST_TOKEN: optionalNonEmptyString,
    CRON_SECRET: optionalNonEmptyString,
    ADMIN_PASSCODE: optionalNonEmptyString,
  })
  .superRefine((val, ctx) => {
    if (val.STRIPE_SECRET_KEY && !val.STRIPE_SECRET_KEY.startsWith('sk_')) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['STRIPE_SECRET_KEY'],
        message: 'STRIPE_SECRET_KEY must start with sk_test_ or sk_live_.',
      });
    }

    if (
      (val.UPSTASH_REDIS_REST_URL && !val.UPSTASH_REDIS_REST_TOKEN) ||
      (!val.UPSTASH_REDIS_REST_URL && val.UPSTASH_REDIS_REST_TOKEN)
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['UPSTASH_REDIS_REST_URL'],
        message: 'Both UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN must be provided together.',
      });
    }

    if (val.ENFORCE_ENV) {
      if (!val.SESSION_SECRET || val.SESSION_SECRET.length < 32) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['SESSION_SECRET'],
          message: 'SESSION_SECRET (>= 32 chars) is required when ENFORCE_ENV=true.',
        });
      }
      if (!val.DATABASE_URL) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['DATABASE_URL'],
          message: 'DATABASE_URL is required when ENFORCE_ENV=true.',
        });
      }
    }
  });

export type ServerEnv = z.infer<typeof serverEnvSchema> & {
  EFFECTIVE_SESSION_SECRET: string;
};

let cachedEnv: ServerEnv | null = null;
const EPHEMERAL_DEV_SECRET = crypto.randomBytes(32).toString('hex');

export function validateEnv(source: Record<string, string | undefined> = process.env): ServerEnv {
  const parsed = serverEnvSchema.safeParse(source);
  if (!parsed.success) {
    const details = parsed.error.issues
      .map((i) => `- ${i.path.join('.') || 'env'}: ${i.message}`)
      .join('\n');
    throw new Error(`Startup environment validation failed:\n${details}`);
  }

  return {
    ...parsed.data,
    EFFECTIVE_SESSION_SECRET: parsed.data.SESSION_SECRET ?? EPHEMERAL_DEV_SECRET,
  };
}

export function getServerEnv(): ServerEnv {
  if (!cachedEnv) {
    cachedEnv = validateEnv(process.env);
  }
  return cachedEnv;
}

export function resetServerEnvCacheForTests(): void {
  cachedEnv = null;
}
