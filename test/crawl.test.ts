import { readFileSync } from 'node:fs';
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { runCrawl, type CrawlOptions } from '../src/careerviet/crawl.js';
import type { StagingRecord } from '../src/careerviet/types.js';
import { loadConfig } from '../src/config.js';

const FIX = join(import.meta.dirname, 'fixtures');
const page = (id: string) => readFileSync(join(FIX, `${id}.html`), 'utf8');
// Tin giả cùng công ty với 35C8BE3F (Nabati) để thử --max-per-company.
const CLONE = page('35C8BE3F').replaceAll('35C8BE3F', '35C8AAAA');
const COMPANY = readFileSync(join(FIX, 'company', '35A66391.html'), 'utf8');

const JOBS: Array<[string, string, string]> = [
  // [jobId, html, lastmod (giờ VN)] — sắp theo lastmod giảm dần: AAAA, BE3F, BE78, BE69, ED16
  ['35C8AAAA', CLONE, '2026-12-07T05:00:00Z'],
  ['35C8BE3F', page('35C8BE3F'), '2026-12-07T04:00:00Z'],
  ['35C8BE78', page('35C8BE78'), '2026-12-07T03:00:00Z'], // hết hạn 30/11/2026
  ['35C8BE69', page('35C8BE69'), '2026-12-07T02:00:00Z'],
  ['35C8ED16', page('35C8ED16'), '2026-12-07T01:00:00Z'],
];
const url = (id: string) => `https://careerviet.vn/vi/tim-viec-lam/x.${id}.html`;

function fakeFetch(requests: string[]) {
  return (async (input: string | URL | Request) => {
    const u = String(input);
    requests.push(u);
    if (u === 'https://careerviet.vn/robots.txt') return new Response('User-agent: *\nDisallow: /vi/jobs/*\n');
    if (u.endsWith('/sitemap/sitemap.xml'))
      return new Response('<sitemapindex><sitemap><loc>https://careerviet.vn/sitemap/job_vi_0.xml</loc></sitemap></sitemapindex>');
    if (u.endsWith('/sitemap/job_vi_0.xml'))
      return new Response(`<urlset>${JOBS.map(([id, , lm]) => `<url><loc>${url(id)}</loc><lastmod>${lm}</lastmod></url>`).join('')}</urlset>`);
    const job = JOBS.find(([id]) => u === url(id));
    if (job) return new Response(job[1]);
    if (u.includes('/nha-tuyen-dung/') && u.includes('35A66391')) return new Response(COMPANY);
    return new Response('not found', { status: 404 });
  }) as typeof fetch;
}

let dir = '';
afterEach(async () => {
  if (dir) await rm(dir, { recursive: true, force: true });
});

async function crawl(opts: CrawlOptions) {
  dir = await mkdtemp(join(tmpdir(), 'vnejob-crawl-'));
  const config = loadConfig({ DATA_DIR: dir, CRAWL_MIN_DELAY_MS: '500', CRAWL_MAX_DELAY_MS: '500' });
  const requests: string[] = [];
  const report = await runCrawl(config, opts, {
    fetch: fakeFetch(requests),
    sleep: async () => undefined,
    log: () => undefined,
    today: '2026-12-07',
  });
  const text = await readFile(report.outFile, 'utf8');
  const records = text.trim() ? text.trim().split('\n').map((l) => JSON.parse(l) as StagingRecord) : [];
  return { report, records, requests };
}

