import { createReadStream } from 'node:fs';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import type pg from 'pg';
import type { StagingCompany, StagingJob, StagingRecord } from '../careerviet/types.js';
import { todayVn } from '../normalize/date.js';
import { contentHash } from '../normalize/hash.js';
import { parseRecordLine } from './record-schema.js';

export type UpsertOutcome = 'created' | 'updated' | 'unchanged';

export interface LoadCounts {
  created: number;
  updated: number;
  unchanged: number;
  errors: number;
}

export interface LoadReport {
  file: string;
  lines: number;
  jobs: LoadCounts;
  companies: Omit<LoadCounts, 'errors'>;
  expiredMarked: number;
  errorsFile: string;
  durationSec: number;
}

const COMPANY_COLUMNS = [
  'source',
  'source_company_id',
  'source_url',
  'name',
  'name_normalized',
  'logo_url',
  'website',
  'company_size',
  'company_size_min',
  'company_size_max',
  'company_type',
  'address',
  'description_html',
  'extra',
  'content_hash',
] as const;

const JOB_COLUMNS = [
  'source',
  'source_job_id',
  'source_url',
  'company_id',
  'title',
  'salary_min',
  'salary_max',
  'salary_currency',
  'salary_negotiable',
  'salary_text',
  'experience_min_years',
  'experience_max_years',
  'experience_text',
  'level',
  'job_type',
  'industries',
  'locations',
  'description_html',
  'benefits_html',
  'requirements_html',
  'other_info',
  'benefit_tags',
  'tags',
  'extra',
  'source_updated_at',
  'deadline',
  'status',
  'sitemap_lastmod',
  'content_hash',
  'crawled_at',
] as const;

const JSONB = new Set(['locations', 'other_info', 'extra']);

function upsertSql(table: string, columns: readonly string[], conflict: string): string {
  const cols = columns.join(', ');
  const params = columns.map((c, i) => (JSONB.has(c) ? `$${i + 1}::jsonb` : `$${i + 1}`)).join(', ');
  const sets = columns.filter((c) => c !== 'source').map((c) => `${c} = EXCLUDED.${c}`).join(',\n    ');
  return `INSERT INTO ${table} (${cols}) VALUES (${params})
  ON CONFLICT (${conflict}) DO UPDATE SET
    ${sets}
  WHERE ${table}.content_hash IS DISTINCT FROM EXCLUDED.content_hash
  RETURNING id, (xmax = 0) AS inserted`;
}

const COMPANY_UPSERT = upsertSql('companies', COMPANY_COLUMNS, 'source, source_company_id');
const JOB_UPSERT = upsertSql('jobs', JOB_COLUMNS, 'source, source_job_id');

const values = (row: Record<string, unknown>, columns: readonly string[]) =>
  columns.map((c) => (JSONB.has(c) ? JSON.stringify(row[c] ?? null) : (row[c] ?? null)));

/**
 * Gộp với bản đã có: address / company_type chỉ có khi crawl --with-companies,
 * nên lần chạy không có cờ đó (giá trị null) KHÔNG xóa giá trị cũ. Tính lại content_hash sau khi gộp.
 */
export function mergeCompanyWithExisting(
  incoming: StagingCompany,
  existing: Pick<StagingCompany, 'address' | 'company_type'> | null,
): StagingCompany {
  if (!existing) return incoming;
  const { content_hash: _ignored, ...rest } = incoming;
  const merged = {
    ...rest,
    address: incoming.address ?? existing.address,
    company_type: incoming.company_type ?? existing.company_type,
  };
  return { ...merged, content_hash: contentHash(merged, []) };
}

