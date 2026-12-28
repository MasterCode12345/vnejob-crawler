import type { StagingCompany } from '../../careerviet/types.js';
import { htmlToText } from '../../normalize/html.js';
import { foldKey } from '../../normalize/text.js';
import { COMPANY_ID_PREFIX, COMPANY_SOURCE, VALUE_MAPS, type VnejobConfig } from './constants.js';
import { provinceFromAddress } from './provinces.js';
import type { AddNote, ImportedCompanyRow } from './types.js';

export const companyId = (sourceCompanyId: string) => `${COMPANY_ID_PREFIX}${sourceCompanyId}`;

/** Slug ASCII: "Công ty CP Đồng Tâm" + "35A4F126" -> "cong-ty-cp-dong-tam-35a4f126". */
export function companySlug(name: string, sourceCompanyId: string): string {
  const base = foldKey(name).replace(/[^a-z0-9]+/g, '-').slice(0, 100).replace(/^-+|-+$/g, '');
  return `${base || 'cong-ty'}-${sourceCompanyId.toLowerCase()}`;
}

const LEGAL_PREFIX_RE =
  /^công ty\s+(?:(?:tnhh|trách nhiệm hữu hạn|cổ phần|cp)\.?\s+)?(?:(?:mtv|một thành viên|1 thành viên|hai thành viên(?: trở lên)?)\s+)?/iu;

/** Bỏ phần loại hình ở đầu tên. Không bỏ được (hoặc còn quá ngắn) thì giữ nguyên tên. */
export function shortName(name: string): string {
  const s = name.normalize('NFC').replace(/^ctcp\s+/iu, '').replace(LEGAL_PREFIX_RE, '').trim();
  return s.length >= 2 ? s : name;
}

/** "100-499" -> "100-499 nhân sự"; "Ít hơn 10" -> "Dưới 10 nhân sự". */
export function mapCompanySize(size: string | null): string {
  if (!size) return '';
  const less = /^(?:ít hơn|dưới)\s+([\d.,]+)$/iu.exec(size.trim());
  return less ? `Dưới ${less[1]} nhân sự` : `${size.replace(/\s*-\s*/g, '-').trim()} nhân sự`;
}

const ANONYMOUS = new Set(VALUE_MAPS.anonymousCompanyNames.map(foldKey));
export const isAnonymousCompany = (name: string) => ANONYMOUS.has(foldKey(name));

export function lookup(map: Record<string, string>, value: string, note: () => void): string {
  if (Object.hasOwn(map, value)) return map[value]!;
  note();
  return value;
}

export const toEpoch = (iso: string, cfg: Pick<VnejobConfig, 'timeUnit'>): number => {
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) throw new Error(`Thời gian không hợp lệ: ${iso}`);
  return cfg.timeUnit === 's' ? Math.floor(ms / 1000) : ms;
};

export const content = (html: string | null, cfg: Pick<VnejobConfig, 'contentFormat'>): string =>
  !html ? '' : cfg.contentFormat === 'text' ? htmlToText(html) : html;

const PLACEHOLDER_LOGO_RE = new RegExp(VALUE_MAPS.placeholderLogoPattern);

export function mapCompany(c: StagingCompany & { created_at: string }, cfg: VnejobConfig, addNote: AddNote): ImportedCompanyRow {
  const id = companyId(c.source_company_id);
  const logo = cfg.logoMode === 'empty' || !c.logo_url || PLACEHOLDER_LOGO_RE.test(c.logo_url) ? '' : c.logo_url;
  return {
    id,
    name: c.name,
    short_name: shortName(c.name),
    industry: '',
    tax_code: '',
    email: '',
    logo_url: logo,
    created_at: toEpoch(c.created_at, cfg),
    source: COMPANY_SOURCE,
    source_url: c.source_url ?? '',
    status: cfg.companyStatus,
    // Luôn ghi rõ (kể cả rỗng): bỏ cột này thì D1 tự điền "Công ty TNHH" / "Dưới 10 nhân sự".
    company_type: c.company_type
      ? lookup(VALUE_MAPS.companyType, c.company_type, () => addNote({ kind: 'unmapped', ref: id, field: 'company_type', value: c.company_type! }))
      : '',
    company_size: mapCompanySize(c.company_size),
    address: c.address ?? '',
    ward: '',
    province: provinceFromAddress(c.address),
    website: c.website ?? '',
    hotline: '',
    founded_year: '',
    description: content(c.description_html, cfg),
    seo_slug: companySlug(c.name, c.source_company_id),
    is_featured: 0,
  };
}