describe('runCrawl', () => {
  it('--limit tính theo số tin GHI RA; tin hết hạn và vượt giới hạn/công ty không tính', async () => {
    const { report, records } = await crawl({ limit: 3, maxPerCompany: 1 });
    expect(records.map((r) => r.job.source_job_id)).toEqual(['35C8AAAA', '35C8BE69', '35C8ED16']);
    expect(report.counts).toMatchObject({ written: 3, skippedCompanyCap: 1, skippedExpired: 1, examined: 5, errors: 0 });
    expect(report.stopReason).toBe('limit');
    // tin vượt giới hạn vẫn được cache
    const cached = await readdir(join(dir, 'raw'));
    expect(cached).toContain('35C8BE3F.html.gz');
    expect(report.missing.maxJobsPerCompany?.count).toBe(1);
  });

  it('không giới hạn công ty -> 2 tin Nabati; dừng khi hết ứng viên', async () => {
    const { report, records } = await crawl({});
    expect(records).toHaveLength(4);
    expect(report.stopReason).toBe('exhausted');
    expect(report.missing.maxJobsPerCompany).toMatchObject({ sourceCompanyId: '35A66391', count: 2 });
  });

  it('--max-requests: dừng trước khi tải trang vượt ngưỡng', async () => {
    // robots + sitemap index + job_vi_0 = 3 request, còn 1 request cho 1 trang tin
    const { report, records, requests } = await crawl({ maxRequests: 4 });
    expect(requests).toHaveLength(4);
    expect(records).toHaveLength(1);
    expect(report.stopReason).toBe('max-requests');
  });

  it('--with-companies: lấy địa chỉ/loại hình từ trang công ty, mỗi công ty chỉ tải 1 lần', async () => {
    const { report, records, requests } = await crawl({ withCompanies: true });
    const nabati = records.filter((r) => r.company?.source_company_id === '35A66391');
    expect(nabati).toHaveLength(2);
    expect(nabati[0]!.company).toMatchObject({ company_type: '100% vốn nước ngoài', address: expect.stringContaining('Phượng Long') });
    expect(requests.filter((u) => u.includes('35A66391'))).toHaveLength(1);
    expect(report.counts.companiesFetched).toBe(1);
    expect(report.counts.companyErrors).toBe(2); // 2 công ty còn lại trả 404
  });

  it('chạy lại dùng cache: chỉ tải robots + sitemap', async () => {
    dir = await mkdtemp(join(tmpdir(), 'vnejob-crawl-'));
    const config = loadConfig({ DATA_DIR: dir, CRAWL_MIN_DELAY_MS: '500', CRAWL_MAX_DELAY_MS: '500' });
    const deps = { sleep: async () => undefined, log: () => undefined, today: '2026-12-07' };
    await runCrawl(config, {}, { ...deps, fetch: fakeFetch([]) });
    const again: string[] = [];
    const r2 = await runCrawl(config, {}, { ...deps, fetch: fakeFetch(again) });
    expect(again).toHaveLength(3);
    expect(r2.counts.fromCache).toBe(5);
    expect(r2.counts.written).toBe(4);
  });

  it('--offline: chuẩn hóa lại đúng các tin đã xuất, từ cache, 0 request', async () => {
    dir = await mkdtemp(join(tmpdir(), 'vnejob-crawl-'));
    const config = loadConfig({ DATA_DIR: dir, CRAWL_MIN_DELAY_MS: '500', CRAWL_MAX_DELAY_MS: '500' });
    const deps = { sleep: async () => undefined, log: () => undefined, today: '2026-12-07' };
    const first = await runCrawl(config, { limit: 3, maxPerCompany: 1, withCompanies: true }, { ...deps, fetch: fakeFetch([]) });
    const before = (await readFile(first.outFile, 'utf8')).trim().split('\n').map((l) => JSON.parse(l) as StagingRecord);

    const offlineRequests: string[] = [];
    const r = await runCrawl(config, { limit: 3, maxPerCompany: 1, withCompanies: true, offline: true }, { ...deps, fetch: fakeFetch(offlineRequests) });
    const after = (await readFile(r.outFile, 'utf8')).trim().split('\n').map((l) => JSON.parse(l) as StagingRecord);
    expect(offlineRequests).toEqual([]);
    expect(r.http.requests).toBe(0);
    expect(r.counts).toMatchObject({ written: 3, fromCache: 3, fetched: 0, companiesFetched: 0, errors: 0 });
    expect(after.map((x) => [x.job.source_job_id, x.job.content_hash, x.company?.content_hash])).toEqual(
      before.map((x) => [x.job.source_job_id, x.job.content_hash, x.company?.content_hash]),
    );

    // Thiếu cache -> ghi lỗi, KHÔNG tải từ mạng.
    await rm(join(dir, 'raw', '35C8BE69.html.gz'));
    const missing: string[] = [];
    const r3 = await runCrawl(config, { offline: true, withCompanies: true }, { ...deps, fetch: fakeFetch(missing) });
    expect(missing).toEqual([]);
    expect(r3.counts).toMatchObject({ written: 2, errors: 1 });
  });

  it('--offline giữ cả tin nay đã hết hạn (để làm sạch lại staging)', async () => {
    dir = await mkdtemp(join(tmpdir(), 'vnejob-crawl-'));
    const config = loadConfig({ DATA_DIR: dir, CRAWL_MIN_DELAY_MS: '500', CRAWL_MAX_DELAY_MS: '500' });
    const deps = { sleep: async () => undefined, log: () => undefined, fetch: fakeFetch([]) };
    const first = await runCrawl(config, { limit: 3 }, { ...deps, today: '2026-12-07' });
    const r = await runCrawl(config, { offline: true }, { ...deps, today: '2028-01-01' });
    expect(r.counts).toMatchObject({ written: first.counts.written, skippedExpired: 0 });
    const after = (await readFile(r.outFile, 'utf8')).trim().split('\n').map((l) => JSON.parse(l) as StagingRecord);
    expect(after.every((x) => x.job.status === 'expired')).toBe(true);
  });

  it('--offline không đi cùng --refresh / --today', async () => {
    dir = await mkdtemp(join(tmpdir(), 'vnejob-crawl-'));
    const config = loadConfig({ DATA_DIR: dir });
    await expect(runCrawl(config, { offline: true, refresh: true }, { fetch: fakeFetch([]), log: () => undefined })).rejects.toThrow(/offline/);
  });

  it('random + seed: cùng seed cho cùng mẫu', async () => {
    const a = (await crawl({ sample: 'random', seed: 42, limit: 2 })).records.map((r) => r.job.source_job_id);
    const b = (await crawl({ sample: 'random', seed: 42, limit: 2 })).records.map((r) => r.job.source_job_id);
    expect(a).toEqual(b);
    expect(a).toHaveLength(2);
  });

  it('5 trang liên tiếp không có nội dung tin -> dừng hẳn (blocked)', async () => {
    dir = await mkdtemp(join(tmpdir(), 'vnejob-crawl-'));
    const config = loadConfig({ DATA_DIR: dir, CRAWL_MIN_DELAY_MS: '500', CRAWL_MAX_DELAY_MS: '500', CRAWL_BLOCK_THRESHOLD: '3' });
    const base = fakeFetch([]);
    const blockedFetch = (async (input: string | URL | Request) =>
      String(input).includes('/tim-viec-lam/') ? new Response('<html><body>Verifying you are human</body></html>') : base(input)) as typeof fetch;
    const r = await runCrawl(config, {}, { fetch: blockedFetch, sleep: async () => undefined, log: () => undefined, today: '2026-12-07' });
    expect(r.stopReason).toBe('blocked');
    expect(r.blocked).toMatch(/3 trang liên tiếp/);
    expect(r.counts.suspectedBlocked).toBe(3);
    expect(r.counts.written).toBe(0);
  });
});
