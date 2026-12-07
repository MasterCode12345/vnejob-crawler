import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { vnDateOf } from '../normalize/date.js';
import { htmlToText } from '../normalize/html.js';
import type { Dataset, DbCompany, DbJob } from './dataset.js';

/** Excel giới hạn 32.767 ký tự/ô. */
const MAX_CELL = 32_000;

/**
 * Một ô CSV. Chuỗi bắt đầu bằng = + - @ (vd mô tả "- Chịu trách nhiệm...") bị Excel hiểu là công thức
 * -> thêm dấu ' phía trước (chống CSV injection, tránh lỗi #NAME?).
 */
export function csvCell(value: unknown): string {
  if (value == null) return '';
  if (typeof value === 'number') return Number.isFinite(value) ? String(value) : '';
  if (typeof value === 'boolean') return value ? 'Có' : 'Không';
  let s = String(value);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  if (s.length > MAX_CELL) s = `${s.slice(0, MAX_CELL)}…`;
  return `"${s.replace(/"/g, '""')}"`;
}

/** UTF-8 có BOM + CRLF để Excel hiển thị đúng tiếng Việt. */
export function toCsv(header: string[], rows: unknown[][]): string {
  const lines = [header.map(csvCell).join(','), ...rows.map((r) => r.map(csvCell).join(','))];
  return `\uFEFF${lines.join('\r\n')}\r\n`;
}

const vnDateTime = (isoStr: string | null) => {
  if (!isoStr) return null;
  const d = new Date(isoStr);
  const t = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Ho_Chi_Minh', hour: '2-digit', minute: '2-digit', hour12: false }).format(d);
  return `${vnDateOf(d)} ${t}`;
};
const join2 = (xs: readonly string[]) => xs.join('; ');

const JOB_HEADER = [
  'Mã tin',
  'Tiêu đề',
  'Công ty',
  'Mã công ty',
  'Lương tối thiểu',
  'Lương tối đa',
  'Tiền tệ',
  'Thỏa thuận',
  'Lương (gốc)',
  'Kinh nghiệm tối thiểu (năm)',
  'Kinh nghiệm tối đa (năm)',
  'Kinh nghiệm (gốc)',
  'Cấp bậc',
  'Hình thức',
  'Ngành nghề',
  'Tỉnh/thành',
  'Mã tỉnh CareerViet',
  'Khu vực / địa chỉ',
  'Học vấn',
  'Độ tuổi',
  'Giới tính',
  'Số lượng tuyển',
  'Phúc lợi',
  'Từ khóa',
  'Ngày cập nhật',
  'Hạn nộp',
  'Trạng thái',
  'Mô tả công việc',
  'Yêu cầu công việc',
  'Quyền lợi',
  'Link CareerViet',
  'Thời điểm crawl',
];

function jobRow(j: DbJob, company: DbCompany | undefined): unknown[] {
  const oi = j.other_info;
  return [
    j.source_job_id,
    j.title,
    company?.name ?? null,
    company?.source_company_id ?? j.source_company_id,
    j.salary_min,
    j.salary_max,
    j.salary_currency,
    j.salary_negotiable,
    j.salary_text,
    j.experience_min_years,
    j.experience_max_years,
    j.experience_text,
    j.level,
    j.job_type,
    join2(j.industries),
    join2(j.locations.map((l) => l.province)),
    join2(j.locations.map((l) => l.province_code ?? '')),
    j.locations
      .filter((l) => l.area || l.address)
      .map((l) => [l.province, l.area, l.address].filter(Boolean).join(' – '))
      .join(' | ') || null,
    oi.education ?? null,
    oi.age ?? null,
    oi.gender ?? null,
    oi.headcount ?? null,
    join2(j.benefit_tags),
    join2(j.tags),
    j.source_updated_at ? vnDateOf(j.source_updated_at) : null,
    j.deadline,
    j.status === 'active' ? 'Còn hạn' : 'Hết hạn',
    htmlToText(j.description_html) || null,
    htmlToText(j.requirements_html) || null,
    htmlToText(j.benefits_html) || null,
    j.source_url,
    vnDateTime(j.crawled_at),
  ];
}

const COMPANY_HEADER = [
  'Mã công ty',
  'Tên công ty',
  'Quy mô',
  'Quy mô tối thiểu',
  'Quy mô tối đa',
  'Loại hình',
  'Website',
  'Địa chỉ',
  'Số tin (trong dữ liệu)',
  'Số tin còn hạn',
  'Logo',
  'Link CareerViet',
  'Giới thiệu',
];

function companyRow(c: DbCompany): unknown[] {
  return [
    c.source_company_id,
    c.name,
    c.company_size,
    c.company_size_min,
    c.company_size_max,
    c.company_type,
    c.website,
    c.address,
    c.job_count,
    c.active_job_count,
    c.logo_url,
    c.source_url,
    htmlToText(c.description_html) || null,
  ];
}

export async function exportCsv(ds: Dataset, dir: string): Promise<{ jobsFile: string; companiesFile: string; jobs: number; companies: number }> {
  await mkdir(dir, { recursive: true });
  const jobsFile = join(dir, 'jobs.csv');
  const companiesFile = join(dir, 'companies.csv');
  await writeFile(jobsFile, toCsv(JOB_HEADER, ds.jobs.map((j) => jobRow(j, j.company_id != null ? ds.companyById.get(j.company_id) : undefined))));
  await writeFile(companiesFile, toCsv(COMPANY_HEADER, ds.companies.map(companyRow)));
  return { jobsFile, companiesFile, jobs: ds.jobs.length, companies: ds.companies.length };
}
