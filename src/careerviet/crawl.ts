import { createWriteStream } from 'node:fs';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { AppConfig } from '../config.js';
import { todayVn } from '../normalize/date.js';
import { normalizeJob } from '../normalize/job.js';
import { MissingStats, type MissingReport } from '../stats.js';
import { HtmlCache } from './cache.js';
import { BlockDetector, BlockedError, PoliteFetcher, RobotsDisallowedError, type FetcherDeps } from './fetcher.js';
import { looksLikeJobPage, parseCompanyPage, parseJobPage } from './parser.js';
import {
  SITEMAP_INDEX_URL,
  TODAY_SITEMAP_URL,
  orderEntries,
  parseJobUrlset,
  parseSitemapIndex,
  pickViJobSitemaps,
  type SampleMode,
} from './sitemap.js';
import { trimHtmlForCache } from './trim.js';
import type { CareerVietCompany, CareerVietCompanyPage, SitemapEntry } from './types.js';

export const DEFAULT_MAX_REQUESTS = 500;

export interface CrawlOptions {
  /** Số tin GHI RA mục tiêu (tin bị loại không tính). null = không giới hạn. */
  limit?: number | null;
  /** ISO UTC */
  since?: string | null;
  today?: boolean;
  sample?: SampleMode;
  seed?: number;
  /** Tối đa N tin mỗi công ty trong output (tin vượt vẫn được cache). */
  maxPerCompany?: number | null;
  /** Dừng khi tổng số HTTP request của lần chạy đạt ngưỡng này. */
  maxRequests?: number;
  withCompanies?: boolean;
  /** Bỏ qua cache, tải lại toàn bộ. */
  refresh?: boolean;
  /**
   * Không gọi mạng (kể cả robots.txt, sitemap): chuẩn hóa lại đúng các tin trong file NDJSON `offlineFrom`
   * (mặc định data/out/careerviet.ndjson) từ HTML đã cache. Tin/công ty không có trong cache -> ghi lỗi.
   * Tin đã hết hạn vẫn được ghi ra (status = expired).
   */
  offline?: boolean;
  offlineFrom?: string;
}

export interface CrawlCounts {
  candidates: number;
  examined: number;
  written: number;
  fromCache: number;
  fetched: number;
  skippedExpired: number;
  skippedNotFound: number;
  skippedRobots: number;
  skippedCompanyCap: number;
  suspectedBlocked: number;
  errors: number;
  companiesFetched: number;
  companiesFromCache: number;
  companyErrors: number;
}

export type StopReason = 'limit' | 'exhausted' | 'max-requests' | 'blocked';

export interface CrawlReport {
  startedAt: string;
  finishedAt: string;
  durationSec: number;
  options: CrawlOptions;
  sitemaps: string[];
  sitemapEntries: number;
  counts: CrawlCounts;
  http: { requests: number; retries: number; bytes: number };
  stopReason: StopReason;
  blocked: string | null;
  outFile: string;
  errorsFile: string;
  missing: MissingReport;
}

type Log = (msg: string) => void;

class StopCrawl extends Error {
  constructor(readonly reason: StopReason) {
    super(reason);
  }
}

/** Bổ sung thông tin từ trang công ty vào dữ liệu công ty lấy trên trang tin (giá trị trang tin được ưu tiên). */
export function mergeCompanyPage(base: CareerVietCompany, page: CareerVietCompanyPage | null): CareerVietCompany {
  if (!page) return base;
  return {
    sourceCompanyId: base.sourceCompanyId ?? page.sourceCompanyId,
    url: base.url ?? page.url,
    name: base.name ?? page.name,
    logoUrl: base.logoUrl ?? page.logoUrl,
    website: base.website ?? page.website,
    size: base.size ?? page.size,
    type: base.type ?? page.type,
    descriptionHtml: base.descriptionHtml ?? page.descriptionHtml,
    address: base.address ?? page.address,
  };
}

/** Danh sách tin của lần xuất trước (để chạy --offline): url, jobId, sitemap_lastmod. */
export async function entriesFromNdjson(file: string): Promise<SitemapEntry[]> {
  let text: string;
  try {
    text = await readFile(file, 'utf8');
  } catch {
    throw new Error(`--offline cần file ${file} từ lần crawl trước`);
  }
  return text
    .split('\n')
    .filter((l) => l.trim())
    .map((l, i) => {
      const job = (JSON.parse(l) as { job?: { source_url?: string; source_job_id?: string; sitemap_lastmod?: string | null } }).job;
      if (!job?.source_url || !job.source_job_id) throw new Error(`${file} dòng ${i + 1}: thiếu source_url/source_job_id`);
      return { url: job.source_url, jobId: job.source_job_id, lastmod: job.sitemap_lastmod ?? null };
    });
}

