/**
 * Chạy thử handler ví dụ với CareerViet THẬT trên D1 và R2 giả lập trong bộ nhớ (không cần tài khoản Cloudflare).
 *   npm run demo:toolcrawl -- [startPage] [pageCount] [maxCompanies]
 * Cùng một D1: cách 1 chạy trước, cách 2 chạy sau nên sẽ lấy các công ty TIẾP THEO.
 * Dữ liệu ghi ra data/toolcrawl-demo.json.
 */
import { mkdir, writeFile } from 'node:fs/promises';
import type { CrawlResult, StepResult } from '../src/core/types.js';
import { startExampleWorker } from '../test/helpers/worker.js';

const [startPage = 1, pageCount = 1, maxCompanies = 5] = process.argv.slice(2).map(Number);
const params = { startPage, pageCount, maxCompanies, updateExisting: false };
const mf = await startExampleWorker();

async function post<T>(action: string, body: unknown): Promise<T> {
  const r = await mf.dispatchFetch(`http://x/api/admin/crawler/careerviet/${action}`, { method: 'POST', body: JSON.stringify(body) });
  const j = (await r.json()) as T;
  if (r.status !== 200) console.log(`HTTP ${r.status}`, JSON.stringify(j).slice(0, 1000));
  return j;
}
const show = (name: string, r: CrawlResult, ms: number, extra = '') => {
  const { errors, ...rest } = r;
  console.log(`\n=== ${name}: ${(ms / 1000).toFixed(0)} giây, ${r.requests} request${extra}\n${JSON.stringify(rest, null, 2)}\nLỗi: ${JSON.stringify(errors)}`);
};

try {
  let t = Date.now();
  show('Cách 1 (run)', await post<CrawlResult>('run', params), Date.now() - t);

  t = Date.now();
  let steps = 0;
  let longest = 0;
  let s = await post<StepResult>('start', params);
  while (!s.done && s.cursor) {
    const t1 = Date.now();
    s = await post<StepResult>('step', { cursor: s.cursor });
    longest = Math.max(longest, Date.now() - t1);
    console.log(`  lô ${++steps}: ${s.result.message}  (cursor ${Math.round((s.cursor?.length ?? 0) / 1024)} KB)`);
  }
  show('Cách 2 (start/step)', s.result, Date.now() - t, `, ${steps} lô, lô dài nhất ${(longest / 1000).toFixed(0)} giây`);

  const db = await mf.getD1Database('DB');
  const dump: Record<string, any[]> = {};
  for (const table of ['imported_companies', 'employer_jobs', 'imported_job_sources', 'crawler_runs']) dump[table] = (await db.prepare(`SELECT * FROM ${table}`).all()).results;
  await mkdir('data', { recursive: true });
  await writeFile('data/toolcrawl-demo.json', JSON.stringify(dump, null, 2));
  console.log('\nSố dòng trong D1:', Object.fromEntries(Object.entries(dump).map(([k, v]) => [k, v.length])));
} finally {
  await mf.dispose();
}
