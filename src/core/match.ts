import { foldKey } from '../normalize/text.js';
import type { D1Like } from './types.js';

/** Website dùng chung cho nhiều công ty: không dùng để nhận diện. */
const SHARED_HOSTS =
  /(^|\.)(facebook\.com|fb\.com|fb\.me|linkedin\.com|zalo\.me|youtube\.com|tiktok\.com|instagram\.com|google\.com|goo\.gl|bit\.ly|linktr\.ee|careerviet\.vn|careerbuilder\.vn|vietnamworks\.com|topcv\.vn|shopee\.vn|lazada\.vn)$/;

/** "https://www.ABC.vn/gioi-thieu" -> "abc.vn"; không dùng được để so khớp -> ''. */
export function websiteKey(website: string | null | undefined): string {
  const t = website?.trim();
  if (!t) return '';
  try {
    const host = new URL(/^https?:\/\//i.test(t) ? t : `http://${t}`).hostname.toLowerCase().replace(/^(www|m)\./, '');
    return host.includes('.') && !SHARED_HOSTS.test(host) ? host : '';
  } catch {
    return '';
  }
}

/** Tên không dấu, đưa các cách viết tắt loại hình về một dạng ("CTCP ABC" = "Công ty CP ABC" = "Công ty Cổ phần ABC"). */
export function companyNameKey(name: string | null | undefined): string {
  return foldKey(name ?? '')
    .replace(/^ctcp\b/, 'cong ty co phan')
    .replace(/^(cty|c ty)\b/, 'cong ty')
    .replace(/^cong ty cp\b/, 'cong ty co phan')
    .replace(/\btrach nhiem huu han\b/, 'tnhh')
    .replace(/\b(mtv|1 thanh vien|1 tv)\b/, 'mot thanh vien');
}

/** Mã công ty CareerViet trong URL nguồn, hoặc trong id do crawler này tạo. */
export function careerVietIdOf(row: { id?: string; source_url?: string }): string {
  return (
    /careerviet\.vn\/(?:.*\/)?(?:nha-tuyen-dung\/[^/]*\.|viec-lam\/[^/]*-p)([0-9A-F]{8})(?:-(?:trang-\d+-)?vi)?\.html/i.exec(row.source_url ?? '')?.[1]?.toUpperCase() ??
    /^careerviet-company-([0-9A-F]{8})$/i.exec(row.id ?? '')?.[1]?.toUpperCase() ??
    ''
  );
}

export interface ExistingCompany {
  id: string;
  name: string;
  website: string;
  source_url: string;
  seo_slug: string;
  /** Còn cột mà CareerViet có thể điền. */
  gap: number;
}

export interface CompanyProbe {
  careerVietId: string;
  name: string | null;
  website?: string | null;
}

/** Các cột được phép điền khi đang trống. */
export const FILLABLE = ['address', 'website', 'company_type', 'company_size', 'logo_url', 'description'] as const;

/** Công ty đã có trong D1: imported_companies (kể cả không do crawler tạo) và nhà tuyển dụng đã đăng ký. */
export class CompanyIndex {
  private readonly byCareerVietId = new Map<string, ExistingCompany>();
  private readonly byName = new Map<string, ExistingCompany>();
  /** Chỉ gồm công ty KHÔNG có mã CareerViet: hai mã khác nhau thì không gộp vì trùng website. */
  private readonly byWebsite = new Map<string, ExistingCompany>();
  private readonly registeredNames = new Set<string>();
  private readonly registeredWebsites = new Set<string>();

  static async load(db: D1Like): Promise<CompanyIndex> {
    const idx = new CompanyIndex();
    const gap = FILLABLE.map((c) => `TRIM(${c})=''`).join(' OR ');
    const [companies, registered] = [
      await db.prepare(`SELECT id, name, website, source_url, seo_slug, (${gap}) AS gap FROM imported_companies ORDER BY created_at, id`).all(),
      // Chỉ đọc hai cột cần so khớp, không đọc thông tin liên hệ.
      await db.prepare('SELECT company_name, website FROM employer_profiles').all(),
    ];
    for (const r of companies.results) idx.add(r as ExistingCompany);
    for (const r of registered.results) {
      const name = companyNameKey(r.company_name);
      const site = websiteKey(r.website);
      if (name) idx.registeredNames.add(name);
      if (site) idx.registeredWebsites.add(site);
    }
    return idx;
  }

  add(c: ExistingCompany): void {
    const put = (m: Map<string, ExistingCompany>, k: string) => {
      if (k && !m.has(k)) m.set(k, c);
    };
    const cv = careerVietIdOf(c);
    put(this.byCareerVietId, cv);
    put(this.byName, companyNameKey(c.name));
    if (!cv) put(this.byWebsite, websiteKey(c.website));
  }

  find(p: CompanyProbe): ExistingCompany | null {
    return (
      this.byCareerVietId.get(p.careerVietId) ??
      this.byName.get(companyNameKey(p.name)) ??
      this.byWebsite.get(websiteKey(p.website)) ??
      null
    );
  }

  /** Trùng tên hoặc website với tài khoản nhà tuyển dụng đã đăng ký. */
  isRegisteredEmployer(p: CompanyProbe): boolean {
    return this.registeredNames.has(companyNameKey(p.name)) || this.registeredWebsites.has(websiteKey(p.website));
  }
}
