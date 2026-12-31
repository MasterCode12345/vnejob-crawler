import { COMPANY_SOURCE, JOB_SOURCE } from './config.js';
import type { VnejobExport } from './build.js';
import type { EmployerJobRow, ImportedCompanyRow, ImportedJobSourceRow } from './types.js';

/** Giới hạn độ dài một câu SQL của D1 (100 KB). */
export const D1_MAX_STATEMENT_BYTES = 100_000;

/** Chạy lại KHÔNG ghi đè các cột này: VNeJOB có thể đã sửa sau khi nhập. */
const COMPANY_KEEP: ReadonlyArray<keyof ImportedCompanyRow> = [
  'id', 'source', 'created_at', 'status', 'is_featured', 'seo_slug', 'email', 'hotline', 'founded_year', 'ward',
];
/** Chạy lại chỉ điền các cột này khi đang trống; đã có giá trị thì giữ. */
const COMPANY_FILL_IF_BLANK: ReadonlyArray<keyof ImportedCompanyRow> = ['tax_code', 'industry'];
const JOB_KEEP: ReadonlyArray<keyof EmployerJobRow> = [
  'id', 'source', 'created_at', 'status', 'employer_id', 'view_count', 'seo_code', 'posted_by_user_id',
  'contact_name', 'contact_email', 'contact_phone', 'application_method', 'application_email', 'district', 'ward',
  'industry_id', 'province_id', 'ward_id', 'occupation_group_id', 'position_id', 'level_id', 'position_master_id', 'career_level_id',
  'functional_area_id', 'industry_ids', 'specialization_ids', 'skill_ids',
];

export function sqlLiteral(v: string | number | null): string {
  if (v === null) return 'NULL';
  if (typeof v === 'number') {
    if (!Number.isFinite(v)) throw new Error(`Số không hợp lệ: ${v}`);
    return String(v);
  }
  // SQLite chỉ cần nhân đôi dấu nháy đơn; bỏ ký tự NUL vì nó cắt cụt câu lệnh.
  return `'${v.replace(/\0/g, '').replace(/'/g, "''")}'`;
}

const updates = (cols: string[], keep: readonly string[]) =>
  cols.filter((c) => !keep.includes(c)).map((c) => `${c}=excluded.${c}`).join(', ');

export function companySql(r: ImportedCompanyRow): string {
  const cols = Object.keys(r);
  const fill = COMPANY_FILL_IF_BLANK.map((c) => `${c}=CASE WHEN TRIM(imported_companies.${c})='' THEN excluded.${c} ELSE imported_companies.${c} END`);
  return (
    `INSERT INTO imported_companies (${cols.join(', ')}) VALUES (${Object.values(r).map(sqlLiteral).join(', ')}) ` +
    `ON CONFLICT(id) DO UPDATE SET ${updates(cols, [...COMPANY_KEEP, ...COMPANY_FILL_IF_BLANK])}, ${fill.join(', ')} WHERE imported_companies.source=${sqlLiteral(COMPANY_SOURCE)};`
  );
}

/** Không chèn khi link gốc đã gắn với một tin khác (VNeJOB có thể đã tự nhập tin này). */
export function jobSql(r: EmployerJobRow): string {
  const cols = Object.keys(r);
  return (
    `INSERT INTO employer_jobs (${cols.join(', ')}) SELECT ${Object.values(r).map(sqlLiteral).join(', ')} ` +
    `WHERE NOT EXISTS (SELECT 1 FROM imported_job_sources WHERE source_url=${sqlLiteral(r.source_url)} AND job_id<>${sqlLiteral(r.id)}) ` +
    `ON CONFLICT(id) DO UPDATE SET ${updates(cols, JOB_KEEP)} WHERE employer_jobs.source=${sqlLiteral(JOB_SOURCE)};`
  );
}

/** company_slug lấy từ seo_slug đang có trong DB, vì lần chạy sau không ghi đè seo_slug. */
export function sourceSql(r: ImportedJobSourceRow, companyRowId: string): string {
  const slug = `COALESCE((SELECT seo_slug FROM imported_companies WHERE id=${sqlLiteral(companyRowId)}), ${sqlLiteral(r.company_slug)})`;
  return (
    `INSERT INTO imported_job_sources (source_url, job_id, company_slug, imported_at) ` +
    `SELECT ${sqlLiteral(r.source_url)}, ${sqlLiteral(r.job_id)}, ${slug}, ${r.imported_at} ` +
    `WHERE EXISTS (SELECT 1 FROM employer_jobs WHERE id=${sqlLiteral(r.job_id)}) ` +
    `ON CONFLICT(source_url) DO UPDATE SET company_slug=excluded.company_slug WHERE imported_job_sources.job_id=excluded.job_id;`
  );
}

/** Mỗi câu lệnh một dòng, công ty trước, tin sau. Không có BEGIN/COMMIT vì D1 không nhận. */
export function renderSql(x: VnejobExport): string {
  const companyBySlug = new Map(x.companies.map((c) => [c.seo_slug, c.id]));
  const statements = [
    ...x.companies.map(companySql),
    ...x.jobs.map(jobSql),
    ...x.sources.map((s) => sourceSql(s, companyBySlug.get(s.company_slug)!)),
  ];
  for (const s of statements) {
    const bytes = Buffer.byteLength(s);
    if (bytes >= D1_MAX_STATEMENT_BYTES) throw new Error(`Câu lệnh dài ${bytes} byte, vượt giới hạn 100 KB của D1: ${s.slice(0, 80)}…`);
  }
  return [
    `-- Dữ liệu CareerViet cho VNeJOB (Cloudflare D1/SQLite). Tạo lúc ${x.exportedAt}.`,
    `-- ${x.companies.length} công ty, ${x.jobs.length} tin, ${x.sources.length} link nguồn. Chạy lại nhiều lần không tạo trùng.`,
    `-- Hoàn tác: xem README.md, mục "Hướng dẫn cho người chạy trên VNeJOB".`,
    ...statements.map((s) => s.replace(/\r?\n/g, () => "'||char(10)||'")),
    '',
  ].join('\n');
}
