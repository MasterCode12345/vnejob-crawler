/**
 * Bổ sung lĩnh vực và mã số thuế cho công ty từ dữ liệu CareerViet đã tải, không tốn thêm request.
 * Thà để trống còn hơn điền nhầm. Năm thành lập không điền: hay là năm của tập đoàn mẹ.
 * Kết quả khảo sát các nguồn khác: docs/khao-sat-bo-sung-mst.md.
 */
import type { StagingCompany } from '../../careerviet/types.js';
import { htmlToText } from '../../normalize/html.js';
import { TAX_CODE_RE } from '../../normalize/pii.js';
import { foldKey } from '../../normalize/text.js';
import { companyNameKey } from './company-name.js';
import { VALUE_MAPS } from './constants.js';

/** Công ty chỉ có một tin thường mang ngành của vị trí đang tuyển, không phải ngành của công ty. */
const MIN_JOBS_FOR_INDUSTRY = 2;
/** Ngành chỉ nói về vị trí đang tuyển (công ty nào cũng có kế toán, nhân sự...): không tính khi đếm. Sửa ở value-maps.json. */
const FUNCTION_ONLY = new Set(VALUE_MAPS.functionOnlyIndustries.map(foldKey));

/**
 * Ngành xuất hiện trong nhiều tin nhất, phải có trong ít nhất 2 tin và nhiều hơn hẳn ngành thứ hai; không thì ''.
 * Không tính các ngành chỉ nói về vị trí (functionOnlyIndustries). Mỗi phần tử là danh sách ngành của một tin.
 */
export function topIndustry(jobs: ReadonlyArray<readonly string[]>): string {
  const count = new Map<string, number>();
  for (const industries of jobs) for (const i of new Set(industries)) if (i.trim() && !FUNCTION_ONLY.has(foldKey(i))) count.set(i, (count.get(i) ?? 0) + 1);
  const [first, second] = [...count].sort((a, b) => b[1] - a[1]);
  return first && first[1] >= MIN_JOBS_FOR_INDUSTRY && first[1] !== second?.[1] ? first[0] : '';
}

const STAFFING_KEYWORDS = VALUE_MAPS.staffingKeywords.map((label) => ({ label, key: ` ${foldKey(label)} ` }));

/**
 * Từ khóa cho thấy công ty tuyển dụng hộ / cung ứng nhân sự (value-maps.json), hoặc null. Tin của họ là tuyển cho
 * khách hàng nên không nói lên lĩnh vực của họ. So khớp trọn từ, không phân biệt hoa thường và dấu.
 */
export function staffingKeyword(name: string): string | null {
  const key = ` ${foldKey(name)} `;
  return STAFFING_KEYWORDS.find((k) => key.includes(k.key))?.label ?? null;
}

/** Lĩnh vực được điền cho công ty, hoặc ''. */
export const companyIndustry = (name: string, jobs: ReadonlyArray<readonly string[]>): string => (staffingKeyword(name) ? '' : topIndustry(jobs));

/** Chữ số thứ 10 của mã số thuế doanh nghiệp là số kiểm tra tính từ 9 số đầu. */
export function isValidTaxCode(code: string): boolean {
  if (!/^\d{10}(-\d{3})?$/.test(code)) return false;
  const sum = [31, 29, 23, 19, 17, 13, 7, 5, 3].reduce((s, w, i) => s + w * Number(code[i]), 0);
  return 10 - (sum % 11) === Number(code[9]);
}

const ACCEPTED_LABEL_RE = /^(mã số thuế|mst|mã số doanh nghiệp)/iu;
const LEGAL_NAME_RE = /(?<![\p{L}\p{N}])(?:(?:công ty|cty)\s+(?:tnhh|trách nhiệm hữu hạn|cổ phần|cp|mtv|một thành viên|liên doanh|hợp danh)|ctcp|tập đoàn|tổng công ty|ngân hàng)(?![\p{L}\p{N}])/giu;

/**
 * Mã số thuế công ty tự ghi trong phần giới thiệu, hoặc '' nếu không chắc chắn:
 *  - cả bài chỉ có đúng một mã khác nhau, hợp lệ, đứng ngay sau nhãn "Mã số thuế" / "MST" / "Mã số doanh nghiệp";
 *  - tên pháp lý gần nhất đứng trước mã (nếu có) là tên công ty này, không phải công ty mẹ hay đối tác;
 *  - loại hình không phải "Cá nhân" (có thể là mã số thuế cá nhân).
 */
export function taxCodeFromIntro(c: Pick<StagingCompany, 'name' | 'company_type' | 'description_html'>): string {
  if (/cá nhân/iu.test(c.company_type?.normalize('NFC') ?? '')) return '';
  const text = htmlToText(c.description_html).normalize('NFC');
  const found = [...text.matchAll(TAX_CODE_RE)];
  const code = found[0]?.[2] ?? '';
  if (!isValidTaxCode(code) || found.some((m) => m[2] !== code)) return '';
  const own = companyNameKey(c.name);
  const sure = found.every((m) => {
    if (!ACCEPTED_LABEL_RE.test(m[1]!)) return false;
    const before = text.slice(0, m.index);
    const mentions = [...before.matchAll(LEGAL_NAME_RE)].map((x) => x.index);
    const mine = mentions.findLast((i) => `${companyNameKey(before.slice(i))} `.startsWith(`${own} `));
    if (mine === undefined) return mentions.length === 0;
    // "Công ty Cổ phần Tập đoàn X": chữ "Tập đoàn" nằm trong chính tên này, không phải tên khác.
    return mentions.every((i) => i <= mine || companyNameKey(before.slice(mine, i)).length < own.length);
  });
  return sure ? code : '';
}
