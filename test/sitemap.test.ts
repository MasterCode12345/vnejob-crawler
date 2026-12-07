import { describe, expect, it } from 'vitest';
import { orderEntries, parseJobUrlset, parseSitemapIndex, pickViJobSitemaps } from '../src/careerviet/sitemap.js';
import type { SitemapEntry } from '../src/careerviet/types.js';

const INDEX = `<?xml version="1.0" encoding="UTF-8"?>
<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <sitemap><loc>https://careerviet.vn/sitemap/searchjob.xml</loc><lastmod>2026-12-07T01:47:02.211Z</lastmod></sitemap>
  <sitemap><loc>https://careerviet.vn/sitemap/job_vi_0.xml</loc></sitemap>
  <sitemap><loc>https://careerviet.vn/sitemap/job_en_0.xml</loc></sitemap>
  <sitemap><loc>https://careerviet.vn/sitemap/job_vi_1.xml</loc></sitemap>
  <sitemap><loc>https://careerviet.vn/sitemap/job_vi_2.xml</loc></sitemap>
  <sitemap><loc>https://careerviet.vn/sitemap/job_current_date.xml</loc></sitemap>
</sitemapindex>`;

const URLSET = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">
<url><loc>https://careerviet.vn/vi/tim-viec-lam/nhan-vien-phuc-vu.35C8FE0A.html</loc><changefreq>hourly</changefreq><lastmod>2026-12-07T05:23:47Z</lastmod><image:image><image:loc>https://images.careerviet.vn/x.jpg</image:loc></image:image></url>
<url><loc>https://careerviet.vn/en/search-job/nhan-vien-phuc-vu.35C8FE0A.html</loc><lastmod>2026-12-07</lastmod></url>
<url><loc>https://careerviet.vn/vi/tim-viec-lam/.35C8ED16.html</loc><lastmod>2026-12-06T14:17:22Z</lastmod></url>
<url><loc>https://careerviet.vn/vi/tim-viec-lam/khong-co-id.html</loc><lastmod>2026-12-06T14:17:22Z</lastmod></url>
<url><loc>https://careerviet.vn/vi/tim-viec-lam/cu-hon.35C8B1B5.html</loc><lastmod>2026-12-01T08:00:00Z</lastmod></url>
<url><loc>https://careerviet.vn/vi/tim-viec-lam/khong-lastmod.35C8B1B6.html</loc></url>
</urlset>`;

describe('sitemap', () => {
  it('đọc sitemap index và chọn job_vi_*', () => {
    const all = parseSitemapIndex(INDEX);
    expect(all).toHaveLength(6);
    expect(pickViJobSitemaps(all)).toEqual([
      'https://careerviet.vn/sitemap/job_vi_0.xml',
      'https://careerviet.vn/sitemap/job_vi_1.xml',
      'https://careerviet.vn/sitemap/job_vi_2.xml',
    ]);
  });

  it('chỉ lấy /vi/tim-viec-lam/, bỏ /en/ và URL không có ID; lastmod đọc theo giờ VN', () => {
    const entries = parseJobUrlset(URLSET);
    expect(entries).toEqual([
      { url: 'https://careerviet.vn/vi/tim-viec-lam/nhan-vien-phuc-vu.35C8FE0A.html', jobId: '35C8FE0A', lastmod: '2026-12-06T22:23:47.000Z' },
      { url: 'https://careerviet.vn/vi/tim-viec-lam/.35C8ED16.html', jobId: '35C8ED16', lastmod: '2026-12-06T07:17:22.000Z' },
      { url: 'https://careerviet.vn/vi/tim-viec-lam/cu-hon.35C8B1B5.html', jobId: '35C8B1B5', lastmod: '2026-12-01T01:00:00.000Z' },
      { url: 'https://careerviet.vn/vi/tim-viec-lam/khong-lastmod.35C8B1B6.html', jobId: '35C8B1B6', lastmod: null },
    ]);
  });

  it('urlset 1 phần tử vẫn là mảng', () => {
    const one = `<urlset><url><loc>https://careerviet.vn/vi/tim-viec-lam/a.35C8FE0A.html</loc><lastmod>2026-12-07</lastmod></url></urlset>`;
    expect(parseJobUrlset(one)).toEqual([
      { url: 'https://careerviet.vn/vi/tim-viec-lam/a.35C8FE0A.html', jobId: '35C8FE0A', lastmod: '2026-12-06T17:00:00.000Z' },
    ]);
  });

  it('newest: sắp lastmod giảm dần, lọc --since, bỏ trùng', () => {
    const entries = parseJobUrlset(URLSET);
    const dup = { ...entries[2]!, lastmod: '2026-12-06T10:00:00.000Z' }; // bản mới hơn của 35C8B1B5
    expect(orderEntries([...entries, dup]).map((e) => e.jobId)).toEqual(['35C8FE0A', '35C8B1B5', '35C8ED16', '35C8B1B6']);
    // since 2026-12-02 (00:00 giờ VN): bỏ tin cũ và tin không có lastmod
    expect(orderEntries(entries, { since: '2026-12-01T17:00:00.000Z' }).map((e) => e.jobId)).toEqual(['35C8FE0A', '35C8ED16']);
  });

  describe('random', () => {
    const many: SitemapEntry[] = Array.from({ length: 50 }, (_, i) => {
      const id = (0x35c80000 + i).toString(16).toUpperCase();
      return { url: `https://careerviet.vn/vi/tim-viec-lam/x.${id}.html`, jobId: id, lastmod: `2026-12-0${(i % 7) + 1}T00:00:00.000Z` };
    });

    it('cùng seed -> cùng thứ tự, kể cả khi thứ tự đầu vào khác', () => {
      const a = orderEntries(many, { sample: 'random', seed: 42 }).map((e) => e.jobId);
      const b = orderEntries([...many].reverse(), { sample: 'random', seed: 42 }).map((e) => e.jobId);
      expect(a).toEqual(b);
      expect(a).toHaveLength(50);
    });

    it('seed khác -> thứ tự khác; không phải thứ tự lastmod', () => {
      const a = orderEntries(many, { sample: 'random', seed: 42 }).map((e) => e.jobId);
      const c = orderEntries(many, { sample: 'random', seed: 7 }).map((e) => e.jobId);
      const newest = orderEntries(many).map((e) => e.jobId);
      expect(a).not.toEqual(c);
      expect(a).not.toEqual(newest);
    });

    it('thêm tin mới không làm đảo thứ tự tương đối các tin cũ', () => {
      const before = orderEntries(many.slice(0, 40), { sample: 'random', seed: 42 }).map((e) => e.jobId);
      const after = orderEntries(many, { sample: 'random', seed: 42 })
        .map((e) => e.jobId)
        .filter((id) => before.includes(id));
      expect(after).toEqual(before);
    });

    it('lọc --since trước khi chọn ngẫu nhiên', () => {
      const r = orderEntries(many, { sample: 'random', seed: 42, since: '2026-12-06T00:00:00.000Z' });
      expect(r.every((e) => e.lastmod! >= '2026-12-06')).toBe(true);
      expect(r.length).toBeGreaterThan(0);
    });
  });
});
