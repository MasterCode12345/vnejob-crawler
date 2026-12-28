import { mkdir, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import type { StagingRecord } from '../careerviet/types.js';
import { vnDateOf } from '../normalize/date.js';
import { MissingStats, type FieldStat, type MissingReport } from '../stats.js';
import type { Dataset, DbCompany, DbJob } from './dataset.js';

// ---------------------------------------------------------------------------
// Mô hình dữ liệu cho trang preview
// ---------------------------------------------------------------------------

export interface CountItem {
  name: string;
  count: number;
}

export interface PreviewModel {
  generatedAt: string;
  crawlDates: { from: string; to: string } | null;
  jobs: number;
  companies: number;
  expiredInDb: number;
  missing: MissingReport;
  topIndustries: CountItem[];
  topProvinces: CountItem[];
  salaryBuckets: CountItem[];
  list: PreviewJob[];
}

export interface PreviewJob {
  id: string;
  title: string;
  url: string;
  company: string | null;
  companyInfo: { size: string | null; type: string | null; address: string | null; website: string | null; url: string | null } | null;
  salary: string | null;
  salaryNorm: string | null;
  experience: string | null;
  level: string | null;
  jobType: string | null;
  industries: string[];
  provinces: string[];
  places: string[];
  updated: string | null;
  deadline: string | null;
  otherInfo: Array<{ label: string | null; value: string }>;
  benefitTags: string[];
  tags: string[];
  descriptionHtml: string | null;
  requirementsHtml: string | null;
  benefitsHtml: string | null;
}

/** Nhãn tiếng Việt cho bảng tỷ lệ thiếu. */
const FIELD_LABELS: Record<string, string> = {
  title: 'Tiêu đề',
  'company (source_company_id)': 'Công ty',
  salary_text: 'Lương (chuỗi gốc)',
  'lương có số hoặc thỏa thuận': 'Lương có số hoặc thỏa thuận',
  salary_min: 'Lương tối thiểu (số)',
  salary_max: 'Lương tối đa (số)',
  salary_currency: 'Tiền tệ',
  experience_text: 'Kinh nghiệm (chuỗi gốc)',
  experience_min_years: 'Kinh nghiệm tối thiểu (năm)',
  experience_max_years: 'Kinh nghiệm tối đa (năm)',
  level: 'Cấp bậc',
  job_type: 'Hình thức',
  industries: 'Ngành nghề',
  locations: 'Tỉnh/thành',
  'locations[].province_code': 'Mã tỉnh CareerViet',
  'locations[].area': 'Khu vực (quận/huyện)',
  'locations[].address': 'Địa chỉ làm việc',
  description_html: 'Mô tả công việc',
  requirements_html: 'Yêu cầu công việc',
  benefits_html: 'Quyền lợi (mục riêng)',
  benefit_tags: 'Phúc lợi (nhãn)',
  tags: 'Từ khóa / kỹ năng',
  'other_info.education': 'Học vấn',
  'other_info.age': 'Độ tuổi',
  'other_info.gender': 'Giới tính',
  'other_info.headcount': 'Số lượng tuyển',
  'other_info.probation': 'Thời gian thử việc',
  'other_info.work_hours': 'Thời gian làm việc',
  source_updated_at: 'Ngày cập nhật',
  deadline: 'Hạn nộp',
  name: 'Tên công ty',
  logo_url: 'Logo',
  website: 'Website',
  company_size: 'Quy mô',
  company_type: 'Loại hình',
  address: 'Địa chỉ',
};

/** Nhãn riêng cho bảng công ty (trùng tên cột với bảng tin). */
const COMPANY_FIELD_LABELS: Record<string, string> = { ...FIELD_LABELS, description_html: 'Giới thiệu công ty', address: 'Địa chỉ công ty' };

const SALARY_BUCKETS = ['Thỏa thuận / cạnh tranh', 'Dưới 10 triệu', '10–15 triệu', '15–20 triệu', '20–30 triệu', '30–50 triệu', 'Từ 50 triệu', 'Ngoại tệ (USD…)', 'Không rõ'] as const;

/** Xếp tin vào khoảng lương theo trung điểm (VND/tháng). */
export function salaryBucket(j: Pick<DbJob, 'salary_min' | 'salary_max' | 'salary_currency' | 'salary_negotiable'>): (typeof SALARY_BUCKETS)[number] {
  const lo = j.salary_min ?? j.salary_max;
  const hi = j.salary_max ?? j.salary_min;
  if (lo == null || hi == null) return j.salary_negotiable ? 'Thỏa thuận / cạnh tranh' : 'Không rõ';
  if (j.salary_currency && j.salary_currency !== 'VND') return 'Ngoại tệ (USD…)';
  const mid = (lo + hi) / 2 / 1e6;
  if (mid < 10) return 'Dưới 10 triệu';
  if (mid < 15) return '10–15 triệu';
  if (mid < 20) return '15–20 triệu';
  if (mid < 30) return '20–30 triệu';
  if (mid < 50) return '30–50 triệu';
  return 'Từ 50 triệu';
}

function topCounts(values: string[][], n: number): CountItem[] {
  const m = new Map<string, number>();
  for (const vs of values) for (const v of new Set(vs)) m.set(v, (m.get(v) ?? 0) + 1);
  return [...m.entries()]
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'vi'))
    .slice(0, n);
}

