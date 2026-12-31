import { companyNameKey } from '../adapters/vnejob/company-name.js';
import { companyIndustry, taxCodeFromIntro } from '../adapters/vnejob/enrich.js';
import { deadlineIso, mapJob, primaryLocation } from '../adapters/vnejob/map-job.js';
import { companySlug, isAnonymousCompany, mapCompany, toEpoch } from '../adapters/vnejob/map-company.js';
import { resolveProvince } from '../adapters/vnejob/provinces.js';
import { PoliteFetcher, RateGate, ROBOTS_URL, RobotsDisallowedError, realSleep } from '../careerviet/fetcher.js';
import { companyJobListUrl, jobListUrl, looksLikeJobList, parseJobList, type JobListItem } from '../careerviet/list-parser.js';
import { looksLikeJobPage, parseCompanyPage, parseJobPage } from '../careerviet/parser.js';
import { stripInlineScripts } from '../careerviet/trim.js';
import { normalizeCompany } from '../normalize/company.js';
import { isPastDeadline, vnDateOf } from '../normalize/date.js';
import { normalizeJob } from '../normalize/job.js';
import { blankColumns, extendDeadline, fillBlanks, insertCompany, insertJob, isUniqueError, knownJobs, type KnownJob } from './db.js';
import { detectImage } from './logo.js';
import { CompanyIndex, careerVietIdOf } from './match.js';
import type { ResolvedOptions } from './options.js';
import type { CrawlDeps, CrawlErrorItem, CrawlParams, CrawlResult } from './types.js';

const IMAGE_ROBOTS_URL = 'https://images.careerviet.vn/robots.txt';
const JOBS_PER_LIST_PAGE = 50;
/** Trang công ty chỉ hiện chừng này tin mới nhất. */
const JOBS_ON_COMPANY_PAGE = 10;
const MAX_ERRORS = 100;

interface JobRef {
  jobId: string;
  url: string;
  /** Có giá trị: tin đã có, chỉ tải lại để xem có được gia hạn không. */
  renew?: { rowId: string; deadline: number };
}

interface QueuedCompany {
  id: string;
  url: string;
  name: string | null;
  /** known: không có gì mới; registered: trùng nhà tuyển dụng đã đăng ký; process: cần tải trang công ty. */
  kind: 'known' | 'registered' | 'process';
  jobs: JobRef[];
  renewals: Array<{ rowId: string; deadline: number }>;
  /** Mã các tin trên trang danh sách đã xét xong mà không cần tải, trừ các tin nằm trong renewals. */
  skipped: string[];
  /** Đã tính là "trùng" ở trang trước, nay có tin mới ở trang sau. */
  recount?: boolean;
}

/** Toàn bộ trạng thái của một lần chạy; tuần tự hóa được để làm cursor. */
export interface RunState {
  v: 2;
  runId: string;
  params: CrawlParams;
  createdAt: number;
  finishedAt: number | null;
  stopReason: CrawlResult['stopReason'];
  stopDetail: string;
  robots: { main: string | null; images: string | null };
  /** Thời điểm sớm nhất được gửi request kế tiếp, để giữ nhịp giữa các lô. */
  nextRequestAt: number;
  requests: number;
  nextPage: number;
  outOfPages: boolean;
  processed: number;
  seen: Record<string, 'known' | 'queued'>;
  queue: QueuedCompany[];
  /** Công ty chỉ thiếu thông tin, không có tin mới: xử lý sau cùng để không chiếm lượt của công ty có tin mới. */
  later: QueuedCompany[];
  current: {
    id: string;
    name: string;
    rowId: string;
    slug: string;
    jobs: JobRef[];
    /** Ngành của từng tin đã tải; null khi không cần điền lĩnh vực. */
    industries: string[][] | null;
    /** Công ty đang được đếm là "trùng": điền được lĩnh vực thì chuyển sang "cập nhật". */
    duplicate: boolean;
  } | null;
  /** Lý do của các lỗi LIÊN TIẾP. */
  streak: Array<{ blocked: boolean; reason: string }>;
  counts: Record<'inserted' | 'updated' | 'duplicates' | 'failed' | 'jobsInserted' | 'jobsUpdated' | 'jobsSkipped' | 'jobsFailed' | 'industryFilled' | 'taxCodeFilled', number>;
  registered: string[];
  errors: CrawlErrorItem[];
}

