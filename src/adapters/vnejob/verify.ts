import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import Database from 'better-sqlite3';
import { htmlToText } from '../../normalize/html.js';
import { isValidTaxCode } from './enrich.js';
import { redactPii } from '../../normalize/pii.js';
import { COMPANY_ID_PREFIX, COMPANY_SOURCE, JOB_ID_PREFIX, JOB_SOURCE } from './config.js';
import { D1_MAX_STATEMENT_BYTES } from './sql.js';
import type { EmployerJobRow, ImportedCompanyRow, ImportedJobSourceRow } from './types.js';
import { EXPORT_FILES } from './write.js';

export interface Check {
  name: string;
  ok: boolean;
  detail: string;
}
export interface VerifyResult {
  ok: boolean;
  checks: Check[];
  counts: { companies: number; jobs: number; sources: number };
}

const TABLES = ['imported_companies', 'employer_jobs', 'imported_job_sources'] as const;

/** Các lệnh trong README mục "Hoàn tác". verify chạy thử để chắc chắn chúng đúng. */
export const ROLLBACK_SQL = [
  `DELETE FROM imported_job_sources WHERE job_id LIKE '${JOB_ID_PREFIX}%'`,
  `DELETE FROM employer_jobs WHERE source='${JOB_SOURCE}' AND id LIKE '${JOB_ID_PREFIX}%'`,
  `DELETE FROM imported_companies WHERE source='${COMPANY_SOURCE}' AND id LIKE '${COMPANY_ID_PREFIX}%'`,
];

/** Bỏ nội dung chuỗi để tìm từ khóa SQL mà không dính chữ trong mô tả tin. */
const stripStrings = (sql: string) => sql.replace(/'(?:[^']|'')*'/g, "''");

/**
 * Dựng SQLite tạm từ schema VNeJOB, chạy file import rồi kiểm tra. Không kết nối mạng.
 * Số liệu mong đợi lấy từ companies.json / jobs.json nằm cạnh file SQL.
 */
