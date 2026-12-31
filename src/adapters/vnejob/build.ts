import type { DbCompany, DbJob } from '../../export/dataset.js';
import { isPastDeadline, vnDateOf } from '../../normalize/date.js';
import type { VnejobConfig } from './config.js';
import { companyIndustry, staffingKeyword, taxCodeFromIntro, topIndustry } from './enrich.js';
import { companyId, isAnonymousCompany, mapCompany, toEpoch } from './map-company.js';
import { mapJob, primaryLocation } from './map-job.js';
import type { EmployerJobRow, ImportedCompanyRow, ImportedJobSourceRow, MappingNote } from './types.js';

export type SkipReason = 'no_company' | 'anonymous_company' | 'expired' | 'no_deadline' | 'no_province';

/** Thứ tự này cũng là thứ tự ưu tiên: mỗi tin chỉ tính vào một lý do nên tổng luôn khớp. */
export const SKIP_REASONS: Record<SkipReason, string> = {
  no_company: 'Không có công ty (CareerViet ẩn tên nhà tuyển dụng); không tạo công ty giả',
  anonymous_company: 'Công ty ẩn danh tên "Bảo mật"; không tạo công ty giả',
  expired: 'Đã hết hạn nộp tính đến ngày export',
  no_deadline: 'Không có hạn nộp (cột deadline bắt buộc)',
  no_province: 'Không quy đổi được địa điểm sang tỉnh/thành (cột province bắt buộc)',
};

export interface SkippedJob {
  sourceJobId: string;
  title: string;
  reason: SkipReason;
  detail: string;
}

export interface VnejobExport {
  exportedAt: string;
  /** Ngày VN dùng để xét hết hạn. */
  today: string;
  stagingJobs: number;
  stagingCompanies: number;
  /** Số tin đủ điều kiện trước khi áp --limit. */
  eligibleJobs: number;
  companies: ImportedCompanyRow[];
  jobs: EmployerJobRow[];
  sources: ImportedJobSourceRow[];
  skipped: SkippedJob[];
  notes: MappingNote[];
  /** Công ty xuất ra nhưng không điền lĩnh vực vì tên cho thấy là công ty tuyển dụng hộ. */
  staffing: StaffingCompany[];
}

export interface StaffingCompany {
  id: string;
  name: string;
  keyword: string;
  /** Lĩnh vực sẽ được điền nếu không loại; '' khi đằng nào cũng để trống. */
  industry: string;
}

function skipReason(j: DbJob, company: DbCompany | undefined, today: string): { reason: SkipReason; detail: string } | null {
  if (!company) return { reason: 'no_company', detail: '' };
  if (isAnonymousCompany(company.name)) return { reason: 'anonymous_company', detail: `${company.name} (${company.source_company_id})` };
  if (j.deadline ? isPastDeadline(j.deadline, today) : j.status === 'expired') return { reason: 'expired', detail: j.deadline ?? '' };
  if (!j.deadline) return { reason: 'no_deadline', detail: '' };
  if (!primaryLocation(j)) return { reason: 'no_province', detail: j.locations.map((l) => l.province).join(', ') };
  return null;
}

/** Lấy n phần tử rải đều (bản mẫu có đủ loại tin, không chỉ tin mới nhất). */
function spread<T>(items: T[], n: number): T[] {
  return items.length <= n ? items : Array.from({ length: n }, (_, i) => items[Math.floor((i * items.length) / n)]!);
}

export function buildExport(
  ds: { jobs: DbJob[]; companies: DbCompany[] },
  cfg: VnejobConfig,
  opts: { now: Date; limit?: number | null },
): VnejobExport {
  const today = vnDateOf(opts.now);
  const exportedAt = opts.now.toISOString();
  const byId = new Map(ds.companies.map((c) => [c.id, c]));
  const companyOf = (j: DbJob) => (j.company_id == null ? undefined : byId.get(j.company_id));

  const skipped: SkippedJob[] = [];
  const eligible: DbJob[] = [];
  for (const j of ds.jobs) {
    const s = skipReason(j, companyOf(j), today);
    if (s) skipped.push({ sourceJobId: j.source_job_id, title: j.title, ...s });
    else eligible.push(j);
  }

  // Tính trên mọi tin trong staging của công ty, kể cả tin hết hạn không được xuất.
  const industries = new Map<number, string[][]>();
  for (const j of ds.jobs) if (j.company_id != null) industries.set(j.company_id, [...(industries.get(j.company_id) ?? []), j.industries]);

  const notes: MappingNote[] = [];
  const addNote = (n: MappingNote) => notes.push(n);
  const staffing: StaffingCompany[] = [];
  const companies = new Map<string, ImportedCompanyRow>();
  const jobs: EmployerJobRow[] = [];
  const sources: ImportedJobSourceRow[] = [];
  for (const j of opts.limit ? spread(eligible, opts.limit) : eligible) {
    const c = companyOf(j)!;
    const cid = companyId(c.source_company_id);
    let company = companies.get(cid);
    if (!company) {
      const jobIndustries = industries.get(c.id) ?? [];
      company = { ...mapCompany(c, cfg, addNote), industry: companyIndustry(c.name, jobIndustries), tax_code: taxCodeFromIntro(c) };
      const keyword = staffingKeyword(c.name);
      if (keyword) staffing.push({ id: cid, name: c.name, keyword, industry: topIndustry(jobIndustries) });
      companies.set(cid, company);
    }
    const job = mapJob(j, cfg.employerIdMode === 'fixed' ? cfg.fixedEmployerId : cid, cfg, addNote);
    jobs.push(job);
    sources.push({ source_url: job.source_url, job_id: job.id, company_slug: company.seo_slug, imported_at: toEpoch(exportedAt, cfg) });
  }
  return {
    exportedAt,
    today,
    stagingJobs: ds.jobs.length,
    stagingCompanies: ds.companies.length,
    eligibleJobs: eligible.length,
    companies: [...companies.values()],
    jobs,
    sources,
    skipped,
    notes,
    staffing,
  };
}
