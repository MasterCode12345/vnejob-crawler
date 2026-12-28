import { stripDiacritics } from './text.js';

export const REDACTED = '[đã ẩn]';

/**
 * Ẩn TÊN người liên hệ viết tự do trong văn bản. Chỉ ẩn khi có danh xưng (Mr, Ms, Mrs, Anh, Chị...) + tên viết hoa VÀ:
 *  - đứng cạnh SĐT/email đã ẩn ("Ms. Vân: [đã ẩn]", "[đã ẩn] (chị Lan)"), hoặc
 *  - đứng sau chữ "Liên hệ" / "gặp" / "Contact" trong cùng câu.
 * Ngoài ra: "Liên hệ: Nguyễn Văn A - [đã ẩn]" (không có danh xưng nhưng là họ tên Việt Nam nằm giữa nhãn và SĐT).
 * Giữ lại danh xưng, chỉ thay phần tên. Tên người trong bài giới thiệu công ty (nhà sáng lập...) không bị đụng tới.
 *
 * Gọi SAU khi đã ẩn SĐT/email. Chạy lại trên kết quả cho ra đúng kết quả đó.
 */

const WORD = String.raw`\p{Lu}[\p{L}\p{M}]*`;
const LATIN_TITLE = String.raw`(?:[Mm][Rr][Ss]?|[Mm][Ss]|M[RS]S?|[Mm]iss|MISS)(?:\s*\/\s*[Mm][Rr]?[Ss])?`;
const VN_TITLE = String.raw`(?:[Aa]nh|ANH|[Cc]hị|CHỊ|[Ôô]ng|ÔNG|[Bb]à|BÀ|[Cc]ô|CÔ|[Cc]hú|CHÚ|[Tt]hầy|THẦY)`;
const TITLE_NAME_RE = new RegExp(
  String.raw`(?<![\p{L}\p{N}])((${LATIN_TITLE})|(${VN_TITLE})(?:\s*\/\s*${VN_TITLE})?)(\s*[.:]\s*|\s+)(${WORD}(?:\s+${WORD}){0,4})`,
  'gu',
);

const SURNAMES =
  'Nguyễn|Trần|Lê|Phạm|Hoàng|Huỳnh|Phan|Vũ|Võ|Đặng|Bùi|Đỗ|Hồ|Ngô|Dương|Lý|Đinh|Đoàn|Trịnh|Trương|Lâm|Mai|Đào|Cao|Hà|Tạ|Lương|Lưu|Tô|Châu|Thái|Tăng|Kiều|Quách';
const R = REDACTED.replace(/[[\]]/g, '\\$&');
/** "Liên hệ: Nguyễn Văn A - [đã ẩn]" */
const LABELED_FULL_NAME_RE = new RegExp(
  String.raw`((?:[Ll]iên hệ|LIÊN HỆ|[Nn]gười liên hệ|[Cc]ontact(?: person)?|[Gg]ặp)\s*[:：\-–]?\s*)((?:${SURNAMES})(?:\s+${WORD}){1,4})(?=[\s.,:;()\-–—\/]*(?:(?:SĐT|SDT|ĐT|Tel|Phone|Zalo|Email|[Đđ]iện thoại)[\s.:]*)?${R})`,
  'gu',
);

const CONTACT_WORDS = String.raw`sđt|sdt|đt|số|đtdđ|tel|phone|mobile|zalo|e-?mail|mail|hotline|điện thoại|di động|liên hệ|qua|theo|call`;
/** Phần sau tên: chỉ có dấu câu, ghi chú ngắn trong ngoặc và nhãn SĐT/email trước khi gặp [đã ẩn]. */
const THEN_REDACTED_RE = new RegExp(
  String.raw`^[\s.,:;()\-–—\/|]*(?:\([^()\[\]]{0,40}\)[\s.,:;\-–—\/|]*)?(?:(?:${CONTACT_WORDS})[\s.:()\-–—\/]*){0,4}${R}`,
  'iu',
);
/** Phần trước danh xưng: [đã ẩn] rồi chỉ có dấu câu / "gặp". */
const AFTER_REDACTED_RE = new RegExp(String.raw`${R}[\s.,:;()\-–—\/|]*(?:(?:gặp|liên hệ)\s*)?$`, 'iu');
/** "Liên hệ ... " trong cùng câu (tối đa 80 ký tự); "gặp"/"Contact" phải đứng sát. */
const AFTER_CONTACT_RE = /(?:(?:liên hệ|liên lạc)[^.!?;]{0,80}|(?<![\p{L}\p{N}])(?:gặp|contact|contact person|attn|người nhận(?: hồ sơ)?)\s*[:\-–]?\s*)$/iu;

/** Từ viết hoa không phải tên người (so khớp không dấu, chữ thường). */
const LABEL_TOKENS = new Set(['sdt', 'dt', 'tel', 'phone', 'mobile', 'zalo', 'email', 'mail', 'hotline', 'hr', 'fax', 'call', 'lien', 'dien', 'so', 'phong', 'bo']);
/** Từ đầu tiên sau danh xưng cho biết đây KHÔNG phải tên người. */
const LATIN_NOT_NAME =
  /^(office|word|excel|power|powerpoint|project|teams|access|sql|azure|windows|outlook|visio|dynamics|sharepoint|copilot)$/;
