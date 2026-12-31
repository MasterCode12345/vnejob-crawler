/**
 * Ví dụ Worker gọi module Tool Crawl. Chép file này cùng careerviet-crawler.mjs và careerviet-crawler.d.mts.
 * Hướng dẫn: docs/tich-hop-tool-crawl.md.
 *
 *   Cách 1 (chính)  POST /api/admin/crawler/careerviet/run
 *                   { startPage, pageCount, maxCompanies, updateExisting }  -> kết quả
 *   Cách 2 (theo lô) POST /api/admin/crawler/careerviet/start  (cùng body)  -> { done, cursor, result }
 *                    POST /api/admin/crawler/careerviet/step   { cursor }   -> { done, cursor, result }, lặp tới khi done
 */
import {
  CrawlBusyError,
  CrawlParamError,
  runCareerVietCrawl,
  startRun,
  stepRun,
  type CrawlDeps,
  type CrawlOptions,
  type CrawlParams,
  type CrawlResult,
  type D1Like,
  type StorageLike,
} from './careerviet-crawler.mjs';

export interface Env {
  DB: D1Like;
  /** Không bắt buộc. */
  STORAGE?: StorageLike;
  LOGO_PUBLIC_BASE_URL?: string;
  /** Chỉ dùng khi chạy thử trên máy. KHÔNG đặt trên bản chạy thật. */
  LOCAL_DEMO?: string;
}

const PREFIX = '/api/admin/crawler/careerviet/';

/** THAY bằng cách kiểm tra quyền admin của bạn. Mặc định từ chối mọi yêu cầu. */
async function isAdmin(_request: Request, env: Env): Promise<boolean> {
  return env.LOCAL_DEMO === 'yes';
}

const options = (env: Env): CrawlOptions => ({
  // Bật để minh họa: module tự ghi crawler_runs. Nếu trang Tool Crawl đã tự ghi lịch sử thì bỏ dòng này.
  logRun: true,
  ...(env.LOGO_PUBLIC_BASE_URL && { logoPublicBaseUrl: env.LOGO_PUBLIC_BASE_URL }),
});

const json = (body: unknown, status = 200) => Response.json(body, { status });
const statusOf = (r: CrawlResult) => (r.stopReason === 'blocked' ? 502 : r.stopReason === 'error' ? 500 : 200);

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const { pathname } = new URL(request.url);
    const action = pathname.startsWith(PREFIX) ? pathname.slice(PREFIX.length) : '';
    if (!['run', 'start', 'step'].includes(action)) return json({ error: 'Không tìm thấy' }, 404);
    if (request.method !== 'POST') return json({ error: 'Chỉ nhận POST' }, 405);
    if (!(await isAdmin(request, env))) return json({ error: 'Không có quyền' }, 403);

    const deps: CrawlDeps = { db: env.DB, storage: env.STORAGE, logger: (m) => console.log(m) };
    try {
      const body = (await request.json().catch(() => null)) as (CrawlParams & { cursor?: string }) | null;
      if (!body) return json({ error: 'Body phải là JSON' }, 400);

      if (action === 'run') {
        const result = await runCareerVietCrawl(body, deps, options(env));
        return json(result, statusOf(result));
      }
      const step = action === 'start' ? await startRun(body, deps, options(env)) : await stepRun(String(body.cursor ?? ''), deps, options(env));
      return json(step, statusOf(step.result));
    } catch (err) {
      if (err instanceof CrawlParamError) return json({ error: err.message }, 400);
      if (err instanceof CrawlBusyError) return json({ error: err.message }, 409);
      console.error(err);
      return json({ error: 'Lỗi máy chủ' }, 500);
    }
  },
};