const fmtMillion = (v: number) => {
  const m = v / 1e6;
  return Number.isInteger(m) ? String(m) : m.toFixed(1).replace('.', ',');
};

function salaryNorm(j: DbJob): string | null {
  if (j.salary_negotiable) return 'Thỏa thuận';
  const { salary_min: lo, salary_max: hi, salary_currency: cur } = j;
  if (lo == null && hi == null) return null;
  if (cur === 'VND' || cur == null) {
    const range = lo != null && hi != null ? (lo === hi ? fmtMillion(lo) : `${fmtMillion(lo)}–${fmtMillion(hi)}`) : lo != null ? `từ ${fmtMillion(lo)}` : `đến ${fmtMillion(hi!)}`;
    return `${range} triệu VND/tháng`;
  }
  const f = (v: number) => v.toLocaleString('vi-VN');
  const range = lo != null && hi != null ? (lo === hi ? f(lo) : `${f(lo)}–${f(hi)}`) : lo != null ? `từ ${f(lo)}` : `đến ${f(hi!)}`;
  return `${range} ${cur}/tháng`;
}

export function buildPreviewModel(ds: Dataset, expiredInDb: number, now: Date = new Date()): PreviewModel {
  const jobs = ds.jobs.filter((j) => j.status === 'active');
  const stats = new MissingStats();
  for (const j of jobs) {
    const company = j.company_id != null ? ds.companyById.get(j.company_id) ?? null : null;
    stats.add({ job: j, company } as StagingRecord);
  }
  const crawlDays = jobs.map((j) => (j.crawled_at ? vnDateOf(j.crawled_at) : null)).filter((d): d is string => !!d).sort();

  const buckets = new Map<string, number>(SALARY_BUCKETS.map((b) => [b, 0]));
  for (const j of jobs) buckets.set(salaryBucket(j), (buckets.get(salaryBucket(j)) ?? 0) + 1);

  const companyInfo = (c: DbCompany | undefined) =>
    c ? { size: c.company_size, type: c.company_type, address: c.address, website: c.website, url: c.source_url } : null;

  const missing = stats.result();
  return {
    generatedAt: now.toISOString(),
    crawlDates: crawlDays.length ? { from: crawlDays[0]!, to: crawlDays[crawlDays.length - 1]! } : null,
    jobs: jobs.length,
    companies: missing.companies,
    expiredInDb,
    missing,
    topIndustries: topCounts(
      jobs.map((j) => j.industries),
      10,
    ),
    topProvinces: topCounts(
      jobs.map((j) => j.locations.map((l) => l.province)),
      10,
    ),
    salaryBuckets: [...buckets.entries()].filter(([name, count]) => count > 0 || name !== 'Không rõ').map(([name, count]) => ({ name, count })),
    list: jobs.map((j) => {
      const c = j.company_id != null ? ds.companyById.get(j.company_id) : undefined;
      return {
        id: j.source_job_id,
        title: j.title,
        url: j.source_url,
        company: c?.name ?? null,
        companyInfo: companyInfo(c),
        salary: j.salary_text,
        salaryNorm: salaryNorm(j),
        experience: j.experience_text,
        level: j.level,
        jobType: j.job_type,
        industries: j.industries,
        provinces: [...new Set(j.locations.map((l) => l.province))],
        places: j.locations.map((l) => [l.address, l.area, l.province].filter((x, i, a) => x && a.indexOf(x) === i).join(', ')),
        updated: j.source_updated_at ? vnDateOf(j.source_updated_at) : null,
        deadline: j.deadline,
        otherInfo: j.other_info.items.filter((i) => !/^lương/i.test(i.label ?? '')),
        benefitTags: j.benefit_tags,
        tags: j.tags,
        descriptionHtml: j.description_html,
        requirementsHtml: j.requirements_html,
        benefitsHtml: j.benefits_html,
      };
    }),
  };
}