const PLACE_AFTER_TITLE: Record<string, RegExp> = {
  ba: /^(ria|na|trung|trieu|diem|chieu|hom|huyen|den|ba|queo)$/,
  ong: /^(lanh|ich|ba|ta)$/,
  co: /^(to|bac|giang|be)$/,
  chi: /^(em|lang)$/,
  anh: /^(chi|em)$/,
};
/** "Anh Văn", "Anh Ngữ" (môn tiếng Anh) viết hoa chữ Anh. */
const ENGLISH_SUBJECT = /^(van|ngu)$/;
/** Tên nước hay đi cùng "Anh" trong danh sách thị trường/ngôn ngữ. */
const COUNTRY = /^(phap|my|quoc|hoa|nhat|trung|duc|uc|viet)$/;
/** Ngay trước danh xưng tiếng Việt mà có các từ này thì đó là tiếng Anh, tên đường, địa danh... */
const NOT_TITLE_BEFORE = /(?:tiếng|nước|vương quốc|đường|phố|cầu|chợ|phường|quận|xã|ấp|kdc|hai|\d[\p{L}\/]*)\s*$/iu;
/** Tên công ty/cửa hàng/trường chứa "Anh", "Bà"...: "Công ty TNHH Thương mại Anh Minh". */
const ORG_BEFORE = /(?:công ty|cty|tnhh|cổ phần|tập đoàn|cửa hàng|nhà hàng|khách sạn|trường|trung tâm|doanh nghiệp|dntn|shop|salon|spa)(?![\p{L}])[^:,;.()\-–—\[\]|]{0,60}$/iu;
/** Từ viết hoa đứng ngay trước mà vẫn có thể là danh xưng: "Liên Hệ Chị Lan", "Phòng Nhân Sự Chị Lan". */
const CAPITAL_OK_BEFORE = /(?:hệ|gặp|sự|dụng|trách|viên|phòng|trưởng|sđt|đt|zalo|hr|email)$/iu;
const CAPITAL_WORD_BEFORE = /(\p{Lu}[\p{L}\p{M}]*)\s+$/u;

const key = (s: string) => stripDiacritics(s).toLowerCase();

function isPersonTitle(title: string, latin: boolean, name: string, before: string, adjacent: boolean): boolean {
  const first = key(name.split(/\s+/)[0]!);
  if (latin) return !LATIN_NOT_NAME.test(first);
  const t = key(title.split(/\s*\//)[0]!);
  if (PLACE_AFTER_TITLE[t]?.test(first)) return false;
  // "anh Văn 0909..." (chữ anh viết thường) là người; "Anh Văn", "ANH VĂN" là môn học.
  if (t === 'anh' && ENGLISH_SUBJECT.test(first) && title[0] === 'A') return false;
  if (t === 'anh' && COUNTRY.test(first) && !adjacent) return false;
  if (NOT_TITLE_BEFORE.test(before) || ORG_BEFORE.test(before)) return false;
  const cap = CAPITAL_WORD_BEFORE.exec(before);
  return !cap || CAPITAL_OK_BEFORE.test(cap[1]!);
}

/** Bỏ các từ ở cuối không thuộc tên ("Vân SĐT" -> "Vân"). */
function trimName(name: string): string {
  const parts = name.split(/(\s+)/);
  for (let i = 0; i < parts.length; i += 2) if (LABEL_TOKENS.has(key(parts[i]!))) return parts.slice(0, Math.max(0, i - 1)).join('');
  return name;
}

export interface NameContext {
  /** Đoạn (khối) liền trước kết thúc bằng nhãn liên hệ, hoặc đoạn liền sau bắt đầu bằng SĐT/email đã ẩn. */
  contactBlock?: boolean;
}

export function redactContactNames(text: string, onRedact?: () => void, ctx: NameContext = {}): string {
  const labeled = text.replace(LABELED_FULL_NAME_RE, (_m, label: string) => {
    onRedact?.();
    return `${label}${REDACTED}`;
  });
  return labeled.replace(TITLE_NAME_RE, (...args) => {
    const [m, title, latin, , sep, rawName] = args as [string, string, string | undefined, string | undefined, string, string];
    const offset = args.at(-2) as number;
    const name = trimName(rawName);
    if (!name) return m;
    const before = labeled.slice(0, offset);
    const after = labeled.slice(offset + title.length + sep.length + name.length);
    const adjacent = THEN_REDACTED_RE.test(after) || AFTER_REDACTED_RE.test(before);
    const inContact = AFTER_CONTACT_RE.test(before) || (!!ctx.contactBlock && /^[\s\p{P}\p{S}]*$/u.test(before));
    if (!adjacent && !inContact) return m;
    if (!isPersonTitle(title, latin !== undefined, name, before, adjacent)) return m;
    onRedact?.();
    return `${title}${sep}${REDACTED}${rawName.slice(name.length)}`;
  });
}

/** Đoạn chữ kết thúc bằng nhãn liên hệ: "LIÊN HỆ:", "Thông tin liên hệ". */
export const endsWithContactLabel = (text: string): boolean => /(?:liên hệ|liên lạc|contact(?: person)?|người nhận(?: hồ sơ)?)\s*[:：\-–]?\s*$/iu.test(text);
export const startsWithRedacted = (text: string): boolean => new RegExp(String.raw`^[\s\p{P}]*(?:(?:${CONTACT_WORDS})[\s.:()\-–—\/]*){0,4}${R}`, 'iu').test(text);