export function newState(runId: string, params: CrawlParams, now: number): RunState {
  return {
    v: 2,
    runId,
    params,
    createdAt: now,
    finishedAt: null,
    stopReason: null,
    stopDetail: '',
    robots: { main: null, images: null },
    nextRequestAt: 0,
    requests: 0,
    nextPage: params.startPage,
    outOfPages: false,
    processed: 0,
    seen: {},
    queue: [],
    later: [],
    current: null,
    streak: [],
    counts: { inserted: 0, updated: 0, duplicates: 0, failed: 0, jobsInserted: 0, jobsUpdated: 0, jobsSkipped: 0, jobsFailed: 0, industryFilled: 0, taxCodeFilled: 0 },
    registered: [],
    errors: [],
  };
}

/** Dừng hẳn lần chạy. */
class StopRun extends Error {
  constructor(
    readonly kind: 'blocked' | 'error',
    message: string,
  ) {
    super(message);
  }
}

/** Trang trả về không như mong đợi. blocked: dấu hiệu bị chặn. */
class PageError extends Error {
  constructor(
    message: string,
    readonly blocked = false,
  ) {
    super(message);
  }
}

const messageOf = (e: unknown) => (e instanceof Error ? e.message : String(e));

export class Engine {
  private readonly gate: RateGate;
  private readonly site: PoliteFetcher;
  private readonly images: PoliteFetcher;
  private readonly now: () => number;
  private readonly requestsBefore: number;
  private index: CompanyIndex | null = null;

  constructor(
    readonly state: RunState,
    private readonly deps: CrawlDeps,
    private readonly opts: ResolvedOptions,
  ) {
    this.now = deps.now ?? Date.now;
    this.requestsBefore = state.requests;
    this.gate = new RateGate(opts.minDelayMs, opts.maxDelayMs, deps.sleep ?? realSleep, this.now, deps.random, state.nextRequestAt);
    const cfg = {
      userAgent: opts.userAgent,
      minDelayMs: opts.minDelayMs,
      maxDelayMs: opts.maxDelayMs,
      concurrency: 1,
      maxRetries: opts.maxRetries,
      timeoutMs: opts.timeoutMs,
      blockThreshold: opts.blockThreshold,
    };
    const fetcherDeps = {
      gate: this.gate,
      log: (m: string) => this.log(m),
      ...(deps.fetch && { fetch: deps.fetch }),
      ...(deps.sleep && { sleep: deps.sleep }),
      ...(deps.random && { random: deps.random }),
    };
    this.site = new PoliteFetcher(cfg, fetcherDeps);
    this.images = new PoliteFetcher(cfg, fetcherDeps);
    if (state.robots.main !== null) this.site.useRobots(ROBOTS_URL, state.robots.main);
    if (state.robots.images !== null) this.images.useRobots(IMAGE_ROBOTS_URL, state.robots.images);
  }

  get done(): boolean {
    return this.state.finishedAt !== null;
  }

  /** Làm một việc nhỏ: một trang danh sách, một công ty hoặc một tin. */
  async tick(): Promise<void> {
    const s = this.state;
    try {
      await this.work();
    } catch (err) {
      s.stopReason = err instanceof StopRun ? err.kind : 'error';
      s.stopDetail = messageOf(err);
      this.error('run', 'CareerViet', s.stopDetail);
      this.finish();
    } finally {
      s.nextRequestAt = this.gate.nextRequestAt;
      s.requests = this.requestsBefore + this.site.stats.requests + this.images.stats.requests;
    }
  }

  private async work(): Promise<void> {
    const s = this.state;
    if (s.current) {
      const job = s.current.jobs.shift();
      if (job) return this.importJob(s.current, job);
      const { current } = s;
      s.current = null;
      await this.fillIndustry(current);
    }
    if (s.processed >= s.params.maxCompanies) return this.finish();
    const next = s.queue.shift();
    if (next) return this.takeCompany(next);
    if (!s.outOfPages && s.nextPage < s.params.startPage + s.params.pageCount) return this.discover(s.nextPage++);
    const late = s.later.shift();
    if (late) return this.takeCompany(late);
    this.finish();
  }