export async function verifyExport(dir: string, schemaFile: string): Promise<VerifyResult> {
  const [schema, sql, companiesJson, jobsJson] = await Promise.all([
    readFile(schemaFile, 'utf8'),
    readFile(join(dir, EXPORT_FILES.sql), 'utf8'),
    readFile(join(dir, EXPORT_FILES.companies), 'utf8'),
    readFile(join(dir, EXPORT_FILES.jobs), 'utf8'),
  ]);
  const { imported_companies: companies } = JSON.parse(companiesJson) as { imported_companies: ImportedCompanyRow[] };
  const { employer_jobs: jobs, imported_job_sources: sources, employer_id_mode: mode } = JSON.parse(jobsJson) as {
    employer_jobs: EmployerJobRow[];
    imported_job_sources: ImportedJobSourceRow[];
    employer_id_mode: string;
  };
  const expected = { imported_companies: companies.length, employer_jobs: jobs.length, imported_job_sources: sources.length };

  const checks: Check[] = [];
  const check = (name: string, ok: boolean, detail = '') => void checks.push({ name, ok, detail });
  const tmp = await mkdtemp(join(tmpdir(), 'vnejob-verify-'));
  const db = new Database(join(tmp, 'vnejob.sqlite'));
  const counts = () => Object.fromEntries(TABLES.map((t) => [t, db.prepare(`SELECT count(*) AS n FROM ${t}`).pluck().get() as number]));
  const bad = (q: string) => db.prepare(q).pluck().all() as string[];
  const dump = () => TABLES.map((t) => JSON.stringify(db.prepare(`SELECT * FROM ${t} ORDER BY 1`).all())).join('\n');
  const importSql = (): string | null => {
    try {
      db.exec(sql);
      return null;
    } catch (err) {
      return (err as Error).message;
    }
  };
  const list = (ids: string[]) => (ids.length ? `${ids.length} dòng sai: ${ids.slice(0, 5).join(', ')}` : '');

  try {
    db.exec(schema);

    const code = stripStrings(sql);
    const longest = Math.max(0, ...sql.split('\n').map((l) => Buffer.byteLength(l)));
    check('File SQL không có BEGIN/COMMIT', !/\b(?:BEGIN|COMMIT|ROLLBACK|SAVEPOINT)\b/i.test(code));
    check('Mỗi câu lệnh dưới 100 KB (giới hạn D1)', longest < D1_MAX_STATEMENT_BYTES, `dài nhất ${(longest / 1000).toFixed(1)} KB`);

    const err1 = importSql();
    check('Import lần 1 không lỗi', err1 === null, err1 ?? '');
    const c1 = counts();
    for (const t of TABLES) check(`Số dòng ${t}`, c1[t] === expected[t], `${c1[t]}/${expected[t]}`);

    if (mode === 'fixed') {
      const ids = bad('SELECT DISTINCT employer_id FROM employer_jobs');
      check('employer_id: một tài khoản cố định', ids.length <= 1 && ids.every(Boolean), ids.join(', '));
    } else {
      const orphan = bad('SELECT j.id FROM employer_jobs j LEFT JOIN imported_companies c ON c.id=j.employer_id WHERE c.id IS NULL');
      check('Mọi employer_jobs.employer_id có trong imported_companies.id', orphan.length === 0, list(orphan));
    }
    const empty = bad(
      `SELECT c.id FROM imported_companies c WHERE NOT EXISTS (SELECT 1 FROM imported_job_sources s WHERE s.company_slug=c.seo_slug)`,
    );
    check('Mọi công ty có ít nhất một tin', empty.length === 0, list(empty));
    const badSource = bad(
      `SELECT s.source_url FROM imported_job_sources s LEFT JOIN employer_jobs j ON j.id=s.job_id AND j.source_url=s.source_url WHERE j.id IS NULL`,
    );
    check('Mọi imported_job_sources trỏ đúng tin (đúng id và đúng link)', badSource.length === 0, list(badSource));
    const badSlug = bad(
      mode === 'fixed'
        ? `SELECT s.source_url FROM imported_job_sources s LEFT JOIN imported_companies c ON c.seo_slug=s.company_slug WHERE c.id IS NULL`
        : `SELECT s.source_url FROM imported_job_sources s JOIN employer_jobs j ON j.id=s.job_id
           LEFT JOIN imported_companies c ON c.id=j.employer_id AND c.seo_slug=s.company_slug WHERE c.id IS NULL`,
    );
    check('Mọi company_slug đúng công ty đăng tin', badSlug.length === 0, list(badSlug));
    const dupSlug = bad('SELECT seo_slug FROM imported_companies GROUP BY seo_slug HAVING count(*)>1');
    check('seo_slug công ty không trùng', dupSlug.length === 0, list(dupSlug));

    const nulls: string[] = [];
    let notNullCols = 0;
    for (const t of TABLES) {
      for (const col of db.pragma(`table_info(${t})`) as Array<{ name: string; notnull: number }>) {
        if (!col.notnull) continue;
        notNullCols++;
        if (db.prepare(`SELECT count(*) FROM ${t} WHERE "${col.name}" IS NULL`).pluck().get()) nulls.push(`${t}.${col.name}`);
      }
    }
    check('Không cột NOT NULL nào bị thiếu', nulls.length === 0, nulls.join(', ') || `${notNullCols} cột`);

    // Nội dung trong DB phải đúng bằng JSON (escape chuỗi đúng, không mất chữ).
    const stored = new Map((db.prepare('SELECT * FROM employer_jobs').all() as EmployerJobRow[]).map((r) => [r.id, r]));
    const storedC = new Map((db.prepare('SELECT * FROM imported_companies').all() as ImportedCompanyRow[]).map((r) => [r.id, r]));
    const same = (a: object | undefined, b: object) => !!a && Object.entries(b).every(([k, v]) => (a as Record<string, unknown>)[k] === v);
    const differ = [...jobs.filter((j) => !same(stored.get(j.id), j)), ...companies.filter((c) => !same(storedC.get(c.id), c))].map((r) => r.id);
    check('Dữ liệu trong SQLite khớp từng cột với file JSON', differ.length === 0, list(differ));

    const badJson = bad(
      `SELECT id FROM employer_jobs WHERE NOT (json_valid(skills) AND json_valid(locations) AND json_valid(industry_ids) AND json_valid(skill_ids) AND json_valid(specialization_ids))`,
    );
    check('Các cột mảng là JSON hợp lệ', badJson.length === 0, list(badJson));

    const contact = bad(
      `SELECT id FROM employer_jobs WHERE contact_name<>'' OR contact_email<>'' OR contact_phone<>'' OR application_email<>''
       UNION ALL SELECT id FROM imported_companies WHERE email<>'' OR hotline<>''`,
    );
    check('Các cột liên hệ đều trống', contact.length === 0, list(contact));
    const badTax = companies.filter((c) => c.tax_code && !isValidTaxCode(c.tax_code)).map((c) => c.id);
    check('Mã số thuế (nếu có) đúng định dạng và số kiểm tra', badTax.length === 0, list(badTax));
    const leaks = [...jobs, ...companies]
      .filter((r) =>
        Object.entries(r).some(([k, v]) => typeof v === 'string' && !/_url$|^id$|_id$|^website$|slug$|^tax_code$/.test(k) && redactPii(htmlToText(v)) !== htmlToText(v)),
      )
      .map((r) => r.id);
    check('Không còn SĐT, email, tên người liên hệ trong nội dung', leaks.length === 0, list(leaks));

    const before = dump();
    const err2 = importSql();
    const c2 = counts();
    check('Import lần 2 không lỗi, không tạo dòng trùng', err2 === null && TABLES.every((t) => c2[t] === c1[t]), err2 ?? TABLES.map((t) => c2[t]).join('/'));
    check('Import lần 2 không làm đổi dữ liệu', dump() === before);

    // Các phép thử dưới đây sửa dữ liệu trong bản SQLite tạm nên chạy cuối, và chỉ khi import đúng.
    if (jobs.length && checks.every((c) => c.ok)) {
      const id = jobs[0]!.id;
      const cid = companies[0]!.id;
      db.prepare("UPDATE employer_jobs SET status='hidden', view_count=9, title='x' WHERE id=?").run(id);
      db.prepare("UPDATE imported_companies SET tax_code='mst', is_featured=1 WHERE id=?").run(cid);
      importSql();
      const j = db.prepare('SELECT status, view_count, title FROM employer_jobs WHERE id=?').get(id) as { status: string; view_count: number; title: string };
      const c = db.prepare('SELECT tax_code, is_featured FROM imported_companies WHERE id=?').get(cid) as { tax_code: string; is_featured: number };
      check(
        'Nạp lại giữ phần VNeJOB đã sửa (trạng thái, lượt xem, MST), vẫn cập nhật nội dung tin',
        j.status === 'hidden' && j.view_count === 9 && j.title === jobs[0]!.title && c.tax_code === 'mst' && c.is_featured === 1,
      );

      // Công ty đã nạp từ trước khi có lĩnh vực / MST: cột trống được điền, cột đã có giá trị thì giữ.
      const got = () => new Map((db.prepare('SELECT id, tax_code, industry FROM imported_companies').all() as ImportedCompanyRow[]).map((r) => [r.id, r]));
      db.exec("UPDATE imported_companies SET tax_code='', industry=' '");
      importSql();
      const filled = got();
      db.exec("UPDATE imported_companies SET tax_code='', industry='đã sửa'");
      importSql();
      const mixed = got();
      const wrong = companies
        .filter((r) => {
          const [f, m] = [filled.get(r.id), mixed.get(r.id)];
          return f?.tax_code !== r.tax_code || f?.industry !== r.industry || m?.tax_code !== r.tax_code || m?.industry !== 'đã sửa';
        })
        .map((r) => r.id);
      check(
        'Nạp lại điền lĩnh vực và MST khi đang trống, giữ nguyên khi đã có giá trị',
        wrong.length === 0,
        list(wrong) || `${companies.filter((r) => r.industry).length} lĩnh vực, ${companies.filter((r) => r.tax_code).length} MST`,
      );

      db.exec(TABLES.map((t) => `DELETE FROM ${t};`).join(''));
      db.prepare('INSERT INTO imported_job_sources VALUES (?,?,?,?)').run(jobs[0]!.source_url, 'tin-co-san', 'cong-ty-co-san', 1);
      importSql();
      const kept = db.prepare('SELECT job_id FROM imported_job_sources WHERE source_url=?').pluck().get(jobs[0]!.source_url);
      const n = counts()['employer_jobs'];
      check('Tin VNeJOB đã nhập sẵn (trùng link gốc) không bị nhập lại', kept === 'tin-co-san' && n === jobs.length - 1, `${n}/${jobs.length} tin được chèn`);

      db.exec(`${ROLLBACK_SQL.join(';')};`);
      const c3 = counts();
      check('Lệnh hoàn tác xóa hết dữ liệu nhập, giữ dữ liệu có sẵn', c3['employer_jobs'] === 0 && c3['imported_companies'] === 0 && c3['imported_job_sources'] === 1);
    }
    return { ok: checks.every((c) => c.ok), checks, counts: { companies: c1['imported_companies']!, jobs: c1['employer_jobs']!, sources: c1['imported_job_sources']! } };
  } finally {
    db.close();
    await rm(tmp, { recursive: true, force: true });
  }
}
