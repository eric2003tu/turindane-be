import { z } from 'zod';

const list = z
  .string()
  .transform((value) =>
    value
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean),
  );

/**
 * The system administrator: npm run db:seed:admin creates the account, or restores it with this password,
 * and every seed and demo reset keeps it. Kept in .env, never in the code.
 */
export const systemAdminShape = {
  SYSTEM_ADMIN_EMAIL: z.email().optional(),
  /** At least 8 characters, like any password the app accepts. */
  SYSTEM_ADMIN_PASSWORD: z.string().min(8).max(200).optional(),
  SYSTEM_ADMIN_NAME: z.string().trim().min(1).max(120).default('System Administrator'),
};

/**
 * Every setting the app reads from the environment, checked at startup: a
 * missing or malformed value stops the app before it serves a request.
 */
export const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().positive().default(4000),
    /** Rwanda's time zone: Umuganda days and "today" in the figures are Kigali days. */
    TZ: z.string().default('Africa/Kigali'),
    DATABASE_URL: z.url(),
    /** Connections kept open to Postgres. */
    DB_POOL_MAX: z.coerce.number().int().positive().default(10),
    /** How long a request waits for a connection. A remote database can take seconds to open one. */
    DB_CONNECT_TIMEOUT_MS: z.coerce.number().int().positive().default(30_000),
    /** How long an unused connection stays open: opening a new one is the slow part. */
    DB_IDLE_TIMEOUT_MS: z.coerce.number().int().nonnegative().default(300_000),
    /** Without it the cache lives in memory, per instance. */
    REDIS_URL: z.url().optional(),
    CACHE_TTL_SECONDS: z.coerce.number().int().positive().default(60),
    /** The longest a cache call may take before the app asks the database instead. */
    CACHE_TIMEOUT_MS: z.coerce.number().int().positive().default(250),
    /** At least 32 bytes (HS256). Generate one with `openssl rand -base64 48`. */
    JWT_SECRET: z.string().min(32).optional(),
    ACCESS_TOKEN_TTL: z.string().default('15m'),
    REFRESH_TOKEN_TTL: z.string().default('30d'),
    /**
     * The OAuth client ID of the Google Cloud project behind "Continue with Google". The frontend's
     * NEXT_PUBLIC_GOOGLE_CLIENT_ID must be the same. Unset: sign-in with Google is off.
     */
    GOOGLE_CLIENT_ID: z.string().trim().min(1).optional(),
    /** Origins allowed to call the API from a browser, comma-separated. */
    CORS_ORIGINS: list.default(['http://localhost:3000']),
    /** Lets administrators reload the sample data from the API. Off unless set. */
    DEMO_RESET_ENABLED: z.stringbool().default(false),
    /** Requests per minute for each user (or IP address before sign-in). */
    RATE_LIMIT_PER_MINUTE: z.coerce.number().int().positive().default(300),
    /** Translates what people write with MyMemory. Off: texts are shown as written. */
    TRANSLATION_ENABLED: z.stringbool().default(true),
    MYMEMORY_URL: z.url().default('https://api.mymemory.translated.net/get'),
    /** A contact address for MyMemory: raises the free allowance from 5,000 to 50,000 characters a day. */
    MYMEMORY_EMAIL: z.email().optional(),
    /** A MyMemory key, for a paid plan or a private translation memory. */
    MYMEMORY_KEY: z.string().optional(),
    ...systemAdminShape,
  })
  .superRefine((env, ctx) => {
    if (env.NODE_ENV === 'production' && !env.JWT_SECRET) {
      ctx.addIssue({ code: 'custom', path: ['JWT_SECRET'], message: 'JWT_SECRET is required in production' });
    }
    if (env.NODE_ENV === 'production' && env.DEMO_RESET_ENABLED) {
      ctx.addIssue({ code: 'custom', path: ['DEMO_RESET_ENABLED'], message: 'Demo reset must stay off in production' });
    }
    if (env.SYSTEM_ADMIN_EMAIL && !env.SYSTEM_ADMIN_PASSWORD) {
      ctx.addIssue({ code: 'custom', path: ['SYSTEM_ADMIN_PASSWORD'], message: 'SYSTEM_ADMIN_EMAIL is set, so SYSTEM_ADMIN_PASSWORD is needed too' });
    }
  });

export type Env = z.infer<typeof envSchema>;
