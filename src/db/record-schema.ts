import { z } from 'zod';
import type { StagingRecord } from '../careerviet/types.js';

/** Kiểm tra mỗi dòng NDJSON trước khi ghi vào DB. Dòng sai -> ghi log lỗi, chạy tiếp. */

const str = z.string();
const strN = z.string().nullable();
const numN = z.number().finite().nullable();
const pii = z.object({ phones: z.number().int().min(0), emails: z.number().int().min(0), names: z.number().int().min(0).default(0) });

const CompanySchema = z.object({
  source: z.literal('careerviet'),
  source_company_id: z.string().regex(/^[0-9A-F]{8}$/),
  source_url: strN,
  name: str.min(1),
  name_normalized: str,
  logo_url: strN,
  website: strN,
  company_size: strN,
  company_size_min: z.number().int().nullable(),
  company_size_max: z.number().int().nullable(),
  company_type: strN,
  address: strN,
  description_html: strN,
  extra: z.object({ pii_redacted: pii }),
  content_hash: z.string().regex(/^[0-9a-f]{64}$/),
});

const JobSchema = z.object({
  source: z.literal('careerviet'),
  source_job_id: z.string().regex(/^[0-9A-F]{8}$/),
  source_url: z.url(),
  source_company_id: strN,
  title: str.min(1),
  salary_min: numN,
  salary_max: numN,
  salary_currency: z.string().regex(/^[A-Z]{3}$/).nullable(),
  salary_negotiable: z.boolean(),
  salary_text: strN,
  experience_min_years: numN,
  experience_max_years: numN,
  experience_text: strN,
  level: strN,
  job_type: strN,
  industries: z.array(str),
  locations: z.array(
    z.object({ province: str, province_code: strN, area: strN, address: strN }),
  ),
  description_html: strN,
  benefits_html: strN,
  requirements_html: strN,
  other_info: z.object({ items: z.array(z.object({ label: strN, value: str })) }).loose(),
  benefit_tags: z.array(str),
  tags: z.array(str),
  extra: z.record(z.string(), z.unknown()),
  source_updated_at: z.iso.datetime().nullable(),
  deadline: z.iso.date().nullable(),
  status: z.enum(['active', 'expired']),
  sitemap_lastmod: z.iso.datetime().nullable(),
  content_hash: z.string().regex(/^[0-9a-f]{64}$/),
  crawled_at: z.iso.datetime(),
});

export const RecordSchema = z.object({ job: JobSchema, company: CompanySchema.nullable() });

export function parseRecordLine(line: string): StagingRecord {
  let data: unknown;
  try {
    data = JSON.parse(line);
  } catch (err) {
    throw new Error(`JSON không hợp lệ: ${(err as Error).message}`);
  }
  const r = RecordSchema.safeParse(data);
  if (!r.success) {
    const first = r.error.issues.slice(0, 3).map((i) => `${i.path.join('.')}: ${i.message}`);
    throw new Error(`Dữ liệu không hợp lệ — ${first.join('; ')}`);
  }
  return r.data as StagingRecord;
}