// ---------------------------------------------------------------------------
// Render HTML
// ---------------------------------------------------------------------------

export function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

/** JSON nhúng trong <script type="application/json"> — chặn đóng thẻ script sớm. */
export function jsonForScript(value: unknown): string {
  return JSON.stringify(value).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
}

const fmtInt = (n: number) => n.toLocaleString('vi-VN');
const fmtDate = (ymd: string) => ymd.split('-').reverse().join('/');

function barChart(items: CountItem[], total: number, unit: string, opts: { keepOrder?: boolean } = {}): string {
  if (items.length === 0) return '<p class="muted">Không có dữ liệu.</p>';
  const max = Math.max(...items.map((i) => i.count), 1);
  const rows = (opts.keepOrder ? items : [...items].sort((a, b) => b.count - a.count))
    .map((i) => {
      const pct = total ? Math.round((i.count / total) * 1000) / 10 : 0;
      const w = i.count === 0 ? 0 : Math.max(1.5, (i.count / max) * 100);
      const tip = `${i.name}: ${fmtInt(i.count)} ${unit} (${pct.toLocaleString('vi-VN')}%)`;
      return `<div class="bar-row" role="listitem" tabindex="0" data-tip="${escapeHtml(tip)}">
        <span class="bar-label" title="${escapeHtml(i.name)}">${escapeHtml(i.name)}</span>
        <span class="bar-track"><span class="bar" style="width:calc(${w.toFixed(2)}% * 0.86)"></span><span class="bar-value">${fmtInt(i.count)}</span></span>
      </div>`;
    })
    .join('\n');
  return `<div class="bars" role="list">${rows}</div>`;
}

function missingTable(rows: FieldStat[], caption: string, labels: Record<string, string> = FIELD_LABELS): string {
  const body = rows
    .map((r) => {
      const label = labels[r.field] ?? r.field;
      return `<tr tabindex="0" data-tip="${escapeHtml(`${label}: thiếu ${r.missing}/${r.total} (${r.pct.toLocaleString('vi-VN')}%)`)}">
        <th scope="row">${escapeHtml(label)}${/^[\x20-\x7e]+$/.test(r.field) ? `<span class="col-name">${escapeHtml(r.field)}</span>` : ''}</th>
        <td class="num">${r.missing}/${r.total}</td>
        <td class="num">${r.pct.toLocaleString('vi-VN', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%</td>
        <td class="meter-cell"><span class="meter"><span class="meter-fill" style="width:${r.pct}%"></span></span></td>
      </tr>`;
    })
    .join('\n');
  return `<table class="missing"><caption>${escapeHtml(caption)}</caption>
    <thead><tr><th scope="col">Trường</th><th scope="col" class="num">Thiếu</th><th scope="col" class="num">Tỷ lệ thiếu</th><th scope="col"><span class="sr-only">Biểu đồ</span></th></tr></thead>
    <tbody>${body}</tbody></table>`;
}

