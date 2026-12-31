import { jobId as jobRowId } from '../adapters/vnejob/map-job.js';
import type { EmployerJobRow, ImportedCompanyRow, ImportedJobSourceRow } from '../adapters/vnejob/types.js';
import { FILLABLE } from './match.js';
import type { D1Like, D1StatementLike } from './types.js';

/** D1 cho tối đa 100 tham số mỗi câu lệnh. */
const MAX_IN = 90;

/** Tên bảng và cột đều là hằng số trong code; mọi giá trị đi qua bind. */
function insert(db: D1Like, table: string, row: object): D1StatementLike {
  const cols = Object.keys(row);
  return db.prepare(`INSERT INTO ${table} (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`).bind(...Object.values(row));
}

export const isUniqueError = (err: unknown) => /UNIQUE constraint/i.test(String((err as Error)?.message ?? err));

export async function insertCompany(db: D1Like, row: ImportedCompanyRow): Promise<void> {
  await insert(db, 'imported_companies', row).run();
}

/** Tin và link nguồn ghi trong một batch (transaction): lỗi một câu thì hoàn tác cả hai. */
export async function insertJob(db: D1Like, job: EmployerJobRow, source: ImportedJobSourceRow): Promise<void> {
  await db.batch([insert(db, 'employer_jobs', job), insert(db, 'imported_job_sources', source)]);
}

export type FillableRow = Pick<ImportedCompanyRow, (typeof FILLABLE)[number] | 'province' | 'tax_code' | 'industry'>;

/** Các cột đang trống của công ty đã có. */
export async function blankColumns(db: D1Like, id: string): Promise<Array<keyof FillableRow>> {
  const cols: Array<keyof FillableRow> = [...FILLABLE, 'province', 'tax_code', 'industry'];
  const row = await db.prepare(`SELECT ${cols.join(', ')} FROM imported_companies WHERE id=?`).bind(id).first();
  return row ? cols.filter((c) => !String(row[c] ?? '').trim()) : [];
}

/** Điền cột trống. Kiểm tra lại "đang trống" ngay trong câu UPDATE nên không bao giờ ghi đè. Trả các cột đã điền. */
export async function fillBlanks(db: D1Like, id: string, blanks: Array<keyof FillableRow>, row: Partial<FillableRow>): Promise<string[]> {
  const cols = blanks.filter((c) => row[c]?.trim());
  if (cols.length === 0) return [];
  await db
    .prepare(`UPDATE imported_companies SET ${cols.map((c) => `${c}=CASE WHEN TRIM(${c})='' THEN ? ELSE ${c} END`).join(', ')} WHERE id=?`)
    .bind(...cols.map((c) => row[c]), id)
    .run();
  return cols;
}

export interface KnownJob {
  /** null khi link nguồn còn nhưng tin đã bị xóa trên VNeJOB: vẫn coi là đã có, không nhập lại. */
  rowId: string | null;
  deadline: number | null;
}

/** Tin đã có trong D1, tra theo imported_job_sources.source_url, id và employer_jobs.source_url. Khóa: mã tin CareerViet. */
export async function knownJobs(db: D1Like, jobs: ReadonlyArray<{ jobId: string; url: string }>): Promise<Map<string, KnownJob>> {
  const out = new Map<string, KnownJob>();
  for (let i = 0; i < jobs.length; i += MAX_IN) {
    const part = jobs.slice(i, i + MAX_IN);
    const byUrl = new Map(part.map((j) => [j.url, j.jobId]));
    const byRow = new Map(part.map((j) => [jobRowId(j.jobId), j.jobId]));
    const marks = part.map(() => '?').join(', ');
    const urls = [...byUrl.keys()];
    const urlMarks = urls.map(() => '?').join(', ');
    const { results: sources } = await db
      .prepare(
        `SELECT s.source_url, j.id, j.deadline FROM imported_job_sources s LEFT JOIN employer_jobs j ON j.id=s.job_id WHERE s.source_url IN (${urlMarks})`,
      )
      .bind(...urls)
      .all();
    const { results: ids } = await db.prepare(`SELECT id, deadline FROM employer_jobs WHERE id IN (${marks})`).bind(...byRow.keys()).all();
    const { results: direct } = await db.prepare(`SELECT id, source_url, deadline FROM employer_jobs WHERE source_url IN (${urlMarks})`).bind(...urls).all();
    const add = (key: string | undefined, r: { id: string | null; deadline: number | null }) => {
      if (key && !out.get(key)?.rowId) out.set(key, { rowId: r.id, deadline: r.deadline });
    };
    for (const r of sources) add(byUrl.get(r.source_url), r);
    for (const r of ids) add(byRow.get(r.id), r);
    for (const r of direct) add(byUrl.get(r.source_url), r);
  }
  return out;
}

/** Gia hạn: chỉ đổi deadline và updated_at, chỉ khi hạn mới muộn hơn. */
export async function extendDeadline(db: D1Like, rowId: string, deadline: number, now: number): Promise<boolean> {
  const r = await db
    .prepare('UPDATE employer_jobs SET deadline=?, updated_at=? WHERE id=? AND deadline<?')
    .bind(deadline, now, rowId, deadline)
    .run();
  return (r.meta?.changes ?? 0) > 0;
}
