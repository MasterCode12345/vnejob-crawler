import { readFile } from 'node:fs/promises';
import { Response as MfResponse } from 'miniflare';
import { expect, it } from 'vitest';
import { OUT_JS, OUT_TYPES, bundleToolCrawl, toolCrawlTypes } from '../../scripts/build-toolcrawl.js';
import { FakeSite } from '../helpers/fake-site.js';
import { startExampleWorker } from '../helpers/worker.js';

it('bản đóng gói đã commit khớp với source (chạy "npm run build:toolcrawl" nếu lỗi)', async () => {
  expect((await readFile(OUT_JS, 'utf8')) === (await bundleToolCrawl())).toBe(true);
  expect(await readFile(OUT_TYPES, 'utf8')).toBe(await toolCrawlTypes());
});

// Chờ thật 2–3 giây giữa các request như khi chạy thật.
it('handler ví dụ chạy trong runtime Workers, không bật nodejs_compat', { timeout: 60_000 }, async () => {
  const c = { id: '35A00001', name: 'Công ty TNHH Một', type: 'Cổ phần', jobs: [{ id: '35C10001' }] };
  const site = new FakeSite([c], [[[c.id, '35C10001']]]);
  const toMf = async (r: Response) => new MfResponse(await r.arrayBuffer(), { status: r.status, headers: { 'content-type': r.headers.get('content-type') ?? 'text/plain' } });
  const mf = await startExampleWorker({ outboundService: (req: { url: string }) => toMf(site.respond(req.url)) } as object);
  try {
    const post = async (action: string, body: unknown) => {
      const r = await mf.dispatchFetch(`http://x/api/admin/crawler/careerviet/${action}`, { method: 'POST', body: JSON.stringify(body) });
      return { status: r.status, body: (await r.json()) as any };
    };
    expect((await post('run', { startPage: 0, pageCount: 1, maxCompanies: 1 })).status).toBe(400);
    expect((await post('step', { cursor: 'x' })).status).toBe(400);

    const r = await post('run', { startPage: 1, pageCount: 1, maxCompanies: 1, updateExisting: false });
    expect(r).toMatchObject({ status: 200, body: { status: 'completed', inserted: 1, jobsInserted: 1, errors: [], requests: 6 } });
    const db = await mf.getD1Database('DB');
    expect(await db.prepare('SELECT j.province, c.logo_url FROM employer_jobs j JOIN imported_companies c ON c.id=j.employer_id').first()).toEqual({
      province: 'Hồ Chí Minh',
      logo_url: `https://cdn.example.vn/imported-companies/careerviet/${c.id}.png`,
    });
    expect(await db.prepare('SELECT status, inserted FROM crawler_runs').first()).toEqual({ status: 'completed', inserted: 1 });
    expect(await ((await mf.getR2Bucket('STORAGE')) as any).head(`imported-companies/careerviet/${c.id}.png`).then((o: any) => o?.size)).toBe(15);

    const start = await post('start', { startPage: 1, pageCount: 1, maxCompanies: 1, updateExisting: false });
    expect(start).toMatchObject({ status: 200, body: { done: false } });
    expect((await post('run', { startPage: 1, pageCount: 1, maxCompanies: 1 })).status).toBe(409);
    expect(await post('step', { cursor: start.body.cursor })).toMatchObject({ status: 200, body: { done: true, cursor: null, result: { duplicates: 1, jobsInserted: 0 } } });
  } finally {
    await mf.dispose();
  }
});

it('handler ví dụ từ chối khi chưa thay phần kiểm tra quyền', { timeout: 30_000 }, async () => {
  const mf = await startExampleWorker({ bindings: {} } as object);
  try {
    const r = await mf.dispatchFetch('http://x/api/admin/crawler/careerviet/run', { method: 'POST', body: '{}' });
    expect(r.status).toBe(403);
  } finally {
    await mf.dispose();
  }
});
