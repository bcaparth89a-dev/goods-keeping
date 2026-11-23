import { z } from "zod";
import dotenv from "dotenv";

dotenv.config();

const envSchema = z.object({
  DATABASE_URL: z.string().default("mysql://goods_keeping_app:goods_keeping_password@localhost:3306/goods_keeping_db"),
  PORT: z.string().transform((val) => parseInt(val, 10)).default("5000"),
  HOST: z.string().default("0.0.0.0"),
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),

  // Independent Subdomain Frontend URLs (Configurable per environment)
  BUSINESS_FRONTEND_URL: z.string().default("http://localhost:3001"),
  ADMIN_FRONTEND_URL: z.string().default("http://localhost:3002"),

  // Optional comma-separated additional origins for CORS
  CORS_ALLOWED_ORIGINS: z.string().optional(),

  // Independent Session Cookie Names & Configuration
  BUSINESS_COOKIE_NAME: z.string().default("gk_business_session"),
  ADMIN_COOKIE_NAME: z.string().default("gk_admin_session"),
  COOKIE_DOMAIN: z.string().optional(),
  COOKIE_SAME_SITE: z.enum(["lax", "strict", "none"]).default("lax"),
  COOKIE_SECURE: z.string().transform((val) => val === "true").optional(),

  // Secrets & Storage
  SESSION_SECRET: z.string().min(16).default("goods_keeping_super_secure_random_session_secret_for_development_purposes_only"),
  COOKIE_SECRET: z.string().min(16).default("goods_keeping_cookie_secret_key_needs_to_be_at_least_32_characters_long"),
  STORAGE_PATH: z.string().default("./storage"),
  BACKUP_PORTABILITY_KEY: z.preprocess(value => value === "" ? undefined : value, z.string().regex(/^[a-fA-F0-9]{64}$/).optional()),
  BACKUP_PATH: z.string().default("./backups"),
  LOG_LEVEL: z.enum(["fatal", "error", "warn", "info", "debug", "trace"]).default("info"),
});

const _env = envSchema.safeParse(process.env);

if (!_env.success) {
  console.error("❌ Invalid environment variables:", _env.error.format());
  throw new Error("Invalid configuration. Check backend/.env");
}

export const env = _env.data;