  // --- Trang danh sách ---------------------------------------------------------

  private async discover(page: number): Promise<void> {
    const s = this.state;
    if (s.robots.main === null) {
      await this.site.init();
      s.robots.main = this.site.robotsText;
    }
    let html: string;
    try {
      html = await this.page(jobListUrl(page));
      if (!looksLikeJobList(html)) throw new PageError('trang không có danh sách tin', true);
    } catch (err) {
      throw new StopRun(err instanceof PageError && err.blocked ? 'blocked' : 'error', `Không đọc được trang danh sách ${page}: ${messageOf(err)}`);
    }
    const items = parseJobList(html);
    this.log(`Trang ${page}: ${items.length} tin`);
    if (items.length === 0) {
      s.outOfPages = true;
      this.error('run', `Trang ${page}`, 'không có tin nào (đã quá trang cuối)');
      return;
    }

    const byCompany = new Map<string, JobListItem[]>();
    for (const it of items) {
      // CareerViet ẩn tên nhà tuyển dụng: không tạo công ty giả.
      if (!it.companyId || !it.companyUrl || (it.companyName && isAnonymousCompany(it.companyName))) {
        s.counts.jobsSkipped++;
        continue;
      }
      byCompany.set(it.companyId, [...(byCompany.get(it.companyId) ?? []), it]);
    }
    const index = await this.companies();
    const known = await knownJobs(this.deps.db, items);
    for (const [id, jobs] of byCompany) {
      const c = this.classify(id, jobs, index, known);
      const before = s.seen[id];
      if (before === 'queued' || (before === 'known' && c.kind !== 'process')) continue;
      if (before === 'known') c.recount = true;
      if (c.kind === 'process' && c.jobs.length === 0 && c.renewals.length === 0) s.later.push(c);
      else s.queue.push(c);
      s.seen[id] = c.kind === 'process' ? 'queued' : 'known';
    }
  }

  private classify(id: string, items: JobListItem[], index: CompanyIndex, known: Map<string, KnownJob>): QueuedCompany {
    const name = items[0]!.companyName;
    const c: QueuedCompany = { id, url: items[0]!.companyUrl!, name, kind: 'known', jobs: [], renewals: [], skipped: [] };
    if (index.isRegisteredEmployer({ careerVietId: id, name })) return { ...c, kind: 'registered', skipped: items.map((i) => i.jobId) };

    for (const it of items) {
      const k = known.get(it.jobId);
      if (k) {
        if (this.state.params.updateExisting && k.rowId && it.deadline && this.isLater(it.deadline, k.deadline)) {
          c.renewals.push({ rowId: k.rowId, deadline: this.deadline(it.deadline) });
        } else c.skipped.push(it.jobId);
      } else if (this.cannotImport(it)) c.skipped.push(it.jobId);
      else c.jobs.push({ jobId: it.jobId, url: it.url });
    }
    const existing = index.find({ careerVietId: id, name });
    const wantsJobs = c.jobs.length > 0 && this.opts.maxJobsPerCompany > 0;
    // Có tin đã nhập mà không khớp tên: công ty này từng được nhận ra qua website, không cần tải lại.
    const isNew = !existing && !items.some((i) => known.has(i.jobId));
    if (isNew || wantsJobs || (this.state.params.updateExisting && existing?.gap)) c.kind = 'process';
    return c;
  }

  /** Biết chắc không nhập được từ danh sách: không tải, và không coi là "có tin mới" để khỏi xử lý lại mỗi lần chạy. */
  private cannotImport(it: JobListItem): boolean {
    const today = vnDateOf(new Date(this.now()));
    if (isPastDeadline(it.deadline, today)) return true;
    if (it.locations.length === 0 || it.locations.some((l) => resolveProvince(l))) return false;
    this.log(`Bỏ qua tin ${it.jobId}: địa điểm ngoài danh mục tỉnh (${it.locations.join(', ')})`);
    return true;
  }

  // --- Công ty -------------------------------------------------------------------

