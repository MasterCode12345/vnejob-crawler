import { createHash } from 'node:crypto';
import { XMLParser } from 'fast-xml-parser';
import { parseVnWallClock } from '../normalize/date.js';
import { extractJobId } from './parser.js';
import type { SitemapEntry } from './types.js';

export const SITEMAP_INDEX_URL = 'https://careerviet.vn/sitemap/sitemap.xml';
export const TODAY_SITEMAP_URL = 'https://careerviet.vn/sitemap/job_current_date.xml';

/** Chỉ lấy tin tiếng Việt: /vi/tim-viec-lam/... (bỏ /en/search-job/...). */
const VI_JOB_URL_RE = /^https:\/\/careerviet\.vn\/vi\/tim-viec-lam\/[^/?#]*\.[0-9A-F]{8}\.html$/;

const xml = new XMLParser({
  ignoreAttributes: true,
  removeNSPrefix: true,
  isArray: (name) => name === 'url' || name === 'sitemap',
  parseTagValue: false,
  trimValues: true,
});

const asString = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v.trim() : null);

/** sitemap index -> danh sách URL sitemap con. */
export function parseSitemapIndex(text: string): string[] {
  const doc = xml.parse(text) as { sitemapindex?: { sitemap?: Array<{ loc?: unknown }> } };
  return (doc.sitemapindex?.sitemap ?? []).map((s) => asString(s.loc)).filter((s): s is string => !!s);
}

/** Lọc các sitemap tin tiếng Việt (job_vi_0.xml, job_vi_1.xml, ...). */
export function pickViJobSitemaps(urls: string[]): string[] {
  return urls.filter((u) => /\/job_vi_\d+\.xml$/.test(u));
}

/**
 * urlset -> [{ url, jobId, lastmod }]. Chỉ giữ URL tin tiếng Việt.
 * lastmod của CareerViet ghi giờ VN nhưng gắn "Z" -> đọc như giờ VN.
 */
export function parseJobUrlset(text: string): SitemapEntry[] {
  const doc = xml.parse(text) as { urlset?: { url?: Array<{ loc?: unknown; lastmod?: unknown }> } };
  const out: SitemapEntry[] = [];
  for (const u of doc.urlset?.url ?? []) {
    const loc = asString(u.loc);
    if (!loc || !VI_JOB_URL_RE.test(loc)) continue;
    const jobId = extractJobId(loc);
    if (!jobId) continue;
    out.push({ url: loc, jobId, lastmod: parseVnWallClock(asString(u.lastmod)) });
  }
  return out;
}

export type SampleMode = 'newest' | 'random';

export interface OrderOptions {
  /** ISO UTC; chỉ giữ tin có lastmod >= since. */
  since?: string | null;
  /** newest (mặc định): lastmod giảm dần. random: thứ tự ngẫu nhiên cố định theo seed. */
  sample?: SampleMode;
  seed?: number;
}

/** Khóa ngẫu nhiên ổn định cho mỗi tin: không phụ thuộc thứ tự sitemap hay các tin khác. */
export function randomKey(seed: number, jobId: string): string {
  return createHash('sha256').update(`${seed}:${jobId}`).digest('hex');
}

/**
 * Bỏ trùng theo jobId (giữ lastmod mới nhất), lọc --since, rồi sắp thứ tự ứng viên:
 *  - newest: lastmod giảm dần (tin mới nhất trước)
 *  - random: theo sha256(seed:jobId) -> chạy lại với cùng seed ra cùng thứ tự
 * Không cắt --limit ở đây: crawler đi lần lượt cho tới khi GHI RA đủ số tin.
 */
export function orderEntries(entries: SitemapEntry[], opts: OrderOptions = {}): SitemapEntry[] {
  const byId = new Map<string, SitemapEntry>();
  for (const e of entries) {
    const prev = byId.get(e.jobId);
    if (!prev || (e.lastmod ?? '') > (prev.lastmod ?? '')) byId.set(e.jobId, e);
  }
  let list = [...byId.values()];
  if (opts.since) {
    const since = Date.parse(opts.since);
    list = list.filter((e) => e.lastmod != null && Date.parse(e.lastmod) >= since);
  }
  if (opts.sample === 'random') {
    const seed = opts.seed ?? 0;
    const keyed = list.map((e) => ({ e, k: randomKey(seed, e.jobId) }));
    keyed.sort((a, b) => (a.k < b.k ? -1 : a.k > b.k ? 1 : 0));
    return keyed.map((x) => x.e);
  }
  list.sort((a, b) => {
    const ta = a.lastmod ? Date.parse(a.lastmod) : -Infinity;
    const tb = b.lastmod ? Date.parse(b.lastmod) : -Infinity;
    return tb - ta || (a.jobId < b.jobId ? 1 : -1);
  });
  return list;
}
