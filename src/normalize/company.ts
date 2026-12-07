import type { CareerVietCompany, StagingCompany } from '../careerviet/types.js';
import { contentHash } from './hash.js';
import { sanitizeJobHtml } from './html.js';
import { createRedactStats, redactNullable } from './pii.js';
import { parseNumberToken } from './salary.js';
import { cleanText, normalizeName, stripDiacritics } from './text.js';

/** "500-999" -> 500..999 ; "1.000-4.999" -> 1000..4999 ; "Trên 10.000" -> 10000..null ; "Dưới 10" -> null..10 */
export function parseCompanySize(text: string | null | undefined): { min: number | null; max: number | null } {
  const t = cleanText(text);
  if (!t) return { min: null, max: null };
  const nums = [...t.matchAll(/\d+(?:[.,]\d{3})*/g)].map((m) => parseNumberToken(m[0])).filter((n): n is number => n != null);
  if (nums.length === 0) return { min: null, max: null };
  if (nums.length >= 2) return { min: Math.min(nums[0]!, nums[1]!), max: Math.max(nums[0]!, nums[1]!) };
  const f = stripDiacritics(t).toLowerCase();
  if (/(duoi|it hon|<|under|less)/.test(f)) return { min: null, max: nums[0]! };
  if (/(tren|hon|>|\+|over|more)/.test(f)) return { min: nums[0]!, max: null };
  return { min: nums[0]!, max: nums[0]! };
}

/** Chuẩn hóa URL website: chấp nhận "www.abc.vn" -> "http://www.abc.vn"; không phải URL -> null. */
export function normalizeWebsite(text: string | null | undefined): string | null {
  const t = cleanText(text);
  if (!t) return null;
  const candidate = /^https?:\/\//i.test(t) ? t : /^[\w-]+(\.[\w-]+)+(\/\S*)?$/.test(t) ? `http://${t}` : null;
  if (!candidate) return null;
  try {
    return new URL(candidate).hostname.includes('.') ? candidate : null;
  } catch {
    return null;
  }
}

/** Ghép thông tin công ty (từ trang tin, bổ sung từ trang công ty nếu có) -> bản ghi staging. */
export function normalizeCompany(c: CareerVietCompany): StagingCompany | null {
  const name = cleanText(c.name);
  if (!c.sourceCompanyId || !name) return null;
  const stats = createRedactStats();
  const size = cleanText(c.size);
  const { min, max } = parseCompanySize(size);
  const base: Omit<StagingCompany, 'content_hash'> = {
    source: 'careerviet',
    source_company_id: c.sourceCompanyId,
    source_url: c.url,
    name,
    name_normalized: normalizeName(name),
    logo_url: cleanText(c.logoUrl),
    website: normalizeWebsite(c.website),
    company_size: size,
    company_size_min: min,
    company_size_max: max,
    company_type: redactNullable(cleanText(c.type), stats),
    address: redactNullable(cleanText(c.address), stats),
    description_html: sanitizeJobHtml(c.descriptionHtml, stats),
    extra: { pii_redacted: stats },
  };
  return { ...base, content_hash: contentHash(base, []) };
}