  private async takeCompany(c: QueuedCompany): Promise<void> {
    const s = this.state;
    if (c.recount) s.counts.duplicates--;
    s.counts.jobsSkipped += c.skipped.length;
    for (const r of c.renewals) {
      if (await extendDeadline(this.deps.db, r.rowId, r.deadline, this.stamp())) s.counts.jobsUpdated++;
      else s.counts.jobsSkipped++;
    }
    if (c.kind !== 'process') {
      s.counts.duplicates++;
      if (c.kind === 'registered') this.registered(c.name ?? c.id);
      return;
    }

    s.processed++;
    this.log(`Công ty ${s.processed}/${s.params.maxCompanies}: ${c.name ?? c.id}`);
    let outcome: 'inserted' | 'updated' | 'duplicates' | 'failed' = 'failed';
    try {
      const html = await this.page(c.url);
      const page = parseCompanyPage(html, c.url);
      const listed = parseJobList(html);
      if (!page.name && listed.length === 0) throw new PageError('trang không có thông tin công ty', true);
      const company = normalizeCompany({ ...page, sourceCompanyId: c.id, url: page.url ?? c.url, name: page.name ?? c.name });
      if (!company || isAnonymousCompany(company.name)) throw new Error('trang công ty không có tên');
      s.streak = [];

      const index = await this.companies();
      const probe = { careerVietId: c.id, name: company.name, website: company.website };
      if (index.isRegisteredEmployer(probe)) {
        outcome = 'duplicates';
        s.processed--; // chỉ biết sau khi tải trang; trả lại lượt cho công ty khác
        s.counts.jobsSkipped += c.jobs.length;
        return this.registered(company.name);
      }

      const existing = index.find(probe) ?? index.find({ careerVietId: c.id, name: c.name });
      const row = mapCompany({ ...company, created_at: new Date(this.now()).toISOString() }, this.opts.mapping, () => undefined);
      if (this.opts.enrich) row.tax_code = taxCodeFromIntro(company);
      const blanks = existing && s.params.updateExisting ? await blankColumns(this.deps.db, existing.id) : [];
      // Khớp nhờ website thì có thể là công ty khác cùng tập đoàn: không điền mã số thuế.
      if (existing && careerVietIdOf(existing) !== c.id && companyNameKey(existing.name) !== companyNameKey(company.name)) row.tax_code = '';
      if (row.logo_url && this.storesLogos && (!existing || blanks.includes('logo_url'))) row.logo_url = await this.saveLogo(row.logo_url, c.id, company.name);

      let target = { rowId: row.id, slug: row.seo_slug };
      if (!existing) {
        await insertCompany(this.deps.db, row);
        index.add({ ...row, gap: 0 });
        outcome = 'inserted';
        if (row.tax_code) s.counts.taxCodeFilled++;
      } else {
        target = { rowId: existing.id, slug: existing.seo_slug || companySlug(company.name, c.id) };
        const filled = await fillBlanks(this.deps.db, existing.id, blanks, row);
        outcome = filled.length > 0 ? 'updated' : 'duplicates';
        if (filled.includes('tax_code')) s.counts.taxCodeFilled++;
      }
      const wantsIndustry = this.opts.enrich && (!existing || blanks.includes('industry'));
      s.current = {
        id: c.id,
        name: company.name,
        ...target,
        jobs: await this.selectJobs(c, listed),
        industries: wantsIndustry ? [] : null,
        duplicate: outcome === 'duplicates',
      };
    } catch (err) {
      this.failure('company', c.name ?? c.id, err);
    } finally {
      s.counts[outcome]++;
    }
  }

  /** Sau khi tải hết tin của công ty: điền ngành xuất hiện nhiều nhất trong các tin vừa tải. */
  private async fillIndustry(c: NonNullable<RunState['current']>): Promise<void> {
    const industry = companyIndustry(c.name, c.industries ?? []);
    if (!industry) return;
    const { counts } = this.state;
    try {
      await fillBlanks(this.deps.db, c.rowId, ['industry'], { industry });
      counts.industryFilled++;
      if (c.duplicate) {
        counts.duplicates--;
        counts.updated++;
      }
    } catch (err) {
      this.failure('company', c.name, new Error(`không ghi được lĩnh vực: ${messageOf(err)}`));
    }
  }

