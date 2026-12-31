import { REDACTED, redactContactNames, type NameContext } from './contact-name.js';
import { foldKey } from './text.js';

/**
 * Lọc thông tin cá nhân: KHÔNG lưu tên người liên hệ, số điện thoại, email.
 * - Mục có nhãn liên hệ (Người liên hệ, Điện thoại, Email, Zalo...) bị bỏ hẳn.
 * - Số điện thoại / email nằm trong văn bản được thay bằng REDACTED.
 * - Mã số thuế doanh nghiệp đứng ngay sau nhãn ("MST: 0312381417") được giữ, dù trông giống SĐT 10 số.
 * - Tên người liên hệ viết tự do được ẩn theo ngữ cảnh (danh xưng cạnh SĐT/email đã ẩn hoặc sau "Liên hệ"), xem contact-name.ts.
 * Lưu ý: tên người không kèm danh xưng và không nằm cạnh nhãn liên hệ thì không nhận diện được.
 */

export { REDACTED };

const EMAIL_RE = /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}/g;
// SĐT Việt Nam: 0xxxxxxxxx (10 số), 02xxxxxxxxx (11 số), +84 / (+84) / 84 kèm dấu cách, chấm, gạch.
const PHONE_RE = /(?<![\d.,])(?:\(?\+84\)?|\b84|\b0)(?:[\s.\-]?\d){8,10}(?![\d])/g;
// Tổng đài 1800/1900: "1800 67 77 58", "1800.1234", "1900 6060", "1900-1234", "1800588822" (4–6 số sau đầu số).
// Không ẩn khi theo sau là đơn vị tiền/số lượng ("1800-2000 USD", "1800 nhân viên").
const HOTLINE_RE =
  /(?<![\d.,])\b1[89]00(?:[\s.\-]?\d){4,6}(?!\d)(?!\s*(?:usd|vnd|vnđ|đồng|đ|\$|triệu|tr\b|nghìn|ngàn|k\b|%|người|nhân viên|lao động))/giu;
/** "18000000", "1900 0000": số tròn (thường là tiền), không phải tổng đài. */
const ROUND_NUMBER_RE = /^1[89]00+$/;
// Số đứng sau nhãn liên hệ, MỌI định dạng (kể cả nước ngoài): "ĐT: 510-661-6793", "Fax: 510-661-2105",
// "Tel: +1 (408) 555-0199". Cho phép tối đa 3 từ giữa nhãn và dấu ":" ("Điện thoại liên hệ: ...").
const LABELED_PHONE_RE =
  /(?<![\p{L}\p{N}])((?:sđt|sdt|đt|tel|phone|fax|điện thoại|dien thoai|hotline|mobile|di động|zalo)(?:\s+\p{L}+){0,3}\s*[:：.]\s*)(\+?\(?\+?\d[\d\s().\-]{5,}\d)/giu;
/** Số tiền / quy mô dạng 2.000.000.000 hoặc 1,000,000 — không phải SĐT. */
const THOUSANDS_RE = /^\d{1,3}(?:([.,])\d{3})(?:\1\d{3})*$/;

/**
 * Nhãn mã số thuế, rồi chỉ có dấu câu / khoảng trắng / thẻ HTML, rồi đúng 10 số hoặc 10 số-3 số.
 * "MST cá nhân: ..." hay "MST: 0909 123 456" không khớp nên vẫn bị ẩn như SĐT.
 */
export const TAX_CODE_RE =
  /((?<![\p{L}\p{N}])(?:mã số thuế|mã số doanh nghiệp|mã số dn|mst|tax code)(?:[\s:：.()\-–]|&nbsp;|<[^<>]*>){0,12})(\d{10}(?:-\d{3})?)(?!-?\d)/giu;
/** Ký tự Unicode không bao giờ dùng trong văn bản (noncharacter): tạm thay chữ số của mã số thuế để các regex SĐT bỏ qua. */
const SHIELD_BASE = 0xfdd0;

/** Che mã số thuế có nhãn trước khi ẩn SĐT. Nhận cả chữ thuần lẫn HTML (nhãn và số có thể nằm ở hai thẻ khác nhau). */
export const shieldTaxCodes = (text: string): string =>
  text.replace(TAX_CODE_RE, (_m, label: string, code: string) => label + code.replace(/\d/g, (d) => String.fromCharCode(SHIELD_BASE + Number(d))));
export const unshieldTaxCodes = (text: string): string =>
  text.replace(/[\ufdd0-\ufdd9]/g, (c) => String(c.charCodeAt(0) - SHIELD_BASE));

const CONTACT_LABEL_RE =
  /^(nguoi lien he|lien he|thong tin lien he|contact|contact person|ho ten|ho va ten|email|e mail|dien thoai|so dien thoai|sdt|dt|di dong|hotline|zalo|skype|facebook)\b/;

export function isContactLabel(label: string | null | undefined): boolean {
  if (!label) return false;
  return CONTACT_LABEL_RE.test(foldKey(label));
}

export interface RedactStats {
  emails: number;
  phones: number;
  /** Tên người liên hệ. */
  names: number;
}

export function createRedactStats(): RedactStats {
  return { emails: 0, phones: 0, names: 0 };
}

/** Thay email, SĐT và tên người liên hệ trong chuỗi bằng REDACTED; giữ mã số thuế có nhãn. */
export function redactPii(text: string, stats?: RedactStats, ctx?: NameContext): string {
  return unshieldTaxCodes(redactShielded(shieldTaxCodes(text), stats, ctx));
}

/** Như redactPii nhưng cho chuỗi đã qua shieldTaxCodes; người gọi tự unshieldTaxCodes kết quả. */
export function redactShielded(text: string, stats?: RedactStats, ctx?: NameContext): string {
  const noNumbers = text
    .replace(EMAIL_RE, () => {
      if (stats) stats.emails++;
      return REDACTED;
    })
    .replace(HOTLINE_RE, (m) => {
      if (ROUND_NUMBER_RE.test(m.replace(/\D/g, ''))) return m;
      if (stats) stats.phones++;
      return REDACTED;
    })
    .replace(PHONE_RE, () => {
      if (stats) stats.phones++;
      return REDACTED;
    })
    .replace(LABELED_PHONE_RE, (m, label: string, num: string) => {
      if (num.replace(/\D/g, '').length < 7 || THOUSANDS_RE.test(num.trim())) return m;
      if (stats) stats.phones++;
      return `${label}${REDACTED}`;
    });
  return redactContactNames(noNumbers, () => stats && stats.names++, ctx);
}

export function redactNullable(text: string | null, stats?: RedactStats): string | null {
  return text == null ? null : redactPii(text, stats);
}
