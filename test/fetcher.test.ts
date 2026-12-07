import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { HtmlCache } from '../src/careerviet/cache.js';
import { BlockDetector, BlockedError, PoliteFetcher, RateGate, RobotsDisallowedError } from '../src/careerviet/fetcher.js';
import type { CrawlConfig } from '../src/config.js';

const ROBOTS = `User-agent: *
Disallow: /vi/jobs/*
Disallow: /api/*
Disallow: /*_rsc=
`;

const cfg: CrawlConfig = {
  userAgent: 'TestBot/1.0',
  minDelayMs: 2000,
  maxDelayMs: 3000,
  concurrency: 1,
  maxRetries: 2,
  timeoutMs: 1000,
  blockThreshold: 3,
};

type Route = (url: string, n: number) => Response;

function makeFetcher(route: Route) {
  const calls: string[] = [];
  const sleeps: number[] = [];
  const hits = new Map<string, number>();
  const fakeFetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    calls.push(url);
    expect((init?.headers as Record<string, string>)['User-Agent']).toBe('TestBot/1.0');
    expect(init?.redirect).toBe('manual');
    const n = (hits.get(url) ?? 0) + 1;
    hits.set(url, n);
    if (url.endsWith('/robots.txt')) return new Response(ROBOTS, { status: 200 });
    return route(url, n);
  }) as typeof fetch;
  const fetcher = new PoliteFetcher(cfg, { fetch: fakeFetch, sleep: async (ms) => void sleeps.push(ms), random: () => 0 });
  return { fetcher, calls, sleeps };
}

describe('PoliteFetcher', () => {
  it('chặn URL bị robots.txt cấm, không gửi request', async () => {
    const { fetcher, calls } = makeFetcher(() => new Response('ok'));
    await fetcher.init();
    await expect(fetcher.get('https://careerviet.vn/vi/jobs/abc')).rejects.toBeInstanceOf(RobotsDisallowedError);
    await expect(fetcher.get('https://careerviet.vn/vi/tim-viec-lam/a.35C8BE3F.html?_rsc=1')).rejects.toBeInstanceOf(RobotsDisallowedError);
    expect(calls).toEqual(['https://careerviet.vn/robots.txt']);
    expect(fetcher.isAllowed('https://careerviet.vn/vi/tim-viec-lam/a.35C8BE3F.html')).toBe(true);
    expect(fetcher.isAllowed('https://careerviet.vn/sitemap/job_vi_0.xml')).toBe(true);
  });

  it('theo redirect và kiểm tra robots ở URL đích', async () => {
    const { fetcher } = makeFetcher((url) =>
      url.endsWith('/.35C8ED16.html')
        ? new Response(null, { status: 301, headers: { location: '/vi/tim-viec-lam/info.35C8ED16.html' } })
        : url.endsWith('/bad.html')
          ? new Response(null, { status: 302, headers: { location: '/vi/jobs/x' } })
          : new Response('<h1 class="title">x</h1>'),
    );
    await fetcher.init();
    const r = await fetcher.get('https://careerviet.vn/vi/tim-viec-lam/.35C8ED16.html');
    expect(r.status).toBe(200);
    expect(r.finalUrl).toBe('https://careerviet.vn/vi/tim-viec-lam/info.35C8ED16.html');
    await expect(fetcher.get('https://careerviet.vn/vi/tim-viec-lam/bad.html')).rejects.toBeInstanceOf(RobotsDisallowedError);
  });

  it('retry có backoff khi 429/5xx, tôn trọng Retry-After', async () => {
    const { fetcher, calls, sleeps } = makeFetcher((_, n) =>
      n === 1 ? new Response('busy', { status: 429, headers: { 'retry-after': '7' } }) : n === 2 ? new Response('err', { status: 503 }) : new Response('ok'),
    );
    await fetcher.init();
    const r = await fetcher.get('https://careerviet.vn/vi/tim-viec-lam/a.35C8BE3F.html');
    expect(r.status).toBe(200);
    expect(calls.filter((c) => c.includes('35C8BE3F'))).toHaveLength(3);
    expect(sleeps).toContain(7000); // Retry-After
    expect(sleeps).toContain(10_000); // 5000 * 2^1
    expect(fetcher.stats.retries).toBe(2);
  });

  it('403 không retry', async () => {
    const { fetcher, calls } = makeFetcher(() => new Response('forbidden', { status: 403 }));
    await fetcher.init();
    expect((await fetcher.get('https://careerviet.vn/vi/tim-viec-lam/a.35C8BE3F.html')).status).toBe(403);
    expect(calls).toHaveLength(2); // robots + 1
  });

  it('hết lượt retry -> trả về mã lỗi cuối', async () => {
    const { fetcher } = makeFetcher(() => new Response('busy', { status: 429 }));
    await fetcher.init();
    expect((await fetcher.get('https://careerviet.vn/vi/tim-viec-lam/a.35C8BE3F.html')).status).toBe(429);
  });

  it('robots.txt lỗi 5xx -> dừng', async () => {
    const f = new PoliteFetcher({ ...cfg, maxRetries: 0 }, { fetch: (async () => new Response('x', { status: 500 })) as typeof fetch, sleep: async () => undefined });
    await expect(f.init()).rejects.toThrow(/robots\.txt/);
  });
});

describe('RateGate', () => {
  it('giãn cách >= minDelay giữa các request, kể cả gọi song song', async () => {
    let now = 0;
    const starts: number[] = [];
    const gate = new RateGate(2000, 3000, async (ms) => void (now += ms), () => now, () => 0.5);
    await Promise.all([0, 1, 2].map(async () => {
      await gate.wait();
      starts.push(now);
    }));
    expect(starts).toEqual([0, 2500, 5000]);
  });
});

describe('BlockDetector', () => {
  it('dừng khi đủ N trang bất thường liên tiếp; trang bình thường thì đặt lại', () => {
    const d = new BlockDetector(3);
    d.blocked('403');
    d.blocked('403');
    d.ok();
    d.blocked('no content');
    d.blocked('429');
    expect(() => d.blocked('403')).toThrow(BlockedError);
  });
});

describe('HtmlCache', () => {
  let dir = '';
  afterAll(async () => {
    if (dir) await rm(dir, { recursive: true, force: true });
  });

  it('ghi/đọc gzip + meta; isFresh theo lastmod', async () => {
    dir = await mkdtemp(join(tmpdir(), 'vnejob-cache-'));
    const cache = new HtmlCache(dir);
    const meta = { url: 'u', finalUrl: 'u', lastmod: '2026-12-06T22:00:00.000Z', fetchedAt: '2026-12-07T02:00:00.000Z', status: 200 };
    await cache.write('35C8BE3F', '<p>Xin chào</p>', meta);
    expect(await cache.read('35C8BE3F')).toEqual({ html: '<p>Xin chào</p>', meta });
    expect(await cache.read('35C8FFFF')).toBeNull();
    expect(HtmlCache.isFresh(meta, '2026-12-06T22:00:00.000Z')).toBe(true);
    expect(HtmlCache.isFresh(meta, '2026-12-07T03:00:00.000Z')).toBe(false); // tin sửa sau lần tải
    expect(HtmlCache.isFresh(meta, null)).toBe(true);
    await expect(cache.write('../x', 'a', meta)).rejects.toThrow();
  });
});