  /** Các tin cần tải: tin trên trang danh sách trước, rồi tin mới nhất trên trang công ty, tối đa maxJobsPerCompany. */
  private async selectJobs(c: QueuedCompany, listed: JobListItem[]): Promise<JobRef[]> {
    const s = this.state;
    const cap = this.opts.maxJobsPerCompany;
    const handled = new Set(c.skipped);
    const all = new Map<string, { jobId: string; url: string; item?: JobListItem }>(c.jobs.map((j) => [j.jobId, j]));
    const add = (items: JobListItem[]) => items.forEach((item) => all.has(item.jobId) || all.set(item.jobId, { jobId: item.jobId, url: item.url, item }));
    add(listed);
    if (all.size < cap && listed.length >= JOBS_ON_COMPANY_PAGE) {
      try {
        for (let p = 1; all.size < cap; p++) {
          const url = companyJobListUrl(c.url, p);
          if (!url) break;
          const items = parseJobList(await this.page(url));
          add(items);
          if (items.length < JOBS_PER_LIST_PAGE) break;
        }
      } catch (err) {
        this.failure('company', c.name ?? c.id, new Error(`không đọc được danh sách tin đầy đủ: ${messageOf(err)}`));
      }
    }
    const top = [...all.values()].slice(0, cap);
    const known = await knownJobs(this.deps.db, top);
    const extended = c.renewals.map((r) => r.rowId);
    const out: JobRef[] = [];
    for (const j of top) {
      const k = known.get(j.jobId);
      const counted = handled.has(j.jobId) || (!!k?.rowId && extended.includes(k.rowId));
      if (!k && !counted && !(j.item && this.cannotImport(j.item))) out.push({ jobId: j.jobId, url: j.url });
      // Bên VNeJOB đã hết hạn mà CareerViet vẫn hiện là đang tuyển: có thể đã gia hạn.
      else if (k?.rowId && k.deadline !== null && s.params.updateExisting && k.deadline < this.stamp()) {
        if (counted) s.counts.jobsSkipped--;
        out.push({ jobId: j.jobId, url: j.url, renew: { rowId: k.rowId, deadline: k.deadline } });
      } else if (!counted) s.counts.jobsSkipped++;
    }
    // Tin trên trang danh sách nhập SAU CÙNG: nếu bị ngắt giữa chừng, lần sau công ty vẫn còn "tin mới" trên trang nên được xử lý nốt.
    const onList = new Set(c.jobs.map((x) => x.jobId));
    out.sort((a, b) => Number(onList.has(a.jobId)) - Number(onList.has(b.jobId)));
    return out;
  }

  private registered(name: string): void {
    this.state.registered.push(name);
    this.error('company', name, 'đã có tài khoản nhà tuyển dụng trên VNeJOB, không nhập công ty và tin');
  }

  // --- Logo -----------------------------------------------------------------------

  private get storesLogos(): boolean {
    return !!this.deps.storage && !!this.opts.logoPublicBaseUrl;
  }

  /** Lỗi logo không làm hỏng công ty: để trống, lần chạy "Cập nhật" sau sẽ điền. */
  private async saveLogo(url: string, companyId: string, name: string): Promise<string> {
    const s = this.state;
    try {
      if (s.robots.images === null) {
        await this.images.init(IMAGE_ROBOTS_URL);
        s.robots.images = this.images.robotsText;
      }
      const res = await this.images.getBytes(url);
      if (res.status !== 200) throw new Error(`HTTP ${res.status}`);
      const image = detectImage(res.body);
      if (!image) throw new Error('không phải ảnh PNG, JPG, GIF, WebP hoặc lớn hơn 2 MB');
      const key = `${this.opts.logoKeyPrefix}/${companyId}.${image.ext}`;
      await this.deps.storage!.put(key, res.body, { httpMetadata: { contentType: image.type } });
      return `${this.opts.logoPublicBaseUrl}/${key}`;
    } catch (err) {
      this.error('company', name, `không lưu được logo: ${messageOf(err)}`);
      return '';
    }
  }

  // --- Tin ------------------------------------------------------------------------