async function loadSitemapEntries(fetcher: PoliteFetcher, today: boolean, log: Log): Promise<{ files: string[]; entries: SitemapEntry[] }> {
  const getXml = async (url: string) => {
    const res = await fetcher.get(url);
    if (res.status !== 200) throw new Error(`Không tải được sitemap ${url} (HTTP ${res.status})`);
    return res.body;
  };
  if (today) {
    const entries = parseJobUrlset(await getXml(TODAY_SITEMAP_URL));
    log(`Sitemap tin trong ngày: ${entries.length} tin /vi/`);
    return { files: [TODAY_SITEMAP_URL], entries };
  }
  const files = pickViJobSitemaps(parseSitemapIndex(await getXml(SITEMAP_INDEX_URL)));
  if (files.length === 0) throw new Error('Sitemap index không có file job_vi_*.xml');
  const entries: SitemapEntry[] = [];
  for (const f of files) {
    const list = parseJobUrlset(await getXml(f));
    log(`Sitemap ${f.split('/').pop()}: ${list.length} tin`);
    entries.push(...list);
  }
  return { files, entries };
}

export interface CrawlDeps extends FetcherDeps {
  log?: Log;
  /** Hôm nay (YYYY-MM-DD, giờ VN) để xét hết hạn — mặc định lấy theo đồng hồ hệ thống. */
  today?: string;
}