async function upsertCompany(client: pg.PoolClient, c: StagingCompany): Promise<{ id: number; outcome: UpsertOutcome }> {
  const ex = await client.query<{ id: number; address: string | null; company_type: string | null }>(
    'SELECT id, address, company_type FROM companies WHERE source = $1 AND source_company_id = $2 FOR UPDATE',
    [c.source, c.source_company_id],
  );
  const merged = mergeCompanyWithExisting(c, ex.rows[0] ?? null);
  const r = await client.query<{ id: number; inserted: boolean }>(COMPANY_UPSERT, values({ ...merged }, COMPANY_COLUMNS));
  if (r.rows[0]) return { id: r.rows[0].id, outcome: r.rows[0].inserted ? 'created' : 'updated' };
  return { id: ex.rows[0]!.id, outcome: 'unchanged' };
}

async function upsertJob(client: pg.PoolClient, j: StagingJob, companyId: number | null): Promise<UpsertOutcome> {
  const r = await client.query<{ id: number; inserted: boolean }>(JOB_UPSERT, values({ ...j, company_id: companyId }, JOB_COLUMNS));
  if (!r.rows[0]) return 'unchanged';
  return r.rows[0].inserted ? 'created' : 'updated';
}

/** Ghi 1 bản ghi trong 1 transaction. */
export async function loadRecord(
  client: pg.PoolClient,
  rec: StagingRecord,
): Promise<{ job: UpsertOutcome; company: UpsertOutcome | null }> {
  await client.query('BEGIN');
  try {
    const company = rec.company ? await upsertCompany(client, rec.company) : null;
    const job = await upsertJob(client, rec.job, company?.id ?? null);
    await client.query('COMMIT');
    return { job, company: company?.outcome ?? null };
  } catch (err) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw err;
  }
}

/** Đánh dấu tin đã quá hạn nộp (theo ngày giờ VN). */
export async function markExpired(pool: pg.Pool, today: string = todayVn()): Promise<number> {
  const r = await pool.query("UPDATE jobs SET status = 'expired' WHERE status = 'active' AND deadline < $1::date", [today]);
  return r.rowCount ?? 0;
}

/**
 * Đọc NDJSON -> upsert companies + jobs. Mỗi tin một transaction; tin lỗi ghi log rồi chạy tiếp.
 * Chỉ cập nhật khi content_hash thay đổi.
 */
export async function loadNdjson(
  pool: pg.Pool,
  file: string,
  opts: { reportsDir: string; today?: string; log?: (m: string) => void },
): Promise<LoadReport> {
  const t0 = Date.now();
  const log = opts.log ?? (() => undefined);
  const report: LoadReport = {
    file,
    lines: 0,
    jobs: { created: 0, updated: 0, unchanged: 0, errors: 0 },
    companies: { created: 0, updated: 0, unchanged: 0 },
    expiredMarked: 0,
    errorsFile: '',
    durationSec: 0,
  };
  const errorLines: string[] = [];
  const client = await pool.connect();
  try {
    const rl = createInterface({ input: createReadStream(file, { encoding: 'utf8' }), crlfDelay: Infinity });
    let lineNo = 0;
    for await (const line of rl) {
      lineNo++;
      if (!line.trim()) continue;
      report.lines++;
      let jobId = '?';
      try {
        const rec = parseRecordLine(line);
        jobId = rec.job.source_job_id;
        const r = await loadRecord(client, rec);
        report.jobs[r.job]++;
        if (r.company) report.companies[r.company]++;
      } catch (err) {
        report.jobs.errors++;
        const message = err instanceof Error ? err.message : String(err);
        errorLines.push(JSON.stringify({ line: lineNo, jobId, message }));
        log(`  ✗ dòng ${lineNo} (${jobId}): ${message}`);
      }
    }
  } finally {
    client.release();
  }
  report.expiredMarked = await markExpired(pool, opts.today);
  if (errorLines.length) {
    const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\..+$/, '').replace('T', '-');
    report.errorsFile = join(opts.reportsDir, `load-errors-${stamp}.ndjson`);
    await writeFile(report.errorsFile, `${errorLines.join('\n')}\n`);
  }
  report.durationSec = Math.round((Date.now() - t0) / 1000);
  return report;
}