  private async importJob(c: NonNullable<RunState['current']>, ref: JobRef): Promise<void> {
    const s = this.state;
    try {
      const html = await this.page(ref.url, true);
      if (html === null) {
        s.counts.jobsSkipped++; // tin đã gỡ
        return;
      }
      if (!looksLikeJobPage(html)) throw new PageError('trang không có nội dung tin', true);
      const now = this.now();
      const raw = parseJobPage(html, { url: ref.url, crawledAt: new Date(now).toISOString() });
      const { job } = normalizeJob(raw, { sitemapLastmod: null, today: vnDateOf(new Date(now)) });
      s.streak = [];
      if (this.belongsTo(c, raw.company)) c.industries?.push(job.industries);

      if (ref.renew) {
        const renewed =
          job.deadline !== null &&
          this.isLater(job.deadline, ref.renew.deadline) &&
          (await extendDeadline(this.deps.db, ref.renew.rowId, this.deadline(job.deadline), this.stamp()));
        s.counts[renewed ? 'jobsUpdated' : 'jobsSkipped']++;
        return;
      }
      const skip = this.skipReason(c, raw.company, job);
      if (skip) {
        s.counts.jobsSkipped++;
        if (skip.report) this.error('job', ref.jobId, skip.reason);
        return;
      }
      const cfg = this.opts.mapping;
      const row = mapJob(job, cfg.employerIdMode === 'fixed' ? cfg.fixedEmployerId : c.rowId, cfg, () => undefined);
      try {
        await insertJob(this.deps.db, row, { source_url: row.source_url, job_id: row.id, company_slug: c.slug, imported_at: this.stamp() });
        s.counts.jobsInserted++;
      } catch (err) {
        if (!isUniqueError(err)) throw err;
        s.counts.jobsSkipped++; // vừa được nhập bởi một lần chạy khác, hoặc link gốc đã gắn với tin khác
      }
    } catch (err) {
      s.counts.jobsFailed++;
      this.failure('job', ref.jobId, err);
    }
  }

  private belongsTo(c: NonNullable<RunState['current']>, company: { sourceCompanyId: string | null; name: string | null }): boolean {
    return (!company.sourceCompanyId || company.sourceCompanyId === c.id) && !(company.name && isAnonymousCompany(company.name));
  }

  private skipReason(
    c: NonNullable<RunState['current']>,
    company: { sourceCompanyId: string | null; name: string | null },
    job: Parameters<typeof primaryLocation>[0] & { status: string; deadline: string | null },
  ): { reason: string; report: boolean } | null {
    if (company.name && isAnonymousCompany(company.name)) return { reason: 'tin ẩn danh', report: false };
    if (company.sourceCompanyId && company.sourceCompanyId !== c.id) return { reason: `tin thuộc công ty khác (${company.sourceCompanyId})`, report: true };
    if (job.status === 'expired') return { reason: 'đã hết hạn', report: false };
    if (!job.deadline) return { reason: 'không có hạn nộp', report: true };
    if (!primaryLocation(job)) return { reason: 'không quy đổi được địa điểm sang tỉnh/thành', report: true };
    return null;
  }

  // --- Dùng chung --------------------------------------------------------------------

  /** Tải một trang CareerViet và bỏ script. goneIsNull: trả null khi trang đã bị gỡ (404/410). */
  private async page(url: string): Promise<string>;
  private async page(url: string, goneIsNull: true): Promise<string | null>;
  private async page(url: string, goneIsNull = false): Promise<string | null> {
    const res = await this.site.get(url);
    if (goneIsNull && (res.status === 404 || res.status === 410)) return null;
    if (res.status !== 200) throw new PageError(`HTTP ${res.status}`, res.status === 403 || res.status === 429);
    return stripInlineScripts(res.body);
  }

  private async companies(): Promise<CompanyIndex> {
    return (this.index ??= await CompanyIndex.load(this.deps.db));
  }

  /** Ghi lỗi; nhiều lỗi liên tiếp thì dừng hẳn (nghi bị chặn, hoặc D1 đang hỏng), không cố vượt qua. */
  private failure(scope: 'company' | 'job', ref: string, err: unknown): void {
    if (err instanceof StopRun) throw err;
    const reason = messageOf(err);
    this.error(scope, ref, reason);
    if (err instanceof RobotsDisallowedError) return;
    const streak = this.state.streak;
    streak.push({ blocked: err instanceof PageError && err.blocked, reason });
    if (streak.length >= this.opts.blockThreshold) {
      const blocked = streak.every((x) => x.blocked);
      throw new StopRun(blocked ? 'blocked' : 'error', `${streak.length} lỗi liên tiếp: ${[...new Set(streak.map((x) => x.reason))].join('; ')}`);
    }
  }

