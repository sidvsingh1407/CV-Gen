import { z } from 'zod'

const isBuildOrTest =
  process.env.NODE_ENV === 'test' || process.env.NEXT_PHASE === 'phase-production-build'

const envSchema = z.object({
  PORT: z.string().optional().default('3000'),
  HOST: z.string().optional().default('0.0.0.0'),
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  DATABASE_URL: isBuildOrTest
    ? z.string().optional().default('')
    : z.string().min(1, 'DATABASE_URL is required'),
  MAX_CV_UPLOAD_MB: z.coerce.number().positive().default(10),
  DAILY_RUN_LIMIT: z.coerce.number().int().positive().default(20),
  AUTH_SECRET: z.string().optional(),
  AUTH_GITHUB_ID: z.string().optional(),
  AUTH_GITHUB_SECRET: z.string().optional(),
  AUTH_GOOGLE_ID: z.string().optional(),
  AUTH_GOOGLE_SECRET: z.string().optional(),
})

export const env = envSchema.parse({
  PORT: process.env.PORT,
  HOST: process.env.HOST,
  NODE_ENV: process.env.NODE_ENV,
  DATABASE_URL: process.env.DATABASE_URL,
  MAX_CV_UPLOAD_MB: process.env.MAX_CV_UPLOAD_MB,
  DAILY_RUN_LIMIT: process.env.DAILY_RUN_LIMIT,
  AUTH_SECRET: process.env.AUTH_SECRET,
  AUTH_GITHUB_ID: process.env.AUTH_GITHUB_ID,
  AUTH_GITHUB_SECRET: process.env.AUTH_GITHUB_SECRET,
  AUTH_GOOGLE_ID: process.env.AUTH_GOOGLE_ID,
  AUTH_GOOGLE_SECRET: process.env.AUTH_GOOGLE_SECRET,
})
