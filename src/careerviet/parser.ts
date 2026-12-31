import * as cheerio from 'cheerio';
import type { Cheerio, CheerioAPI } from 'cheerio';
import type { AnyNode, Element, Text } from 'domhandler';
import { htmlToText } from '../normalize/html.js';
import { cleanText, foldKey, splitList, uniq } from '../normalize/text.js';
import type {
  CareerVietCompanyPage,
  CareerVietJob,
  NamedCode,
  RawLdLocation,
  RawLdSalary,
  RawOtherInfoItem,
  RawPlace,
} from './types.js';

export const BASE_URL = 'https://careerviet.vn';

const JOB_ID_RE = /\.([0-9A-F]{8})\.html(?:[?#].*)?$/;
const COMPANY_URL_RE = /\/nha-tuyen-dung\/[^/?#]*\.([0-9A-F]{8})\.html/;

export class ParseError extends Error {
  override name = 'ParseError';
}

/** Lấy JOB_ID (8 ký tự hex viết hoa) từ URL tin. Slug có thể rỗng. */
export function extractJobId(url: string | null | undefined): string | null {
  if (!url) return null;
  return JOB_ID_RE.exec(url)?.[1] ?? null;
}

/** Lấy ID công ty từ URL /vi/nha-tuyen-dung/{slug}.{ID}.html */
export function extractCompanyId(url: string | null | undefined): string | null {
  if (!url) return null;
  return COMPANY_URL_RE.exec(url)?.[1] ?? null;
}

function absUrl(href: string | null | undefined): string | null {
  if (!href) return null;
  try {
    return new URL(href, BASE_URL).toString();
  } catch {
    return null;
  }
}

/** Kiểm tra nhanh (không dựng DOM) xem HTML có phải trang chi tiết tin không. */
export function looksLikeJobPage(html: string): boolean {
  return /id=["']job-posting-schema["']/.test(html) || /<h1[^>]*class=["'][^"']*\btitle\b/.test(html);
}

// ---------------------------------------------------------------------------
// JSON-LD
// ---------------------------------------------------------------------------

type Json = Record<string, unknown>;

const isObj = (v: unknown): v is Json => typeof v === 'object' && v !== null && !Array.isArray(v);

function readJsonLd($: CheerioAPI): Json[] {
  const out: Json[] = [];
  $('script[type="application/ld+json"]').each((_, el) => {
    const raw = $(el).text();
    let data: unknown;
    try {
      data = JSON.parse(raw);
    } catch {
      try {
        // Một số trang chèn ký tự điều khiển thô trong chuỗi JSON.
        data = JSON.parse(raw.replace(/[\u0000-\u001f]+/g, ' '));
      } catch {
        return;
      }
    }
    const push = (v: unknown) => {
      if (Array.isArray(v)) v.forEach(push);
      else if (isObj(v)) {
        out.push(v);
        if (Array.isArray(v['@graph'])) (v['@graph'] as unknown[]).forEach(push);
      }
    };
    push(data);
  });
  return out;
}

function findType(items: Json[], type: string): Json | null {
  return items.find((i) => i['@type'] === type || (Array.isArray(i['@type']) && i['@type'].includes(type))) ?? null;
}

function str(v: unknown): string | null {
  if (typeof v === 'string') return cleanText(v);
  if (typeof v === 'number' && Number.isFinite(v)) return String(v);
  return null;
}

function num(v: unknown): number | null {
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  if (typeof v === 'string' && v.trim() !== '' && Number.isFinite(Number(v))) return Number(v);
  return null;
}

const obj = (v: unknown): Json | null => (isObj(v) ? v : null);
const firstStr = (v: unknown): string | null => (Array.isArray(v) ? str(v[0]) : str(v));
const imageUrl = (v: unknown): string | null => str(v) ?? str(obj(v)?.['url']);

/** "15 - 20 Triệu VND" giữ nguyên; bỏ tiền tố "Lương:". */
function stripSalaryLabel(s: string | null): string | null {
  return cleanText(s?.replace(/^\s*(mức\s+)?lương\s*:\s*/i, '') ?? null);
}

/** Giá trị ảnh /_next/image?url=... -> URL ảnh gốc. */
function decodeNextImage(src: string | null | undefined): string | null {
  if (!src) return null;
  try {
    const u = new URL(src, BASE_URL);
    return u.pathname.startsWith('/_next/image') ? u.searchParams.get('url') : u.toString();
  } catch {
    return null;
  }
}

function codeFromHref(href: string | undefined, prefix: 'l' | 'c'): string | null {
  if (!href) return null;
  return new RegExp(`-(${prefix}\\d+)-[a-z]{2}\\.html`).exec(href)?.[1] ?? null;
}

/** Đọc nhãn (bỏ chữ của icon .material-icons / .mdi / .fa). */
function labelText($: CheerioAPI, el: Cheerio<AnyNode>): string {
  const c = el.clone();
  c.find('.material-icons, .mdi, .fa, i, em.overview-icon').remove();
  return cleanText(c.text()) ?? '';
}

/** Tách "Nhãn: giá trị" của một <li>, kèm HTML phần giá trị. */
function splitLabeledItem($: CheerioAPI, li: Element): RawOtherInfoItem | null {
  const rawText = $(li).text();
  const text = cleanText(rawText);
  if (!text) return null;
  const m = /^([^:：]{1,60}?)\s*[:：]/.exec(text);
  if (!m) return { label: null, value: text, valueHtml: $(li).html() ?? text };

  // React SSR tách nhãn thành nhiều nút: "Phúc lợi" <!-- --> ":" <!-- --> " " <p>...</p>.
  // Bỏ dần các nút đầu cho tới hết phần "Nhãn:" trong văn bản gốc.
  const prefixLen = rawText.search(/[:：]/) + 1;
  const $li = $(li).clone();
  let consumed = 0;
  for (const node of $li.contents().toArray()) {
    const nodeText = node.type === 'text' ? (node as Text).data : node.type === 'comment' ? '' : $(node).text();
    if (consumed + nodeText.length <= prefixLen) {
      consumed += nodeText.length;
      $(node).remove();
      if (consumed === prefixLen && nodeText.length > 0) break;
      continue;
    }
    if (node.type === 'text') {
      const t = node as Text;
      t.data = t.data.slice(prefixLen - consumed);
    }
    break;
  }
  // Bỏ comment / khoảng trắng còn sót ở đầu.
  for (const node of $li.contents().toArray()) {
    if (node.type === 'comment' || (node.type === 'text' && !(node as Text).data.trim())) $(node).remove();
    else break;
  }
  const valueHtml = ($li.html() ?? '').trim();
  return { label: cleanText(m[1]!), value: cleanText(htmlToText(valueHtml)) ?? '', valueHtml };
}

// ---------------------------------------------------------------------------
// Trang chi tiết tin
// ---------------------------------------------------------------------------

const DISTRICT_RE = /^(quan|huyen|thanh pho|thi xa|tp|tx)\s/;

/**
 * CareerViet đổi nghĩa hai trường địa chỉ trong JSON-LD (giữa 07/12 và 28/12/2026):
 *  - cũ:  addressLocality = tỉnh,       addressRegion = quận/huyện
 *  - mới: addressLocality = quận/huyện (có thể thiếu), addressRegion = tỉnh
 * Nhận cả hai, luôn trả locality = tỉnh, region = quận/huyện.
 */
export function ldAddress(locality: string | null, region: string | null, street: string | null, header: NamedCode[]): RawLdLocation {
  const isHeader = (v: string) => header.some((h) => foldKey(h.name) === foldKey(v));
  const isDistrict = (v: string) => DISTRICT_RE.test(foldKey(v));
  const newFormat =
    !!region && (!locality || (isHeader(region) && !isHeader(locality)) || (isDistrict(locality) && !isDistrict(region)));
  return newFormat ? { locality: region, region: locality, street } : { locality, region, street };
}

export interface ParseContext {
  /** URL đã yêu cầu (từ sitemap). */
  url: string;
  /** URL cuối cùng sau redirect (nếu có). */
  finalUrl?: string;
  crawledAt: string;
}

export function parseJobPage(html: string, ctx: ParseContext): CareerVietJob {
  const $ = cheerio.load(html);
  const ld = readJsonLd($);
  const jp = findType(ld, 'JobPosting');

  // --- ID & URL ------------------------------------------------------------
  const canonical = $('link[rel="canonical"]').attr('href') ?? null;
  const sourceUrl =
    [canonical, ctx.finalUrl, ctx.url].find((u): u is string => !!u && /\/tim-viec-lam\//.test(u) && !!extractJobId(u)) ?? ctx.url;
  const ldId = str(obj(jp?.['identifier'])?.['value']);
  const sourceJobId =
    extractJobId(sourceUrl) ?? extractJobId(ctx.url) ?? (ldId && /^[0-9A-F]{8}$/.test(ldId) ? ldId : null);
  if (!sourceJobId) throw new ParseError(`Không xác định được JOB_ID cho ${ctx.url}`);
  if (!jp && $('h1.title').length === 0) throw new ParseError(`Không phải trang chi tiết tin: ${ctx.url}`);

  // --- Header (banner) -------------------------------------------------------
  const banner = $('section.apply-now-banner').first();
  const scope: Cheerio<AnyNode> = banner.length ? banner : $.root();

  const overview = new Map<string, Cheerio<AnyNode>>();
  scope.find('.job-overview-item').each((_, el) => {
    const key = foldKey(labelText($, $(el).find('.overview-label').first()));
    if (key) overview.set(key, $(el).find('.overview-value').first());
  });
  const ov = (prefix: string): Cheerio<AnyNode> | null => {
    for (const [k, v] of overview) if (k.startsWith(prefix)) return v;
    return null;
  };
  const ovText = (prefix: string) => {
    const el = ov(prefix);
    return el ? cleanText(el.text()) : null;
  };

  // --- Sections ---------------------------------------------------------------
  const sections = new Map<string, Cheerio<AnyNode>>();
  $('section.job-detail-content .detail-row').each((_, el) => {
    const title = $(el).children('.detail-title').first();
    const key = foldKey(labelText($, title));
    if (key && !sections.has(key)) sections.set(key, $(el));
  });
  const section = (...prefixes: string[]): Cheerio<AnyNode> | null => {
    for (const [k, v] of sections) if (prefixes.some((p) => k.startsWith(p))) return v;
    return null;
  };
  const sectionHtml = (row: Cheerio<AnyNode> | null): string | null => {
    if (!row) return null;
    const c = row.clone();
    c.children('.detail-title').remove();
    const h = c.html();
    return h && htmlToText(h) ? h.trim() : null;
  };

  // --- Thông tin khác ---------------------------------------------------------
  const otherRow = section('thong tin khac');
  const otherInfo: RawOtherInfoItem[] = [];
  if (otherRow) {
    let lis = otherRow.find('.content_fck > ul > li');
    if (lis.length === 0) lis = otherRow.find('li');
    lis.each((_, li) => {
      const item = splitLabeledItem($, li);
      if (item) otherInfo.push(item);
    });
  }

  // --- Quyền lợi: mục riêng nếu có; nếu không thì "Phúc lợi:" trong Thông tin khác --
  let benefitsHtml = sectionHtml(section('quyen loi', 'che do dai ngo', 'phuc loi danh cho'));
  let benefitsSource: CareerVietJob['benefitsSource'] = benefitsHtml ? 'section' : null;
  if (!benefitsHtml) {
    const item = otherInfo.find((i) => i.label && /^(phuc loi|quyen loi)\b/.test(foldKey(i.label)));
    if (item && htmlToText(item.valueHtml)) {
      benefitsHtml = item.valueHtml.trim();
      benefitsSource = 'other_info';
    }
  }

  // --- Lương -------------------------------------------------------------------
  let salaryText = stripSalaryLabel(scope.find('.meta-salary').first().text());
  if (!salaryText) {
    const item = otherInfo.find((i) => i.label && /^(muc )?luong\b/.test(foldKey(i.label)));
    salaryText = cleanText(item?.value ?? null);
  }
  const bs = obj(jp?.['baseSalary']);
  const bsVal = obj(bs?.['value']);
  let salaryLd: RawLdSalary | null = null;
  if (bs) {
    const single = num(bsVal?.['value']);
    salaryLd = {
      currency: str(bs['currency']),
      minValue: num(bsVal?.['minValue']) ?? single,
      maxValue: num(bsVal?.['maxValue']) ?? single,
      valueText: single == null ? str(bsVal?.['value']) : null,
      unitText: str(bsVal?.['unitText']),
    };
  }

  // --- Địa điểm ----------------------------------------------------------------
  let locLinks = scope.find('.meta-location-link');
  if (locLinks.length === 0) locLinks = $('.job-desc-main .meta-location-link');
  const headerLocations: NamedCode[] = [];
  locLinks.each((_, a) => {
    const name = cleanText($(a).text());
    if (name) headerLocations.push({ name, code: codeFromHref($(a).attr('href'), 'l') });
  });
  const places: RawPlace[] = [];
  $('.info-place-detail .place-name').each((_, el) => {
    places.push({
      province: cleanText($(el).find('.place').first().text()),
      address: cleanText($(el).children('span').first().text()),
    });
  });
  const ldLocations: RawLdLocation[] = [jp?.['jobLocation']]
    .flat()
    .map((l) => obj(obj(l)?.['address']))
    .filter((a): a is Json => !!a)
    .map((a) => ldAddress(str(a['addressLocality']), str(a['addressRegion']), str(a['streetAddress']), headerLocations));

  // --- Ngành -------------------------------------------------------------------
  const industries: NamedCode[] = [];
  ov('nganh nghe')
    ?.find('a')
    .each((_, a) => {
      const name = cleanText($(a).text());
      if (name) industries.push({ name, code: codeFromHref($(a).attr('href'), 'c') });
    });
  if (industries.length === 0) {
    for (const name of splitList(str(jp?.['industry']))) industries.push({ name, code: null });
  }

  // --- Kinh nghiệm ---------------------------------------------------------------
  const expText = ovText('kinh nghiem');
  const expReq = obj(jp?.['experienceRequirements']);

  // --- Phúc lợi (icon) & tags ------------------------------------------------------
  let benefitTags = uniq(
    $('ul.welfare-list li')
      .map((_, li) => cleanText($(li).text()))
      .get()
      .filter((s): s is string => !!s),
  );
  if (benefitTags.length === 0) benefitTags = splitList(str(jp?.['jobBenefits']));

  const skillsLd = splitList(str(jp?.['skills']));
  let tags = uniq(
    $('.job-tags li')
      .map((_, li) => cleanText($(li).text()))
      .get()
      .filter((s): s is string => !!s),
  );
  if (tags.length === 0) tags = skillsLd;

  // --- Công ty -----------------------------------------------------------------
  const org = obj(jp?.['hiringOrganization']);
  const companyLink = scope.find('a.job-company-name').first();
  const companyUrl = absUrl(str(org?.['url']) ?? companyLink.attr('href'));
  const footer = new Map<string, string | null>();
  $('.company-card-footer .footer-meta-col').each((_, el) => {
    const key = foldKey(labelText($, $(el).find('.meta-label').first()));
    // Giá trị có thể là HTML bị escape ("&lt;p&gt;...") -> đưa về chữ thuần.
    footer.set(key, cleanText(htmlToText($(el).find('.meta-value').first().text())));
  });

  const ogDesc = $('meta[property="og:description"]').attr('content') ?? '';
  const edu = obj(jp?.['educationRequirements']);

  return {
    sourceJobId,
    sourceUrl,
    crawledAt: ctx.crawledAt,

    title: str(jp?.['title']) ?? cleanText($('h1.title').first().text()),
    company: {
      sourceCompanyId: extractCompanyId(companyUrl) ?? extractCompanyId(companyLink.attr('href')),
      url: companyUrl,
      name: str(org?.['name']) ?? cleanText(companyLink.text()),
      logoUrl:
        imageUrl(org?.['logo']) ??
        cleanText($('meta[property="og:image"]').attr('content')) ??
        decodeNextImage(scope.find('img.company-logo-img').attr('src')),
      website: firstStr(org?.['sameAs']) ?? footer.get('website') ?? null,
      size: footer.get('quy mo cong ty') ?? null,
      // "Loại hình hoạt động" trên trang tin thường là lĩnh vực / "--", không khớp với trang công ty
      // (vd "Ngành tiêu dùng nhanh." vs "100% vốn nước ngoài") -> chỉ lấy từ trang công ty (--with-companies).
      type: null,
      descriptionHtml: str(org?.['description']) ?? cleanText($('.company-desc-text').first().html()),
      address: null,
    },

    salaryText,
    salaryLd,

    headerLocations,
    places,
    ldLocations,

    jobType: ovText('hinh thuc'),
    employmentTypeLd: [jp?.['employmentType']]
      .flat()
      .map((v) => str(v)?.replace(/^["']+|["']+$/g, '') ?? null)
      .filter((v): v is string => !!v),
    experienceText: expText && !/\bnull\b/i.test(expText) ? expText : null,
    experienceLdMonths: num(expReq?.['monthsOfExperience']),
    level: ovText('cap bac'),
    industries,

    updatedDateText: ovText('ngay cap nhat'),
    deadlineText: ovText('het han'),
    datePostedLd: str(jp?.['datePosted']),
    validThroughLd: str(jp?.['validThrough']),

    descriptionHtml: sectionHtml(section('mo ta')),
    descriptionLdHtml: str(jp?.['description']),
    requirementsHtml: sectionHtml(section('yeu cau')),
    benefitsHtml,
    benefitsSource,
    pageTemplate: overview.size > 0 ? 'standard' : 'custom',
    benefitTags,
    otherInfo,
    tags,

    skillsLd,
    workHoursLd: str(jp?.['workHours']),
    educationLd: edu ? { category: str(edu['credentialCategory']), name: str(edu['alternateName']) } : null,
    isUrgent: scope.find('.status-tags-row .status-urgent').length > 0,
    isPremium: scope.find('.status-tags-row .status-premium').length > 0,
    expiredMarker: foldKey(ogDesc).includes('da het han ung tuyen'),
  };
}

// ---------------------------------------------------------------------------
// Trang công ty (tùy chọn, --with-companies)
// ---------------------------------------------------------------------------

/** JSON-LD của trang công ty cắt mô tả ở khoảng 500 ký tự và thêm "..."; phần hiển thị trên trang thì đầy đủ. */
function longerText(a: string | null, b: string | null): string | null {
  return htmlToText(a).length >= htmlToText(b).length ? (a ?? b) : b;
}

export function parseCompanyPage(html: string, url: string): CareerVietCompanyPage {
  const $ = cheerio.load(html);
  const ld = readJsonLd($);
  const org = findType(ld, 'Organization');
  const content = $('.info .content').first();

  const labeled = new Map<string, string>();
  content.find('ul > li').each((_, li) => {
    const item = splitLabeledItem($, li);
    if (item?.label) labeled.set(foldKey(item.label), item.value);
  });

  let address: string | null = null;
  const addr = obj(org?.['address']);
  if (addr) {
    const parts = [str(addr['streetAddress']), str(addr['addressLocality']), str(addr['addressRegion'])].filter(
      (p): p is string => !!p,
    );
    address = cleanText(uniq(parts).join(', '));
  }
  if (!address) {
    const label = content.children('strong').filter((_, s) => foldKey($(s).text()).startsWith('dia diem'));
    address = cleanText(label.first().next('p').text());
  }

  const pageUrl = absUrl(str(org?.['url'])) ?? url;
  return {
    sourceCompanyId: extractCompanyId(pageUrl) ?? extractCompanyId(url),
    url: pageUrl,
    name: str(org?.['name']) ?? cleanText(content.find('h1.name').first().text()),
    address,
    logoUrl: imageUrl(org?.['logo']),
    website: firstStr(org?.['sameAs']) ?? cleanText(labeled.get('website')),
    size: cleanText(labeled.get('quy mo cong ty')),
    type: cleanText(labeled.get('loai hinh hoat dong')),
    descriptionHtml: longerText(cleanText($('.box-text .main-text').first().html()), str(org?.['description'])),
  };
}
