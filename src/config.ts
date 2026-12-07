import { resolve } from 'node:path';
import dotenv from 'dotenv';
import { z } from 'zod';

dotenv.config({ quiet: true });

/** Tên database duy nhất mà dự án được phép dùng. */
export const DEMO_DATABASE_NAME = 'vnejob_crawler_demo';

const intFromEnv = (def: number, min: number) =>
  z.coerce.number().int().min(min).default(def);

const EnvSchema = z
  .object({
    DATABASE_URL: z.string().optional(),
    CRAWL_USER_AGENT: z
      .string()
      .min(5)
      .default('VnEJobDemoCrawler/0.1 (demo; 1 request moi 2-3 giay)'),
    CRAWL_MIN_DELAY_MS: intFromEnv(2000, 500),
    CRAWL_MAX_DELAY_MS: intFromEnv(3000, 500),
    CRAWL_CONCURRENCY: intFromEnv(1, 1),
    CRAWL_MAX_RETRIES: intFromEnv(3, 0),
    CRAWL_TIMEOUT_MS: intFromEnv(30_000, 1000),
    CRAWL_BLOCK_THRESHOLD: intFromEnv(5, 1),
    DATA_DIR: z.string().default('./data'),
  })
  .refine((e) => e.CRAWL_MAX_DELAY_MS >= e.CRAWL_MIN_DELAY_MS, {
    message: 'CRAWL_MAX_DELAY_MS phải >= CRAWL_MIN_DELAY_MS',
  });

export interface CrawlConfig {
  userAgent: string;
  minDelayMs: number;
  maxDelayMs: number;
  concurrency: number;
  maxRetries: number;
  timeoutMs: number;
  blockThreshold: number;
}

export interface AppConfig {
  databaseUrl: string | undefined;
  crawl: CrawlConfig;
  dataDir: string;
  paths: {
    raw: string;
    rawCompany: string;
    out: string;
    exports: string;
    reports: string;
  };
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const parsed = EnvSchema.safeParse(env);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `  - ${i.path.join('.') || '(env)'}: ${i.message}`);
    throw new Error(`Cấu hình .env không hợp lệ:\n${issues.join('\n')}`);
  }
  const e = parsed.data;
  const dataDir = resolve(e.DATA_DIR);
  return {
    databaseUrl: e.DATABASE_URL,
    crawl: {
      userAgent: e.CRAWL_USER_AGENT,
      minDelayMs: e.CRAWL_MIN_DELAY_MS,
      maxDelayMs: e.CRAWL_MAX_DELAY_MS,
      concurrency: e.CRAWL_CONCURRENCY,
      maxRetries: e.CRAWL_MAX_RETRIES,
      timeoutMs: e.CRAWL_TIMEOUT_MS,
      blockThreshold: e.CRAWL_BLOCK_THRESHOLD,
    },
    dataDir,
    paths: {
      raw: resolve(dataDir, 'raw'),
      rawCompany: resolve(dataDir, 'raw', 'company'),
      out: resolve(dataDir, 'out'),
      exports: resolve(dataDir, 'exports'),
      reports: resolve(dataDir, 'reports'),
    },
  };
}

/**
 * Kiểm tra DATABASE_URL trỏ tới database demo trên máy local.
 * Trả về URL hợp lệ; ném lỗi (không in mật khẩu) nếu sai.
 */
export function requireDemoDatabaseUrl(config: AppConfig): string {
  const raw = config.databaseUrl;
  if (!raw) throw new Error('Chưa đặt DATABASE_URL trong .env (xem .env.example).');
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new Error('DATABASE_URL không đúng định dạng postgres://user:pass@host:port/db');
  }
  if (!/^postgres(ql)?:$/.test(url.protocol)) throw new Error('DATABASE_URL phải bắt đầu bằng postgres://');
  const dbName = decodeURIComponent(url.pathname.replace(/^\//, ''));
  if (dbName !== DEMO_DATABASE_NAME) {
    throw new Error(`DATABASE_URL phải trỏ tới database "${DEMO_DATABASE_NAME}" (đang là "${dbName}").`);
  }
  if (!['localhost', '127.0.0.1', '::1', '[::1]'].includes(url.hostname)) {
    throw new Error(`DATABASE_URL phải là máy local (đang là host "${url.hostname}").`);
  }
  return raw;
}

/** Mô tả DATABASE_URL an toàn để in ra màn hình (ẩn mật khẩu). */
export function describeDatabaseUrl(raw: string): string {
  const url = new URL(raw);
  return `${url.protocol}//${url.username || '?'}:***@${url.host}${url.pathname}`;
}
