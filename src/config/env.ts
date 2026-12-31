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
    /** The site's address, for the links in emails (password reset). */
    APP_URL: z.url().default('http://localhost:3000'),
    /**
     * A Resend API key (resend.com > API Keys), for the emails the app sends: password reset links and
     * the notice that a password changed. Resend works over HTTPS, so on hosts that block mail ports
     * too. Unset or empty: no email is sent, and "Forgot password" cannot reach anyone.
     */
    RESEND_API_KEY: z
      .string()
      .trim()
      .refine((key) => key === '' || key.startsWith('re_'), 'A Resend API key starts with re_')
      .transform((key) => key || undefined)
      .optional(),
    /**
     * Who emails come from, on a domain verified at Resend, e.g. Turindane <no-reply@example.com>. The
     * default sender reaches only the address that owns the Resend account: enough for a first test.
     */
    MAIL_FROM: z.string().trim().min(3).default('Turindane <onboarding@resend.dev>'),
    /**
     * Local development without email: prints password reset links in the API's console. Never on a
     * server, where anyone could then take over any account whose links end up in the logs.
     */
    RESET_LINKS_IN_CONSOLE: z.stringbool().default(false),
    /**
     * No SMS service is connected yet. On a developer's machine, this writes text messages (sign-in codes,
     * reset links) to the log so the phone flows can be tried. Refused in production.
     */
    SMS_CODES_IN_CONSOLE: z.stringbool().default(false),
    /**
     * Reset links one email address can be sent in an hour, so nobody can fill someone's inbox with them.
     * 0: no limit, for development only.
     */
    RESET_LINKS_PER_HOUR: z.coerce.number().int().nonnegative().default(5),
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
    if (env.NODE_ENV === 'production' && env.RESET_LINKS_IN_CONSOLE) {
      ctx.addIssue({ code: 'custom', path: ['RESET_LINKS_IN_CONSOLE'], message: 'Reset links stay out of the logs in production' });
    }
    if (env.NODE_ENV === 'production' && env.SMS_CODES_IN_CONSOLE) {
      ctx.addIssue({ code: 'custom', path: ['SMS_CODES_IN_CONSOLE'], message: 'Text messages stay out of the logs in production' });
    }
    if (env.NODE_ENV === 'production' && env.RESET_LINKS_PER_HOUR === 0) {
      ctx.addIssue({ code: 'custom', path: ['RESET_LINKS_PER_HOUR'], message: 'Reset links need a limit in production' });
    }
    if (env.NODE_ENV === 'production' && env.DEMO_RESET_ENABLED) {
      ctx.addIssue({ code: 'custom', path: ['DEMO_RESET_ENABLED'], message: 'Demo reset must stay off in production' });
    }
    if (env.SYSTEM_ADMIN_EMAIL && !env.SYSTEM_ADMIN_PASSWORD) {
      ctx.addIssue({ code: 'custom', path: ['SYSTEM_ADMIN_PASSWORD'], message: 'SYSTEM_ADMIN_EMAIL is set, so SYSTEM_ADMIN_PASSWORD is needed too' });
    }
  });

export type Env = z.infer<typeof envSchema>;
