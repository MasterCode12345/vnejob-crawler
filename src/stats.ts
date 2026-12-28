import type { PiiCount, StagingCompany, StagingJob, StagingRecord } from './careerviet/types.js';

export interface FieldStat {
  field: string;
  missing: number;
  total: number;
  pct: number;
}

export interface MissingReport {
  jobs: number;
  companies: number;
  job: FieldStat[];
  company: FieldStat[];
  /** Công ty có nhiều tin nhất trong tập dữ liệu. */
  maxJobsPerCompany: { name: string; sourceCompanyId: string; count: number } | null;
  /** Tổng số lần ẩn SĐT/email/tên người liên hệ (tin + công ty, mỗi công ty chỉ tính 1 lần). */
  redactions: PiiCount;
}

function readPii(extra: unknown): PiiCount {
  const p = (extra as { pii_redacted?: Partial<PiiCount> } | null)?.pii_redacted;
  return { phones: Number(p?.phones ?? 0) || 0, emails: Number(p?.emails ?? 0) || 0, names: Number(p?.names ?? 0) || 0 };
}

type Getter<T> = (row: T) => unknown;

export function isMissing(v: unknown): boolean {
  if (v == null || v === '') return true;
  if (Array.isArray(v)) return v.length === 0;
  if (typeof v === 'object') return Object.keys(v).length === 0;
  return false;
}

/** Trường của tin được thống kê (tên hiển thị -> cách lấy giá trị). */
export const JOB_FIELDS: Array<[string, Getter<StagingJob>]> = [
  ['title', (j) => j.title],
  ['company (source_company_id)', (j) => j.source_company_id],
  ['salary_text', (j) => j.salary_text],
  ['lương có số hoặc thỏa thuận', (j) => (j.salary_min != null || j.salary_max != null || j.salary_negotiable ? true : null)],
  ['salary_min', (j) => j.salary_min],
  ['salary_max', (j) => j.salary_max],
  ['salary_currency', (j) => j.salary_currency],
  ['experience_text', (j) => j.experience_text],
  ['experience_min_years', (j) => j.experience_min_years],
  ['experience_max_years', (j) => j.experience_max_years],
  ['level', (j) => j.level],
  ['job_type', (j) => j.job_type],
  ['industries', (j) => j.industries],
  ['locations', (j) => j.locations],
  ['locations[].province_code', (j) => (j.locations.some((l) => l.province_code) ? true : null)],
  ['locations[].area', (j) => (j.locations.some((l) => l.area) ? true : null)],
  ['locations[].address', (j) => (j.locations.some((l) => l.address) ? true : null)],
  ['description_html', (j) => j.description_html],
  ['requirements_html', (j) => j.requirements_html],
  ['benefits_html', (j) => j.benefits_html],
  ['benefit_tags', (j) => j.benefit_tags],
  ['tags', (j) => j.tags],
  ['other_info.education', (j) => j.other_info.education],
  ['other_info.age', (j) => j.other_info.age],
  ['other_info.gender', (j) => j.other_info.gender],
  ['other_info.headcount', (j) => j.other_info.headcount],
  ['other_info.probation', (j) => j.other_info.probation],
  ['other_info.work_hours', (j) => j.other_info.work_hours],
  ['source_updated_at', (j) => j.source_updated_at],
  ['deadline', (j) => j.deadline],
];

export const COMPANY_FIELDS: Array<[string, Getter<StagingCompany>]> = [
  ['name', (c) => c.name],
  ['logo_url', (c) => c.logo_url],
  ['website', (c) => c.website],
  ['company_size', (c) => c.company_size],
  ['company_type', (c) => c.company_type],
  ['address', (c) => c.address],
  ['description_html', (c) => c.description_html],
];

/** Cộng dồn từng bản ghi (không giữ cả tập dữ liệu trong bộ nhớ). */
export class MissingStats {
  private jobs = 0;
  private readonly jobMissing = new Map<string, number>();
  private readonly companies = new Map<string, StagingCompany>();
  private readonly jobsPerCompany = new Map<string, number>();
  private readonly jobPii: PiiCount = { phones: 0, emails: 0, names: 0 };

  add(rec: StagingRecord): void {
    this.jobs++;
    for (const [name, get] of JOB_FIELDS) {
      if (isMissing(get(rec.job))) this.jobMissing.set(name, (this.jobMissing.get(name) ?? 0) + 1);
    }
    const pii = readPii(rec.job.extra);
    this.jobPii.phones += pii.phones;
    this.jobPii.emails += pii.emails;
    this.jobPii.names += pii.names;
    if (rec.company) {
      const id = rec.company.source_company_id;
      this.companies.set(id, rec.company);
      this.jobsPerCompany.set(id, (this.jobsPerCompany.get(id) ?? 0) + 1);
    }
  }

  result(): MissingReport {
    const pct = (m: number, t: number) => (t === 0 ? 0 : Math.round((m / t) * 1000) / 10);
    const companies = [...this.companies.values()];
    let top: MissingReport['maxJobsPerCompany'] = null;
    for (const [id, count] of this.jobsPerCompany) {
      if (!top || count > top.count) top = { sourceCompanyId: id, name: this.companies.get(id)?.name ?? id, count };
    }
    const redactions = { ...this.jobPii };
    for (const c of companies) {
      const p = readPii(c.extra);
      redactions.phones += p.phones;
      redactions.emails += p.emails;
      redactions.names += p.names;
    }
    return {
      jobs: this.jobs,
      companies: companies.length,
      job: JOB_FIELDS.map(([field]) => {
        const missing = this.jobMissing.get(field) ?? 0;
        return { field, missing, total: this.jobs, pct: pct(missing, this.jobs) };
      }),
      company: COMPANY_FIELDS.map(([field, get]) => {
        const missing = companies.filter((c) => isMissing(get(c))).length;
        return { field, missing, total: companies.length, pct: pct(missing, companies.length) };
      }),
      maxJobsPerCompany: top,
      redactions,
    };
  }
}

export function formatMissingTable(rows: FieldStat[]): string {
  const w = Math.max(...rows.map((r) => r.field.length), 10);
  const lines = rows.map((r) => {
    const bar = '█'.repeat(Math.round(r.pct / 5)).padEnd(20, '·');
    return `  ${r.field.padEnd(w)}  ${String(r.missing).padStart(4)}/${String(r.total).padEnd(4)} ${r.pct.toFixed(1).padStart(5)}%  ${bar}`;
  });
  return [`  ${'Trường'.padEnd(w)}  Thiếu/Tổng    Tỷ lệ thiếu`, ...lines].join('\n');
}
