import type { CareerVietJob, StagingJob, StagingRecord } from '../careerviet/types.js';
import { normalizeCompany } from './company.js';
import { isPastDeadline, parseVnDate, parseVnWallClock, vnDateOf, vnDateToIso } from './date.js';
import { normalizeExperience } from './experience.js';
import { contentHash } from './hash.js';
import { sanitizeJobHtml } from './html.js';
import { mergeLocations } from './location.js';
import { normalizeOtherInfo } from './other-info.js';
import { createRedactStats, redactNullable, redactPii } from './pii.js';
import { normalizeSalary } from './salary.js';
import { cleanText, uniq } from './text.js';

export interface NormalizeContext {
  sitemapLastmod: string | null;
  /** Hôm nay theo giờ VN (YYYY-MM-DD), để xét hết hạn. */
  today: string;
}

export class NormalizeError extends Error {
  override name = 'NormalizeError';
}

/** Các khóa không tính vào content_hash (thay đổi theo lần chạy/thời gian, không phải nội dung tin). */
export const JOB_HASH_IGNORED_KEYS = ['content_hash', 'crawled_at', 'sitemap_lastmod', 'status'] as const;

function ldDate(value: string | null): string | null {
  const iso = parseVnWallClock(value);
  return iso ? vnDateOf(iso) : null;
}

/**
 * CareerVietJob -> bản ghi staging. Số SĐT/email đã ẩn được ghi vào extra.pii_redacted
 * (của tin và của công ty riêng, để cộng dồn không bị đếm trùng công ty).
 */
export function normalizeJob(job: CareerVietJob, ctx: NormalizeContext): StagingRecord {
  const redactions = createRedactStats();
  const title = cleanText(job.title);
  if (!title) throw new NormalizeError(`Tin ${job.sourceJobId} không có tiêu đề`);

  const salary = normalizeSalary(job.salaryText, job.salaryLd);
  const experienceText = cleanText(job.experienceText);
  const exp = normalizeExperience(experienceText, job.experienceLdMonths);

  const updatedDate = parseVnDate(job.updatedDateText) ?? ldDate(job.datePostedLd);
  const deadline = parseVnDate(job.deadlineText) ?? ldDate(job.validThroughLd);
  const expired = isPastDeadline(deadline, ctx.today) || (deadline == null && job.expiredMarker);

  const company = normalizeCompany(job.company);

  // Dự phòng: trang không có mục Mô tả (thường gặp ở mẫu trang riêng) -> lấy JSON-LD description,
  // làm sạch + ẩn SĐT/email như bình thường. Yêu cầu giữ theo HTML (không có thì null), không tách từ JSON-LD.
  const htmlDescription = sanitizeJobHtml(job.descriptionHtml, redactions);
  const description = htmlDescription ?? sanitizeJobHtml(job.descriptionLdHtml, redactions);

  const extra: Record<string, unknown> = {
    industry_codes: job.industries.map((i) => ({ name: i.name, code: i.code })),
    skills: job.skillsLd.map((s) => redactPii(s, redactions)),
    work_hours: redactNullable(job.workHoursLd, redactions),
    education_credential: job.educationLd,
    employment_type: job.employmentTypeLd,
    is_urgent: job.isUrgent,
    is_premium: job.isPremium,
    benefits_source: job.benefitsSource,
    salary_unit: job.salaryLd?.unitText ?? null,
    pii_redacted: redactions,
  };
  if (job.pageTemplate === 'custom') extra['page_template'] = 'custom';
  if (!htmlDescription && description) extra['description_source'] = 'json_ld';

  const base: Omit<StagingJob, 'content_hash'> = {
    source: 'careerviet',
    source_job_id: job.sourceJobId,
    source_url: job.sourceUrl,
    source_company_id: company?.source_company_id ?? null,
    title,
    salary_min: salary.min,
    salary_max: salary.max,
    salary_currency: salary.currency,
    salary_negotiable: salary.negotiable,
    salary_text: cleanText(job.salaryText),
    experience_min_years: exp.minYears,
    experience_max_years: exp.maxYears,
    experience_text: experienceText,
    level: cleanText(job.level),
    job_type: cleanText(job.jobType),
    industries: uniq(job.industries.map((i) => i.name)),
    locations: mergeLocations(job.headerLocations, job.places, job.ldLocations).map((l) => ({
      ...l,
      address: redactNullable(l.address, redactions),
    })),
    description_html: description,
    benefits_html: sanitizeJobHtml(job.benefitsHtml, redactions),
    requirements_html: sanitizeJobHtml(job.requirementsHtml, redactions),
    other_info: normalizeOtherInfo(job.otherInfo, redactions),
    benefit_tags: job.benefitTags,
    tags: job.tags.map((t) => redactPii(t, redactions)),
    extra,
    source_updated_at: vnDateToIso(updatedDate),
    deadline,
    status: expired ? 'expired' : 'active',
    sitemap_lastmod: ctx.sitemapLastmod,
    crawled_at: job.crawledAt,
  };

  return {
    job: { ...base, content_hash: contentHash(base, JOB_HASH_IGNORED_KEYS) },
    company,
  };
}
