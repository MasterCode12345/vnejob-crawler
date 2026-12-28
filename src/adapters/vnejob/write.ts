import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { VnejobExport } from './build.js';
import type { VnejobConfig } from './config.js';
import { renderReport } from './report.js';
import { renderSql } from './sql.js';

export const EXPORT_FILES = { sql: 'vnejob-import.sql', companies: 'companies.json', jobs: 'jobs.json', report: 'match-report.md' } as const;

export async function writeExport(x: VnejobExport, cfg: VnejobConfig, dir: string): Promise<string[]> {
  await mkdir(dir, { recursive: true });
  const json = (v: unknown) => `${JSON.stringify(v, null, 2)}\n`;
  const meta = { exported_at: x.exportedAt, time_unit: cfg.timeUnit, employer_id_mode: cfg.employerIdMode };
  const files: Array<[string, string]> = [
    [EXPORT_FILES.sql, renderSql(x)],
    [EXPORT_FILES.companies, json({ ...meta, imported_companies: x.companies })],
    [EXPORT_FILES.jobs, json({ ...meta, employer_jobs: x.jobs, imported_job_sources: x.sources })],
    [EXPORT_FILES.report, renderReport(x, cfg)],
  ];
  for (const [name, body] of files) await writeFile(join(dir, name), body);
  return files.map(([name]) => join(dir, name));
}