export function renderPreviewHtml(m: PreviewModel): string {
  const dateText = m.crawlDates
    ? m.crawlDates.from === m.crawlDates.to
      ? `ngày ${fmtDate(m.crawlDates.from)}`
      : `từ ngày ${fmtDate(m.crawlDates.from)} đến ${fmtDate(m.crawlDates.to)}`
    : '(chưa có dữ liệu)';
  const top = m.missing.maxJobsPerCompany;
  const red = m.missing.redactions;
  const salaryTotal = m.salaryBuckets.reduce((s, b) => s + b.count, 0);

  return `<!DOCTYPE html>
<html lang="vi">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>Xem trước dữ liệu tin tuyển dụng (demo) — CareerViet → VnEJob</title>
<style>
:root {
  color-scheme: light;
  --page: #f9f9f9; --surface: #ffffff; --ink: #191919; --ink-2: #666666;
  --grid: #e7e7e7; --axis: #c2c2c2; --ring: rgba(11,11,11,0.10);
  --series-1: #257de0; --series-1-track: #cce3fd; --link: #1b64be;
  --notice-bg: #fff6e0; --notice-ink: #5c4300; --notice-border: #f2d48a;
}
@media (prefers-color-scheme: dark) {
  :root {
    color-scheme: dark;
    --page: #0b0b0b; --surface: #191919; --ink: #efefef; --ink-2: #9c9c9c;
    --grid: #303030; --axis: #474747; --ring: rgba(255,255,255,0.10);
    --series-1: #338ced; --series-1-track: #1e2b3b; --link: #84b9f3;
    --notice-bg: #2b2412; --notice-ink: #f3dfa6; --notice-border: #5c4a1a;
  }
}
* { box-sizing: border-box; }
body { margin: 0; background: var(--page); color: var(--ink); font: 15px/1.5 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; }
a { color: var(--link); }
.wrap { max-width: 1120px; margin: 0 auto; padding: 24px 20px 64px; }
h1 { font-size: 22px; margin: 0 0 6px; }
h2 { font-size: 17px; margin: 0 0 4px; }
.sub, .muted { color: var(--ink-2); }
.sub { font-size: 13px; margin: 0; }
.notice { margin: 16px 0 24px; padding: 12px 16px; border-radius: 8px; background: var(--notice-bg); color: var(--notice-ink); border: 1px solid var(--notice-border); font-weight: 600; }
.notice span { display: block; font-weight: 400; font-size: 13px; margin-top: 2px; }
section { margin-top: 28px; }
.card { background: var(--surface); border-radius: 10px; box-shadow: 0 0 0 1px var(--ring); padding: 16px 18px; }
.tiles { display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 12px; }
.tile .label { color: var(--ink-2); font-size: 13px; }
.tile .value { font-size: 28px; font-weight: 600; line-height: 1.2; margin-top: 4px; }
.tile .note { color: var(--ink-2); font-size: 12.5px; margin-top: 2px; overflow-wrap: anywhere; }
.charts { display: grid; grid-template-columns: repeat(auto-fit, minmax(330px, 1fr)); gap: 12px; }
.chart-title { margin: 0; font-size: 15px; }
.chart-sub { margin: 2px 0 12px; font-size: 12.5px; color: var(--ink-2); }
.bars { display: flex; flex-direction: column; gap: 6px; }
.bar-row { display: grid; grid-template-columns: minmax(0, 46%) 1fr; align-items: center; gap: 10px; padding: 3px 4px; border-radius: 6px; outline: none; }
.bar-row:hover, .bar-row:focus-visible { background: var(--ring); }
.bar-label { font-size: 13px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.bar-track { display: flex; align-items: center; gap: 6px; border-left: 1px solid var(--axis); min-height: 22px; }
.bar { display: block; height: 14px; background: var(--series-1); border-radius: 0 4px 4px 0; }
.bar-row:hover .bar, .bar-row:focus-visible .bar { opacity: .8; }
.bar-value { font-size: 12.5px; font-variant-numeric: tabular-nums; color: var(--ink); }
table.missing { width: 100%; border-collapse: collapse; font-size: 13.5px; }
table.missing caption { text-align: left; font-weight: 600; padding: 0 0 8px; }
table.missing th, table.missing td { padding: 5px 8px; border-bottom: 1px solid var(--grid); text-align: left; font-weight: 400; }
table.missing thead th { color: var(--ink-2); font-size: 12.5px; }
table.missing tbody tr:hover, table.missing tbody tr:focus-visible { background: var(--ring); outline: none; }
table.missing .num { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
.col-name { display: block; color: var(--ink-2); font-size: 11.5px; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
.meter-cell { width: 34%; }
.meter { display: block; height: 8px; border-radius: 4px; background: var(--series-1-track); overflow: hidden; }
.meter-fill { display: block; height: 100%; background: var(--series-1); border-radius: 4px; }
.two-col { display: grid; grid-template-columns: repeat(auto-fit, minmax(420px, 1fr)); gap: 12px; }
.filters { display: flex; flex-wrap: wrap; gap: 10px; align-items: center; margin: 8px 0 14px; }
.filters input, .filters select { font: inherit; padding: 7px 10px; border-radius: 8px; border: 1px solid var(--axis); background: var(--surface); color: var(--ink); }
.filters input { flex: 1 1 280px; }
.filters select { flex: 0 1 240px; max-width: 100%; }
.count { color: var(--ink-2); font-size: 13px; }
.list { display: grid; gap: 8px; }
.job { background: var(--surface); border-radius: 10px; box-shadow: 0 0 0 1px var(--ring); padding: 12px 16px; display: grid; grid-template-columns: 1fr auto; gap: 4px 16px; }
.job-title { font-weight: 600; font-size: 15.5px; background: none; border: 0; padding: 0; color: var(--ink); text-align: left; cursor: pointer; font-family: inherit; }
.job-title:hover { color: var(--link); text-decoration: underline; }
.job-meta { color: var(--ink-2); font-size: 13px; }
.job-side { text-align: right; font-size: 13px; white-space: nowrap; }
.chips { display: flex; flex-wrap: wrap; gap: 4px; margin-top: 4px; }
.chip { font-size: 12px; padding: 1px 8px; border-radius: 999px; box-shadow: inset 0 0 0 1px var(--axis); color: var(--ink-2); }
dialog { width: min(860px, 94vw); max-height: 90vh; border: 0; border-radius: 12px; padding: 0; background: var(--surface); color: var(--ink); box-shadow: 0 10px 40px rgba(0,0,0,.35); }
dialog::backdrop { background: rgba(0,0,0,.45); }
.dlg-head { position: sticky; top: 0; background: var(--surface); padding: 16px 20px 10px; border-bottom: 1px solid var(--grid); display: flex; gap: 12px; align-items: start; }
.dlg-head h2 { font-size: 19px; }
.dlg-close { margin-left: auto; font: inherit; font-size: 20px; line-height: 1; background: none; border: 0; color: var(--ink-2); cursor: pointer; padding: 4px 8px; }
.dlg-body { padding: 12px 20px 24px; }
.kv { display: grid; grid-template-columns: 170px 1fr; gap: 4px 14px; font-size: 14px; margin: 8px 0 4px; }
.kv dt { color: var(--ink-2); }
.kv dd { margin: 0; }
.rich { font-size: 14px; }
.rich ul, .rich ol { padding-left: 22px; }
.rich p { margin: 0 0 6px; }
h3 { font-size: 15px; margin: 18px 0 6px; }
.tooltip { position: fixed; z-index: 10; pointer-events: none; background: var(--ink); color: var(--surface); font-size: 12.5px; padding: 6px 9px; border-radius: 6px; max-width: 320px; display: none; }
.sr-only { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); }
footer { margin-top: 40px; color: var(--ink-2); font-size: 12.5px; }
@media (max-width: 640px) { .kv { grid-template-columns: 1fr; } .job { grid-template-columns: 1fr; } .job-side { text-align: left; } }
</style>
</head>
<body>
<div class="wrap">
  <header>
    <h1>Xem trước dữ liệu tin tuyển dụng (bản demo)</h1>
    <p class="sub">Nguồn: CareerViet · Cơ sở dữ liệu staging <code>vnejob_crawler_demo</code> · Tạo lúc ${escapeHtml(new Date(m.generatedAt).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' }))}</p>
    <div class="notice" role="note">Dữ liệu demo lấy từ CareerViet ${escapeHtml(dateText)}, chưa đưa lên VnEJob.
      <span>Số điện thoại và email trong nội dung đã được ẩn ("[đã ẩn]"); không lưu tên người liên hệ. Bấm vào tiêu đề để xem chi tiết, hoặc "Tin gốc" để mở trên CareerViet.</span></div>
  </header>

  <section aria-labelledby="h-stats">
    <h2 id="h-stats">Thống kê</h2>
    <p class="sub">Tính trên ${fmtInt(m.jobs)} tin còn hạn trong cơ sở dữ liệu${m.expiredInDb ? ` (không tính ${fmtInt(m.expiredInDb)} tin đã hết hạn)` : ''}.</p>
    <div class="tiles" style="margin-top:12px">
      <div class="card tile"><div class="label">Số tin</div><div class="value">${fmtInt(m.jobs)}</div></div>
      <div class="card tile"><div class="label">Số công ty</div><div class="value">${fmtInt(m.companies)}</div></div>
      <div class="card tile"><div class="label">Số tin nhiều nhất của một công ty</div><div class="value">${top ? fmtInt(top.count) : '—'}</div><div class="note">${top ? escapeHtml(top.name) : ''}</div></div>
      <div class="card tile"><div class="label">Số lần ẩn thông tin liên hệ</div><div class="value">${fmtInt(red.phones + red.emails + red.names)}</div><div class="note">${fmtInt(red.phones)} số điện thoại · ${fmtInt(red.emails)} email · ${fmtInt(red.names)} tên người</div></div>
    </div>
    <div class="charts" style="margin-top:12px">
      <div class="card"><h3 class="chart-title">Top ngành nghề</h3><p class="chart-sub">Số tin theo ngành (một tin có thể thuộc nhiều ngành)</p>${barChart(m.topIndustries, m.jobs, 'tin')}</div>
      <div class="card"><h3 class="chart-title">Top tỉnh/thành</h3><p class="chart-sub">Số tin theo tỉnh — tên tỉnh gốc của CareerViet (danh mục 63 tỉnh cũ)</p>${barChart(m.topProvinces, m.jobs, 'tin')}</div>
      <div class="card"><h3 class="chart-title">Phân bố mức lương</h3><p class="chart-sub">Số tin theo trung điểm khoảng lương, VND/tháng</p>${barChart(m.salaryBuckets, salaryTotal, 'tin', { keepOrder: true })}</div>
    </div>
    <div class="two-col" style="margin-top:12px">
      <div class="card">${missingTable(m.missing.job, `Tỷ lệ thiếu theo trường — tin (${fmtInt(m.missing.jobs)} tin)`)}</div>
      <div class="card">${missingTable(m.missing.company, `Tỷ lệ thiếu theo trường — công ty (${fmtInt(m.missing.companies)} công ty)`, COMPANY_FIELD_LABELS)}</div>
    </div>
  </section>

  <section aria-labelledby="h-list">
    <h2 id="h-list">Danh sách tin</h2>
    <div class="filters" role="search">
      <input id="q" type="search" placeholder="Tìm theo tiêu đề, công ty, ngành, từ khóa… (không cần gõ dấu)" aria-label="Tìm kiếm">
      <select id="f-province" aria-label="Lọc theo tỉnh/thành"><option value="">Tất cả tỉnh/thành</option></select>
      <select id="f-industry" aria-label="Lọc theo ngành"><option value="">Tất cả ngành</option></select>
      <span class="count" id="count" aria-live="polite"></span>
    </div>
    <div class="list" id="list"></div>
  </section>

  <footer>Trang tĩnh sinh tự động bởi vnejob-crawler (npm run preview). Dữ liệu thuộc về CareerViet và các nhà tuyển dụng; chỉ dùng nội bộ để đánh giá bản demo.</footer>
</div>

<dialog id="dlg" aria-labelledby="dlg-title">
  <div class="dlg-head"><div><h2 id="dlg-title"></h2><div class="job-meta" id="dlg-company"></div></div><button class="dlg-close" id="dlg-close" aria-label="Đóng">✕</button></div>
  <div class="dlg-body" id="dlg-body"></div>
</dialog>
<div class="tooltip" id="tip" role="tooltip"></div>

<script type="application/json" id="data">${jsonForScript(m.list)}</script>
<script>
(function () {
  'use strict';
  var JOBS = JSON.parse(document.getElementById('data').textContent);
  var $ = function (id) { return document.getElementById(id); };
  var fold = function (s) { return (s || '').normalize('NFD').replace(/[\\u0300-\\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase(); };
  var fmtDate = function (d) { return d ? d.split('-').reverse().join('/') : '—'; };
  var safeUrl = function (u) { return /^https?:\\/\\//i.test(u || '') ? u : null; };
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }

  JOBS.forEach(function (j) {
    j._q = fold([j.title, j.company, j.industries.join(' '), j.tags.join(' '), j.provinces.join(' '), j.level, j.salary].join(' '));
  });

  function fillSelect(sel, key) {
    var counts = {};
    JOBS.forEach(function (j) { j[key].forEach(function (v) { counts[v] = (counts[v] || 0) + 1; }); });
    Object.keys(counts).sort(function (a, b) { return counts[b] - counts[a] || a.localeCompare(b, 'vi'); }).forEach(function (v) {
      var o = el('option', null, v + ' (' + counts[v] + ')'); o.value = v; sel.appendChild(o);
    });
  }
  fillSelect($('f-province'), 'provinces');
  fillSelect($('f-industry'), 'industries');

  function render() {
    var q = fold($('q').value.trim()).split(/\\s+/).filter(Boolean);
    var prov = $('f-province').value, ind = $('f-industry').value;
    var shown = JOBS.filter(function (j) {
      return (!prov || j.provinces.indexOf(prov) >= 0) && (!ind || j.industries.indexOf(ind) >= 0) &&
        q.every(function (w) { return j._q.indexOf(w) >= 0; });
    });
    var list = $('list'); list.textContent = '';
    shown.forEach(function (j) {
      var card = el('article', 'job');
      var main = el('div');
      var t = el('button', 'job-title', j.title); t.type = 'button'; t.addEventListener('click', function () { openJob(j); });
      main.appendChild(t);
      main.appendChild(el('div', 'job-meta', [j.company || '—', j.provinces.join(', ')].join(' · ')));
      var chips = el('div', 'chips');
      j.industries.slice(0, 3).forEach(function (x) { chips.appendChild(el('span', 'chip', x)); });
      main.appendChild(chips);
      var side = el('div', 'job-side');
      side.appendChild(el('div', null, j.salary || '—'));
      side.appendChild(el('div', 'job-meta', 'Hạn nộp ' + fmtDate(j.deadline)));
      var u = safeUrl(j.url);
      if (u) { var a = el('a', null, 'Tin gốc ↗'); a.href = u; a.target = '_blank'; a.rel = 'noopener noreferrer'; side.appendChild(a); }
      card.appendChild(main); card.appendChild(side);
      list.appendChild(card);
    });
    $('count').textContent = 'Hiển thị ' + shown.length + ' / ' + JOBS.length + ' tin';
  }
  ['q', 'f-province', 'f-industry'].forEach(function (id) { $(id).addEventListener('input', render); });
  render();

  function kv(dl, k, v) { if (v == null || v === '') return; dl.appendChild(el('dt', null, k)); var dd = el('dd'); if (v instanceof Node) dd.appendChild(v); else dd.textContent = v; dl.appendChild(dd); }
  function chipList(items) { var c = el('div', 'chips'); items.forEach(function (x) { c.appendChild(el('span', 'chip', x)); }); return c; }
  // HTML mô tả đã được làm sạch phía máy chủ (chỉ còn p, br, ul, ol, li, strong, em, b, i; không thuộc tính).
  function rich(title, html, body) { body.appendChild(el('h3', null, title)); var d = el('div', 'rich'); if (html) d.innerHTML = html; else d.appendChild(el('p', 'muted', 'Không có mục riêng trên trang gốc.')); body.appendChild(d); }

  function openJob(j) {
    $('dlg-title').textContent = j.title;
    var comp = $('dlg-company'); comp.textContent = j.company || '';
    var body = $('dlg-body'); body.textContent = '';
    var u = safeUrl(j.url);
    if (u) { var p = el('p'); var a = el('a', null, 'Xem tin gốc trên CareerViet ↗'); a.href = u; a.target = '_blank'; a.rel = 'noopener noreferrer'; p.appendChild(a); body.appendChild(p); }
    var dl = el('dl', 'kv');
    kv(dl, 'Lương', j.salary + (j.salaryNorm && j.salaryNorm !== j.salary ? '  →  ' + j.salaryNorm : ''));
    kv(dl, 'Kinh nghiệm', j.experience);
    kv(dl, 'Cấp bậc', j.level);
    kv(dl, 'Hình thức', j.jobType);
    kv(dl, 'Ngành nghề', j.industries.join(', '));
    kv(dl, 'Địa điểm', j.places.join(' | '));
    kv(dl, 'Ngày cập nhật', fmtDate(j.updated));
    kv(dl, 'Hạn nộp', fmtDate(j.deadline));
    j.otherInfo.forEach(function (i) { kv(dl, i.label || 'Khác', i.value); });
    kv(dl, 'Mã tin CareerViet', j.id);
    body.appendChild(dl);
    if (j.benefitTags.length) { body.appendChild(el('h3', null, 'Phúc lợi')); body.appendChild(chipList(j.benefitTags)); }
    rich('Mô tả công việc', j.descriptionHtml, body);
    rich('Yêu cầu công việc', j.requirementsHtml, body);
    rich('Quyền lợi', j.benefitsHtml, body);
    if (j.tags.length) { body.appendChild(el('h3', null, 'Từ khóa / kỹ năng')); body.appendChild(chipList(j.tags)); }
    if (j.companyInfo) {
      body.appendChild(el('h3', null, 'Công ty'));
      var cdl = el('dl', 'kv'); var c = j.companyInfo;
      kv(cdl, 'Tên', j.company); kv(cdl, 'Quy mô', c.size); kv(cdl, 'Loại hình', c.type); kv(cdl, 'Địa chỉ', c.address);
      var w = safeUrl(c.website); if (w) { var wa = el('a', null, c.website); wa.href = w; wa.target = '_blank'; wa.rel = 'noopener noreferrer'; kv(cdl, 'Website', wa); }
      var cu = safeUrl(c.url); if (cu) { var ca = el('a', null, 'Trang công ty trên CareerViet ↗'); ca.href = cu; ca.target = '_blank'; ca.rel = 'noopener noreferrer'; kv(cdl, 'Nguồn', ca); }
      body.appendChild(cdl);
    }
    $('dlg').showModal();
    body.scrollTop = 0;
  }
  $('dlg-close').addEventListener('click', function () { $('dlg').close(); });
  $('dlg').addEventListener('click', function (e) { if (e.target === $('dlg')) $('dlg').close(); });

  // Tooltip cho thanh biểu đồ và dòng bảng (rê chuột hoặc focus bằng bàn phím).
  var tip = $('tip');
  function showTip(target, x, y) { tip.textContent = target.getAttribute('data-tip'); tip.style.display = 'block'; var r = tip.getBoundingClientRect(); tip.style.left = Math.min(x + 12, window.innerWidth - r.width - 8) + 'px'; tip.style.top = Math.max(8, y - r.height - 10) + 'px'; }
  document.querySelectorAll('[data-tip]').forEach(function (n) {
    n.addEventListener('pointermove', function (e) { showTip(n, e.clientX, e.clientY); });
    n.addEventListener('pointerleave', function () { tip.style.display = 'none'; });
    n.addEventListener('focus', function () { var r = n.getBoundingClientRect(); showTip(n, r.left + 40, r.top); });
    n.addEventListener('blur', function () { tip.style.display = 'none'; });
  });
})();
</script>
</body>
</html>
`;
}

export async function writePreview(model: PreviewModel, file: string): Promise<void> {
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, renderPreviewHtml(model));
}
