import type pg from 'pg';
import type { StagingCompany, StagingJob } from '../careerviet/types.js';

/** Đọc dữ liệu staging từ DB, đưa về đúng dạng StagingJob / StagingCompany như trong NDJSON. */

export type DbJob = StagingJob & { id: number; company_id: number | null };
export type DbCompany = StagingCompany & { id: number; job_count: number; active_job_count: number; created_at: string };

export interface Dataset {
  jobs: DbJob[];
  companies: DbCompany[];
  companyById: Map<number, DbCompany>;
}

const iso = (v: unknown): string | null => (v instanceof Date ? v.toISOString() : typeof v === 'string' ? v : null);

export async function fetchDataset(pool: pg.Pool, opts: { activeOnly?: boolean } = {}): Promise<Dataset> {
  const jobRows = await pool.query<Record<string, unknown>>(
    `SELECT j.*, c.source_company_id AS company_source_id
       FROM jobs j LEFT JOIN companies c ON c.id = j.company_id
      ${opts.activeOnly ? "WHERE j.status = 'active'" : ''}
      ORDER BY j.source_updated_at DESC NULLS LAST, j.id`,
  );
  const companyRows = await pool.query<Record<string, unknown>>(
    `SELECT c.*,
            count(j.id)::int AS job_count,
            (count(j.id) FILTER (WHERE j.status = 'active'))::int AS active_job_count
       FROM companies c LEFT JOIN jobs j ON j.company_id = c.id
      GROUP BY c.id
      ORDER BY c.name`,
  );

  const jobs: DbJob[] = jobRows.rows.map((r) => ({
    id: r['id'] as number,
    company_id: (r['company_id'] as number | null) ?? null,
    source: 'careerviet',
    source_job_id: r['source_job_id'] as string,
    source_url: r['source_url'] as string,
    source_company_id: (r['company_source_id'] as string | null) ?? null,
    title: r['title'] as string,
    salary_min: (r['salary_min'] as number | null) ?? null,
    salary_max: (r['salary_max'] as number | null) ?? null,
    salary_currency: (r['salary_currency'] as string | null) ?? null,
    salary_negotiable: r['salary_negotiable'] as boolean,
    salary_text: (r['salary_text'] as string | null) ?? null,
    experience_min_years: (r['experience_min_years'] as number | null) ?? null,
    experience_max_years: (r['experience_max_years'] as number | null) ?? null,
    experience_text: (r['experience_text'] as string | null) ?? null,
    level: (r['level'] as string | null) ?? null,
    job_type: (r['job_type'] as string | null) ?? null,
    industries: (r['industries'] as string[]) ?? [],
    locations: (r['locations'] as StagingJob['locations']) ?? [],
    description_html: (r['description_html'] as string | null) ?? null,
    benefits_html: (r['benefits_html'] as string | null) ?? null,
    requirements_html: (r['requirements_html'] as string | null) ?? null,
    other_info: (r['other_info'] as StagingJob['other_info']) ?? { items: [] },
    benefit_tags: (r['benefit_tags'] as string[]) ?? [],
    tags: (r['tags'] as string[]) ?? [],
    extra: (r['extra'] as Record<string, unknown>) ?? {},
    source_updated_at: iso(r['source_updated_at']),
    deadline: (r['deadline'] as string | null) ?? null,
    status: r['status'] as 'active' | 'expired',
    sitemap_lastmod: iso(r['sitemap_lastmod']),
    content_hash: r['content_hash'] as string,
    crawled_at: iso(r['crawled_at']) ?? '',
  }));

  const companies: DbCompany[] = companyRows.rows.map((r) => ({
    id: r['id'] as number,
    job_count: r['job_count'] as number,
    active_job_count: r['active_job_count'] as number,
    created_at: iso(r['created_at']) ?? '',
    source: 'careerviet',
    source_company_id: r['source_company_id'] as string,
    source_url: (r['source_url'] as string | null) ?? null,
    name: r['name'] as string,
    name_normalized: r['name_normalized'] as string,
    logo_url: (r['logo_url'] as string | null) ?? null,
    website: (r['website'] as string | null) ?? null,
    company_size: (r['company_size'] as string | null) ?? null,
    company_size_min: (r['company_size_min'] as number | null) ?? null,
    company_size_max: (r['company_size_max'] as number | null) ?? null,
    company_type: (r['company_type'] as string | null) ?? null,
    address: (r['address'] as string | null) ?? null,
    description_html: (r['description_html'] as string | null) ?? null,
    extra: (r['extra'] as StagingCompany['extra']) ?? { pii_redacted: { phones: 0, emails: 0, names: 0 } },
    content_hash: (r['content_hash'] as string | null) ?? '',
  }));

  return { jobs, companies, companyById: new Map(companies.map((c) => [c.id, c])) };
}
