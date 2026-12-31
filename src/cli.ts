import { existsSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { join, relative, resolve } from 'node:path';
import type pg from 'pg';
import { loadConfig, type AppConfig } from './config.js';
import { DEFAULT_MAX_REQUESTS, runCrawl, type CrawlReport } from './careerviet/crawl.js';
import type { SampleMode } from './careerviet/sitemap.js';
import { parseSinceArg } from './normalize/date.js';
import { formatMissingTable } from './stats.js';
import { connectDemoDb } from './db/pool.js';
import { migrate } from './db/migrate.js';
import { loadNdjson, type LoadReport } from './db/load.js';
import { fetchDataset } from './export/dataset.js';
import { exportCsv } from './export/csv.js';
import { buildPreviewModel, writePreview } from './export/preview.js';
import { buildExport, SKIP_REASONS } from './adapters/vnejob/build.js';
import { loadVnejobConfig } from './adapters/vnejob/config.js';
import { skippedByReason } from './adapters/vnejob/report.js';
import { verifyExport } from './adapters/vnejob/verify.js';
import { writeExport } from './adapters/vnejob/write.js';

const EXIT_BLOCKED = 2;

const rel = (p: string) => relative(process.cwd(), p) || p;

const STOP_REASON: Record<CrawlReport['stopReason'], string> = {
  limit: 'đã đủ số tin yêu cầu (--limit)',
  exhausted: 'đã xét hết ứng viên',
  'max-requests': 'đạt giới hạn --max-requests',
  blocked: 'NGHI BỊ CHẶN',
};

function fmtDuration(sec: number): string {
  const m = Math.floor(sec / 60);
  return m ? `${m} phút ${sec % 60} giây` : `${sec} giây`;
}

function printCrawlReport(r: CrawlReport): void {
  const c = r.counts;
  const m = r.missing;
  console.log('\n================ BÁO CÁO CRAWL ================');
  console.log(`Thời gian chạy  : ${fmtDuration(r.durationSec)} (${r.startedAt} -> ${r.finishedAt})`);
  console.log(
    r.options.offline
      ? `Nguồn (offline) : ${r.sitemapEntries} tin từ ${rel(r.sitemaps[0] ?? '')}; đã xét ${c.examined}`
      : `Sitemap         : ${r.sitemapEntries} tin trong ${r.sitemaps.length} file; ${c.candidates} ứng viên, đã xét ${c.examined}`,
  );
  console.log(`Dừng vì         : ${STOP_REASON[r.stopReason]}`);
  console.log(`Ghi ra          : ${c.written} tin, ${m.companies} công ty -> ${rel(r.outFile)}`);
  console.log(`Nguồn HTML      : tải mới ${c.fetched}, từ cache ${c.fromCache}`);
  const skipped = c.skippedExpired + c.skippedNotFound + c.skippedRobots + c.skippedCompanyCap;
  console.log(
    `Bỏ qua          : ${skipped} (hết hạn ${c.skippedExpired}, vượt giới hạn/công ty ${c.skippedCompanyCap}, ` +
      `404 ${c.skippedNotFound}, robots ${c.skippedRobots})`,
  );
  console.log(`Nghi bị chặn    : ${c.suspectedBlocked}`);
  console.log(`Lỗi             : ${c.errors}${r.errorsFile ? ` (chi tiết: ${rel(r.errorsFile)})` : ''}`);
  if (r.options.withCompanies) {
    console.log(`Trang công ty   : tải mới ${c.companiesFetched}, từ cache ${c.companiesFromCache}, lỗi ${c.companyErrors}`);
  }
  console.log(`HTTP            : ${r.http.requests} request, ${r.http.retries} lần thử lại`);
  if (m.maxJobsPerCompany) console.log(`Nhiều tin nhất  : ${m.maxJobsPerCompany.count} tin — ${m.maxJobsPerCompany.name}`);
  console.log(`Đã ẩn (PII)     : ${m.redactions.phones} SĐT, ${m.redactions.emails} email, ${m.redactions.names} tên người liên hệ (thay bằng "[đã ẩn]")`);
  console.log(`\nTỶ LỆ THIẾU — TIN (${m.jobs} tin)`);
  console.log(formatMissingTable(m.job));
  console.log(`\nTỶ LỆ THIẾU — CÔNG TY (${m.companies} công ty)`);
  console.log(formatMissingTable(m.company));
}

const positiveInt = (name: string, v: string | undefined): number | null => {
  if (v === undefined) return null;
  const n = Number(v);
  if (!Number.isInteger(n) || n <= 0) throw new Error(`--${name} phải là số nguyên dương (nhận "${v}")`);
  return n;
};

async function cmdCrawl(argv: string[]): Promise<number> {
  const { values } = parseArgs({
    args: argv,
    options: {
      limit: { type: 'string' },
      since: { type: 'string' },
      today: { type: 'boolean', default: false },
      sample: { type: 'string', default: 'newest' },
      seed: { type: 'string' },
      'max-per-company': { type: 'string' },
      'max-requests': { type: 'string' },
      'with-companies': { type: 'boolean', default: false },
      refresh: { type: 'boolean', default: false },
      offline: { type: 'boolean', default: false },
      from: { type: 'string' },
    },
    strict: true,
  });
  if (values.offline && (values.today || values.refresh)) throw new Error('--offline không dùng cùng --today hoặc --refresh');
  if (values.from && !values.offline) throw new Error('--from chỉ dùng cùng --offline');
  const limit = positiveInt('limit', values.limit);
  const maxPerCompany = positiveInt('max-per-company', values['max-per-company']);
  const maxRequests = positiveInt('max-requests', values['max-requests']) ?? DEFAULT_MAX_REQUESTS;
  if (values.sample !== 'newest' && values.sample !== 'random') throw new Error(`--sample chỉ nhận newest hoặc random (nhận "${values.sample}")`);
  const sample: SampleMode = values.sample;
  let seed: number | undefined;
  if (values.seed !== undefined) {
    seed = Number(values.seed);
    if (!Number.isInteger(seed)) throw new Error(`--seed phải là số nguyên (nhận "${values.seed}")`);
    if (sample !== 'random') throw new Error('--seed chỉ dùng cùng --sample random');
  }
  if (sample === 'random' && seed === undefined) throw new Error('--sample random cần --seed <số> để chạy lại ra cùng kết quả');
  const since = values.since ? parseSinceArg(values.since) : null;

  const config = loadConfig();
  console.log(
    `Crawl CareerViet: ${values.offline ? 'OFFLINE (chỉ cache, 0 request)' : values.today ? 'job_current_date.xml' : 'job_vi_*.xml'}` +
      `${limit ? `, limit ${limit}` : ''}${values.since ? `, since ${values.since}` : ''}` +
      `${sample === 'random' ? `, ngẫu nhiên seed ${seed}` : ''}${maxPerCompany ? `, tối đa ${maxPerCompany} tin/công ty` : ''}` +
      `${values['with-companies'] ? ', kèm trang công ty' : ''}${values.refresh ? ', bỏ qua cache' : ''}` +
      ` | ${config.crawl.minDelayMs}-${config.crawl.maxDelayMs}ms/request, concurrency ${config.crawl.concurrency}, tối đa ${maxRequests} request`,
  );
  const report = await runCrawl(config, {
    limit,
    since,
    today: values.today,
    sample,
    seed,
    maxPerCompany,
    maxRequests,
    withCompanies: values['with-companies'],
    refresh: values.refresh,
    offline: values.offline,
    offlineFrom: values.from ? resolve(values.from) : undefined,
  });
  printCrawlReport(report);
  if (report.blocked) {
    console.error('\n⛔ ĐÃ DỪNG HẲN vì nghi bị chặn. Không tìm cách vượt qua.');
    console.error(report.blocked);
    console.error('Hãy kiểm tra thủ công (mở trang bằng trình duyệt) trước khi chạy lại.');
    return EXIT_BLOCKED;
  }
  return 0;
}

async function withDb<T>(config: AppConfig, fn: (pool: pg.Pool) => Promise<T>): Promise<T> {
  const pool = await connectDemoDb(config);
  try {
    return await fn(pool);
  } finally {
    await pool.end();
  }
}

async function cmdMigrate(argv: string[]): Promise<number> {
  parseArgs({ args: argv, options: {}, strict: true });
  const config = loadConfig();
  const r = await withDb(config, (pool) => migrate(pool));
  for (const f of r.alreadyApplied) console.log(`  = ${f} (đã áp dụng trước đó)`);
  for (const f of r.applied) console.log(`  + ${f}`);
  console.log(r.applied.length ? `Đã áp dụng ${r.applied.length} migration.` : 'Schema đã ở phiên bản mới nhất.');
  return 0;
}

function printLoadReport(r: LoadReport): void {
  const j = r.jobs;
  const c = r.companies;
  console.log('\n================ BÁO CÁO LOAD ================');
  console.log(`File            : ${rel(r.file)} (${r.lines} dòng) — ${fmtDuration(r.durationSec)}`);
  console.log(`Tin             : tạo mới ${j.created}, cập nhật ${j.updated}, bỏ qua (không đổi) ${j.unchanged}, lỗi ${j.errors}`);
  console.log(`Công ty         : tạo mới ${c.created}, cập nhật ${c.updated}, bỏ qua (không đổi) ${c.unchanged}`);
  console.log(`Đánh dấu hết hạn: ${r.expiredMarked} tin (hạn nộp trước hôm nay)`);
  if (r.errorsFile) console.log(`Chi tiết lỗi    : ${rel(r.errorsFile)}`);
}

async function cmdLoad(argv: string[]): Promise<number> {
  const { values } = parseArgs({ args: argv, options: { file: { type: 'string' } }, strict: true });
  const config = loadConfig();
  const file = values.file ? resolve(values.file) : join(config.paths.out, 'careerviet.ndjson');
  if (!existsSync(file)) throw new Error(`Không thấy file ${rel(file)} — hãy chạy "npm run crawl" trước.`);
  const report = await withDb(config, (pool) => loadNdjson(pool, file, { reportsDir: config.paths.reports, log: (m) => console.error(m) }));
  printLoadReport(report);
  return report.jobs.errors ? 1 : 0;
}

async function cmdExport(argv: string[]): Promise<number> {
  parseArgs({ args: argv, options: {}, strict: true });
  const config = loadConfig();
  const r = await withDb(config, async (pool) => exportCsv(await fetchDataset(pool), config.paths.exports));
  console.log(`Đã xuất ${r.jobs} tin -> ${rel(r.jobsFile)}`);
  console.log(`Đã xuất ${r.companies} công ty -> ${rel(r.companiesFile)}`);
  return 0;
}

async function cmdPreview(argv: string[]): Promise<number> {
  parseArgs({ args: argv, options: {}, strict: true });
  const config = loadConfig();
  const file = join(config.paths.reports, 'preview.html');
  const model = await withDb(config, async (pool) => {
    const ds = await fetchDataset(pool);
    return buildPreviewModel(ds, ds.jobs.filter((j) => j.status === 'expired').length);
  });
  await writePreview(model, file);
  const top = model.missing.maxJobsPerCompany;
  console.log(`Đã tạo ${rel(file)}: ${model.jobs} tin còn hạn, ${model.companies} công ty` +
    `${top ? `, nhiều nhất ${top.count} tin/công ty` : ''}, đã ẩn ${model.missing.redactions.phones + model.missing.redactions.emails} SĐT/email và ${model.missing.redactions.names} tên người liên hệ.`);
  console.log(`Mở bằng trình duyệt: open ${rel(file)}`);
  return 0;
}

const VNEJOB_SCHEMA = 'docs/vnejob-schema.sql';
const vnejobDir = (config: AppConfig, dir: string | undefined) => (dir ? resolve(dir) : join(config.dataDir, 'vnejob-export'));

/** Chỉ sinh file, không kết nối VNeJOB/Cloudflare. */
async function cmdExportVnejob(argv: string[]): Promise<number> {
  const { values } = parseArgs({ args: argv, options: { out: { type: 'string' }, limit: { type: 'string' } }, strict: true });
  const config = loadConfig();
  const cfg = loadVnejobConfig();
  const limit = positiveInt('limit', values.limit);
  const x = buildExport(await withDb(config, (pool) => fetchDataset(pool)), cfg, { now: new Date(), limit });
  const files = await writeExport(x, cfg, vnejobDir(config, values.out));
  console.log('\n================ XUẤT CHO VNeJOB ================');
  console.log(`Staging         : ${x.stagingJobs} tin, ${x.stagingCompanies} công ty`);
  console.log(`Xuất ra         : ${x.jobs.length} tin, ${x.companies.length} công ty${x.jobs.length < x.eligibleJobs ? ` (bản mẫu, đủ điều kiện ${x.eligibleJobs} tin)` : ''}`);
  console.log(`Bổ sung công ty : ${x.companies.filter((c) => c.industry).length} lĩnh vực, ${x.companies.filter((c) => c.tax_code).length} mã số thuế`);
  console.log(`Bỏ qua          : ${x.skipped.length} tin`);
  for (const s of skippedByReason(x)) if (s.count) console.log(`  - ${String(s.count).padStart(4)}  ${SKIP_REASONS[s.reason]}`);
  const unmapped = x.notes.filter((n) => n.kind === 'unmapped').length;
  console.log(`Không quy đổi   : ${unmapped} giá trị${unmapped ? ' (xem match-report.md)' : ''}`);
  for (const f of files) console.log(`  -> ${rel(f)}`);
  return 0;
}

async function cmdVerifyVnejob(argv: string[]): Promise<number> {
  const { values } = parseArgs({ args: argv, options: { dir: { type: 'string' }, schema: { type: 'string', default: VNEJOB_SCHEMA } }, strict: true });
  const dir = vnejobDir(loadConfig(), values.dir);
  if (!existsSync(dir)) throw new Error(`Không thấy thư mục ${rel(dir)} — hãy chạy "npm run export:vnejob" trước.`);
  const r = await verifyExport(dir, resolve(values.schema));
  console.log(`\nKiểm tra ${rel(dir)} trên SQLite tạm dựng từ ${values.schema}\n`);
  for (const c of r.checks) console.log(`  ${c.ok ? '✓' : '✗'} ${c.name}${c.detail ? ` — ${c.detail}` : ''}`);
  const failed = r.checks.filter((c) => !c.ok).length;
  console.log(`\n${r.ok ? 'ĐẠT' : 'KHÔNG ĐẠT'}: ${r.checks.length - failed}/${r.checks.length} mục. ${r.counts.companies} công ty, ${r.counts.jobs} tin, ${r.counts.sources} link nguồn.`);
  return r.ok ? 0 : 1;
}

const COMMANDS: Record<string, (argv: string[]) => Promise<number>> = {
  crawl: cmdCrawl,
  migrate: cmdMigrate,
  load: cmdLoad,
  export: cmdExport,
  preview: cmdPreview,
  'export:vnejob': cmdExportVnejob,
  'verify:vnejob': cmdVerifyVnejob,
};

async function main(): Promise<void> {
  const [cmd, ...rest] = process.argv.slice(2);
  const run = cmd ? COMMANDS[cmd] : undefined;
  if (!run) {
    console.error(`Lệnh không hợp lệ: ${cmd ?? '(trống)'}. Các lệnh: ${Object.keys(COMMANDS).join(', ')}`);
    process.exitCode = 1;
    return;
  }
  process.exitCode = await run(rest);
}

main().catch((err: unknown) => {
  console.error(`Lỗi: ${err instanceof Error ? err.message : String(err)}`);
  process.exitCode = 1;
});