  private error(scope: CrawlErrorItem['scope'], ref: string, reason: string): void {
    this.log(`! ${ref}: ${reason}`);
    if (this.state.errors.length < MAX_ERRORS) this.state.errors.push({ scope, ref, reason });
  }

  private log(message: string): void {
    this.deps.logger?.(message);
  }

  /** Thời điểm hiện tại theo đơn vị của DB. */
  private stamp(): number {
    return toEpoch(new Date(this.now()).toISOString(), this.opts.mapping);
  }

  private deadline(ymd: string): number {
    return toEpoch(deadlineIso(ymd), this.opts.mapping);
  }

  /** Muộn hơn ít nhất một ngày: công cụ khác có thể lưu cùng ngày nhưng khác giờ. */
  private isLater(ymd: string, stored: number | null): boolean {
    return stored !== null && this.deadline(ymd) - stored >= 86_400 * (this.opts.mapping.timeUnit === 's' ? 1 : 1000);
  }

  private finish(): void {
    this.state.finishedAt = this.now();
    this.state.queue = [];
    this.state.later = [];
    this.state.current = null;
  }

  // --- Kết quả ------------------------------------------------------------------------

  result(): CrawlResult {
    const s = this.state;
    const { inserted, updated, duplicates, failed } = s.counts;
    const st = this.opts.runStatus;
    const time = (ms: number) => toEpoch(new Date(ms).toISOString(), this.opts.mapping);
    return {
      id: s.runId,
      source: this.opts.runSource,
      start_page: s.params.startPage,
      page_count: s.params.pageCount,
      limit_count: s.params.maxCompanies,
      status: !this.done ? st.running : s.stopReason ? st.failed : st.completed,
      scanned: inserted + updated + duplicates + failed,
      ...s.counts,
      message: this.message(),
      created_at: time(s.createdAt),
      finished_at: s.finishedAt === null ? null : time(s.finishedAt),
      requests: s.requests,
      stopReason: s.stopReason,
      errors: s.errors,
    };
  }

  private message(): string {
    const s = this.state;
    const c = s.counts;
    const { startPage, pageCount, maxCompanies } = s.params;
    const parts = [
      `Đã quét ${c.inserted + c.updated + c.duplicates + c.failed} doanh nghiệp: ${c.inserted} mới, ${c.updated} cập nhật, ${c.duplicates} trùng, ${c.failed} lỗi.`,
      `Tin tuyển dụng: ${c.jobsInserted} mới, ${c.jobsUpdated} gia hạn, ${c.jobsSkipped} bỏ qua, ${c.jobsFailed} lỗi.`,
    ];
    if (this.opts.enrich) parts.push(`Bổ sung từ CareerViet: ${c.industryFilled} lĩnh vực, ${c.taxCodeFilled} mã số thuế.`);
    if (s.registered.length) {
      const names = s.registered.slice(0, 3).join(', ') + (s.registered.length > 3 ? '…' : '');
      parts.push(`Không nhập ${s.registered.length} doanh nghiệp đã có tài khoản nhà tuyển dụng: ${names}.`);
    }
    if (s.stopReason === 'blocked') parts.push(`Đã dừng vì nghi bị CareerViet chặn (${s.stopDetail}). Hãy đợi rồi chạy lại.`);
    else if (s.stopReason === 'error') parts.push(`Đã dừng vì lỗi: ${s.stopDetail}.`);
    else if (this.done && s.processed < maxCompanies) {
      const range = pageCount > 1 ? `các trang ${startPage}–${startPage + pageCount - 1}` : `trang ${startPage}`;
      parts.push(`Đã xét hết doanh nghiệp trong ${range}; muốn lấy thêm hãy chọn trang khác.`);
    }
    if (this.deps.storage && !this.opts.logoPublicBaseUrl) parts.push('Chưa đặt logoPublicBaseUrl nên logo dùng link CareerViet.');
    return parts.join(' ');
  }
}