export async function runCrawl(config: AppConfig, opts: CrawlOptions, deps: CrawlDeps = {}): Promise<CrawlReport> {
  const log: Log = deps.log ?? ((m) => console.log(m));
  const t0 = Date.now();
  const startedAt = new Date(t0).toISOString();
  const { paths } = config;
  await Promise.all([paths.raw, paths.rawCompany, paths.out, paths.reports].map((d) => mkdir(d, { recursive: true })));

  const outFile = join(paths.out, 'careerviet.ndjson');
  const tmpFile = `${outFile}.tmp`;
  const stamp = startedAt.replace(/[-:]/g, '').replace(/\..+$/, '').replace('T', '-');
  const errorsFile = join(paths.reports, `crawl-errors-${stamp}.ndjson`);
  const limit = opts.limit ?? null;
  const maxRequests = opts.maxRequests ?? DEFAULT_MAX_REQUESTS;

  const fetcher = new PoliteFetcher(config.crawl, { ...deps, log });
  const jobCache = new HtmlCache(paths.raw);
  const companyCache = new HtmlCache(paths.rawCompany);
  const detector = new BlockDetector(config.crawl.blockThreshold);
  const stats = new MissingStats();
  const counts: CrawlCounts = {
    candidates: 0,
    examined: 0,
    written: 0,
    fromCache: 0,
    fetched: 0,
    skippedExpired: 0,
    skippedNotFound: 0,
    skippedRobots: 0,
    skippedCompanyCap: 0,
    suspectedBlocked: 0,
    errors: 0,
    companiesFetched: 0,
    companiesFromCache: 0,
    companyErrors: 0,
  };
  const errorLines: string[] = [];
  const recordError = (jobId: string, url: string, stage: string, err: unknown) => {
    counts.errors++;
    const message = err instanceof Error ? err.message : String(err);
    errorLines.push(JSON.stringify({ jobId, url, stage, message, at: new Date().toISOString() }));
    log(`  ✗ ${jobId} lỗi (${stage}): ${message}`);
  };
  /** Gọi trước mỗi lần tải trang qua mạng. */
  const ensureBudget = () => {
    if (opts.offline) throw new Error('chế độ offline không được gửi request');
    if (fetcher.stats.requests >= maxRequests) throw new StopCrawl('max-requests');
  };

  const offline = !!opts.offline;
  if (offline && (opts.refresh || opts.today)) throw new Error('--offline không dùng cùng --refresh hoặc --today');
  let files: string[];
  let entries: SitemapEntry[];
  if (offline) {
    const from = opts.offlineFrom ?? outFile;
    entries = await entriesFromNdjson(from);
    files = [from];
    log(`Chế độ offline: ${entries.length} tin từ ${from}, chỉ dùng HTML đã cache, không gửi request nào.`);
  } else {
    log(`Đọc robots.txt...`);
    await fetcher.init();
    ({ files, entries } = await loadSitemapEntries(fetcher, !!opts.today, log));
  }
  const ordered = orderEntries(entries, { since: opts.since ?? null, sample: opts.sample ?? 'newest', seed: opts.seed });
  counts.candidates = ordered.length;
  log(
    `Ứng viên: ${ordered.length}/${entries.length} tin` +
      `${opts.since ? ` (lastmod từ ${opts.since})` : ''}, thứ tự ${opts.sample === 'random' ? `ngẫu nhiên seed=${opts.seed ?? 0}` : 'mới nhất trước'}` +
      `${limit ? `, cần ${limit} tin` : ''}${opts.maxPerCompany ? `, tối đa ${opts.maxPerCompany} tin/công ty` : ''}, tối đa ${maxRequests} request`,
  );

  const out = createWriteStream(tmpFile, { encoding: 'utf8' });
  const companyPages = new Map<string, Promise<CareerVietCompanyPage | null>>();
  const perCompany = new Map<string, number>();
  const today = deps.today ?? todayVn();
  let stopReason: StopReason | null = null;
  let blocked: string | null = null;

  const getCompanyPage = (company: CareerVietCompany): Promise<CareerVietCompanyPage | null> => {
    const id = company.sourceCompanyId;
    const url = company.url;
    if (!id || !url) return Promise.resolve(null);
    let p = companyPages.get(id);
    if (!p) {
      p = (async () => {
        const cached = opts.refresh ? null : await companyCache.read(id);
        if (cached) {
          counts.companiesFromCache++;
          return parseCompanyPage(cached.html, cached.meta.finalUrl);
        }
        if (offline) {
          counts.companyErrors++;
          log(`  ! trang công ty ${id}: không có trong cache (offline)`);
          return null;
        }
        ensureBudget();
        try {
          const res = await fetcher.get(url);
          if (res.status === 403 || res.status === 429) {
            counts.suspectedBlocked++;
            detector.blocked(`HTTP ${res.status} công ty ${id}`);
            return null;
          }
          if (res.status !== 200) {
            counts.companyErrors++;
            log(`  ! trang công ty ${id}: HTTP ${res.status}`);
            return null;
          }
          detector.ok();
          const trimmed = trimHtmlForCache(res.body);
          await companyCache.write(id, trimmed, {
            url,
            finalUrl: res.finalUrl,
            lastmod: null,
            fetchedAt: new Date().toISOString(),
            status: res.status,
          });
          counts.companiesFetched++;
          return parseCompanyPage(trimmed, res.finalUrl);
        } catch (err) {
          if (err instanceof BlockedError) throw err;
          counts.companyErrors++;
          log(`  ! trang công ty ${id}: ${(err as Error).message}`);
          return null;
        }
      })();
      // Không giữ promise bị lỗi dừng (StopCrawl/Blocked) trong bộ nhớ đệm.
      p.catch(() => companyPages.delete(id));
      companyPages.set(id, p);
    }
    return p;
  };

  const processEntry = async (entry: SitemapEntry, n: number): Promise<void> => {
    const progress = () => `[${counts.written}${limit ? `/${limit}` : ''} | xét ${n}] ${entry.jobId}`;
    let html: string;
    let finalUrl = entry.url;
    let source: 'cache' | 'web';

    const cached = opts.refresh ? null : await jobCache.read(entry.jobId);
    if (offline && !cached) {
      recordError(entry.jobId, entry.url, 'offline', new Error('không có trong cache'));
      return;
    }
    if (cached && (offline || HtmlCache.isFresh(cached.meta, entry.lastmod))) {
      html = cached.html;
      finalUrl = cached.meta.finalUrl;
      source = 'cache';
      counts.fromCache++;
    } else {
      ensureBudget();
      let res;
      try {
        res = await fetcher.get(entry.url);
      } catch (err) {
        if (err instanceof RobotsDisallowedError) {
          counts.skippedRobots++;
          log(`${progress()} bỏ qua: robots.txt không cho phép (${err.url})`);
          return;
        }
        recordError(entry.jobId, entry.url, 'fetch', err);
        return;
      }
      if (res.status === 404 || res.status === 410) {
        detector.ok();
        counts.skippedNotFound++;
        log(`${progress()} bỏ qua: HTTP ${res.status} (tin đã gỡ)`);
        return;
      }
      if (res.status === 403 || res.status === 429) {
        counts.suspectedBlocked++;
        log(`${progress()} HTTP ${res.status}`);
        detector.blocked(`HTTP ${res.status} ${entry.url}`);
        return;
      }
      if (res.status !== 200) {
        recordError(entry.jobId, entry.url, 'fetch', new Error(`HTTP ${res.status}`));
        return;
      }
      if (!looksLikeJobPage(res.body)) {
        counts.suspectedBlocked++;
        const sample = join(paths.reports, `suspect-${entry.jobId}.html`);
        await writeFile(sample, trimHtmlForCache(res.body));
        log(`${progress()} trang không có nội dung tin (đã lưu mẫu: ${sample})`);
        detector.blocked(`Trang không có JSON-LD lẫn h1.title: ${entry.url}`);
        return;
      }
      detector.ok();
      html = trimHtmlForCache(res.body);
      finalUrl = res.finalUrl;
      source = 'web';
      counts.fetched++;
      await jobCache.write(entry.jobId, html, {
        url: entry.url,
        finalUrl,
        lastmod: entry.lastmod,
        fetchedAt: new Date().toISOString(),
        status: res.status,
      });
    }

    let reservedCompany: string | null = null;
    try {
      const crawledAt = new Date().toISOString();
      const job = parseJobPage(html, { url: entry.url, finalUrl, crawledAt });
      const ctx = { sitemapLastmod: entry.lastmod, today };
      const probe = normalizeJob(job, ctx);
      // Offline là chuẩn hóa lại dữ liệu cũ: giữ cả tin nay đã hết hạn, nếu không staging sẽ còn bản chưa làm sạch.
      if (probe.job.status === 'expired' && !offline) {
        counts.skippedExpired++;
        log(`${progress()} bỏ qua: đã hết hạn nộp (${probe.job.deadline ?? 'không rõ'}) [${source}]`);
        return;
      }

      // Giới hạn số tin mỗi công ty (giữ chỗ ngay để an toàn khi chạy song song).
      const cid = job.company.sourceCompanyId;
      if (opts.maxPerCompany && cid) {
        const used = perCompany.get(cid) ?? 0;
        if (used >= opts.maxPerCompany) {
          counts.skippedCompanyCap++;
          log(`${progress()} bỏ qua: công ty ${cid} đã đủ ${opts.maxPerCompany} tin [${source}]`);
          return;
        }
        perCompany.set(cid, used + 1);
        reservedCompany = cid;
      }

      const company = opts.withCompanies && cid ? mergeCompanyPage(job.company, await getCompanyPage(job.company)) : job.company;
      const record = normalizeJob({ ...job, company }, ctx);
      if (limit != null && counts.written >= limit) return; // đủ rồi (trường hợp chạy song song)
      out.write(`${JSON.stringify(record)}\n`);
      stats.add(record);
      counts.written++;
      reservedCompany = null;
      log(`${progress()} ✓ ${record.job.title.slice(0, 60)} [${source}]`);
    } catch (err) {
      if (err instanceof BlockedError || err instanceof StopCrawl) throw err;
      recordError(entry.jobId, entry.url, 'parse', err);
    } finally {
      if (reservedCompany) perCompany.set(reservedCompany, (perCompany.get(reservedCompany) ?? 1) - 1);
    }
  };

  // Worker pool: mỗi worker lấy ứng viên kế tiếp cho tới khi đủ --limit / hết ứng viên / phải dừng.
  let next = 0;
  const worker = async () => {
    while (!stopReason) {
      if (limit != null && counts.written >= limit) {
        stopReason = 'limit';
        break;
      }
      const entry = ordered[next];
      if (!entry) break;
      const n = ++next;
      counts.examined = n;
      try {
        await processEntry(entry, n);
      } catch (err) {
        if (err instanceof BlockedError) {
          blocked ??= err.message;
          stopReason = 'blocked';
        } else if (err instanceof StopCrawl) {
          stopReason ??= err.reason;
          if (err.reason === 'max-requests') log(`⚠ Đạt giới hạn ${maxRequests} request — dừng.`);
        } else {
          recordError(entry.jobId, entry.url, 'unexpected', err);
        }
      }
    }
  };

  try {
    await Promise.all(Array.from({ length: config.crawl.concurrency }, worker));
  } finally {
    await new Promise<void>((resolve, reject) => out.end((err?: Error | null) => (err ? reject(err) : resolve())));
    await rename(tmpFile, outFile);
    if (errorLines.length) await writeFile(errorsFile, `${errorLines.join('\n')}\n`);
  }

  const finishedAt = new Date().toISOString();
  const report: CrawlReport = {
    startedAt,
    finishedAt,
    durationSec: Math.round((Date.now() - t0) / 1000),
    options: opts,
    sitemaps: files,
    sitemapEntries: entries.length,
    counts,
    http: { ...fetcher.stats },
    stopReason: stopReason ?? (limit != null && counts.written >= limit ? 'limit' : 'exhausted'),
    blocked,
    outFile,
    errorsFile: errorLines.length ? errorsFile : '',
    missing: stats.result(),
  };
  await writeFile(join(paths.reports, `crawl-${stamp}.json`), JSON.stringify(report, null, 2));
  return report;
}
