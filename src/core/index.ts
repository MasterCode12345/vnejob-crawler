/**
 * Module Tool Crawl: chạy trên Node và Cloudflare Workers, không dùng filesystem, process.env hay module native.
 * Hướng dẫn: docs/tich-hop-tool-crawl.md.
 */
import { Engine, newState, type RunState } from './engine.js';
import { CrawlParamError, resolveOptions, resolveParams, type ResolvedOptions } from './options.js';
import type { CrawlDeps, CrawlOptions, CrawlParams, CrawlResult, StepResult } from './types.js';

export type * from './types.js';
export { CrawlParamError };

/** Đang có lượt chạy khác (chỉ kiểm tra khi options.logRun = true). */
export class CrawlBusyError extends Error {
  override name = 'CrawlBusyError';
}

/** Chạy trọn trong một lần gọi. Lỗi khi crawl nằm trong kết quả (status, stopReason, errors), không ném ra. */
export async function runCareerVietCrawl(params: CrawlParams, deps: CrawlDeps, options?: CrawlOptions): Promise<CrawlResult> {
  const opts = resolveOptions(options);
  const engine = new Engine(await begin(params, deps, opts), deps, opts);
  let companies = 0;
  while (!engine.done) {
    await engine.tick();
    if (engine.state.processed !== companies) {
      companies = engine.state.processed;
      if (!engine.done) await saveRun(engine, deps, opts);
    }
  }
  await saveRun(engine, deps, opts);
  return engine.result();
}

/** Mở một lần chạy theo lô, chưa gửi request nào. */
export async function startRun(params: CrawlParams, deps: CrawlDeps, options?: CrawlOptions): Promise<StepResult> {
  const opts = resolveOptions(options);
  const engine = new Engine(await begin(params, deps, opts), deps, opts);
  return { done: false, cursor: JSON.stringify(engine.state), result: engine.result() };
}

/** Chạy tiếp một lô, tối đa khoảng options.stepBudgetMs. */
export async function stepRun(cursor: string, deps: CrawlDeps, options?: CrawlOptions): Promise<StepResult> {
  const opts = resolveOptions(options);
  const engine = new Engine(parseCursor(cursor), deps, opts);
  const now = deps.now ?? Date.now;
  const until = now() + opts.stepBudgetMs;
  do await engine.tick();
  while (!engine.done && now() < until);
  await saveRun(engine, deps, opts);
  return { done: engine.done, cursor: engine.done ? null : JSON.stringify(engine.state), result: engine.result() };
}

async function begin(rawParams: CrawlParams, deps: CrawlDeps, opts: ResolvedOptions): Promise<RunState> {
  const params = resolveParams(rawParams);
  const now = (deps.now ?? Date.now)();
  const state = newState(crypto.randomUUID(), params, now);
  if (opts.logRun) {
    const unit = opts.mapping.timeUnit === 's' ? 1000 : 1;
    // Kiểm tra và ghi trong một câu lệnh để hai lần bấm cùng lúc không cùng chạy.
    const r = await deps.db
      .prepare(
        `INSERT INTO crawler_runs (id, source, start_page, page_count, limit_count, status, message, created_at)
         SELECT ?, ?, ?, ?, ?, ?, ?, ?
         WHERE NOT EXISTS (SELECT 1 FROM crawler_runs WHERE source=? AND status=? AND created_at>?)`,
      )
      .bind(
        state.runId, opts.runSource, params.startPage, params.pageCount, params.maxCompanies, opts.runStatus.running, 'Đang chạy…', Math.floor(now / unit),
        opts.runSource, opts.runStatus.running, Math.floor((now - opts.runLockMs) / unit),
      )
      .run();
    if (!r.meta?.changes) throw new CrawlBusyError('Đang có một lần chạy khác. Hãy đợi lần đó xong rồi thử lại.');
  }
  return state;
}

async function saveRun(engine: Engine, deps: CrawlDeps, opts: ResolvedOptions): Promise<void> {
  if (!opts.logRun) return;
  const r = engine.result();
  await deps.db
    .prepare('UPDATE crawler_runs SET status=?, scanned=?, inserted=?, updated=?, duplicates=?, failed=?, message=?, finished_at=? WHERE id=?')
    .bind(r.status, r.scanned, r.inserted, r.updated, r.duplicates, r.failed, r.message, r.finished_at, r.id)
    .run();
}

function parseCursor(cursor: string): RunState {
  let s: RunState | null = null;
  try {
    s = JSON.parse(cursor) as RunState;
  } catch {
    // báo lỗi chung bên dưới
  }
  const ok =
    s?.v === 1 && typeof s.runId === 'string' && s.finishedAt === null && Array.isArray(s.queue) && Array.isArray(s.later) &&
    Array.isArray(s.streak) && Array.isArray(s.errors) && !!s.counts && !!s.robots && !!s.seen;
  if (!s || !ok) throw new CrawlParamError('cursor không hợp lệ hoặc lần chạy đã xong');
  return { ...s, params: resolveParams(s.params) };
}
