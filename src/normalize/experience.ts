import { stripDiacritics } from './text.js';
import { parseNumberToken } from './salary.js';

export interface ExperienceResult {
  minYears: number | null;
  maxYears: number | null;
}

const NONE: ExperienceResult = { minYears: null, maxYears: null };
const NOT_REQUIRED_RE = /(khong yeu cau|chua (co|can) kinh nghiem|khong can kinh nghiem|no experience|not required|sinh vien moi ra truong|fresher)/;
const LOWER_RE = /(tren|tu|hon|toi thieu|it nhat|over|more than|at least|from|min|>)\s*$/;
/** "Lên đến N năm" = từ 0 tới N năm (đã chốt 07/12/2026). */
const UP_TO_RE = /(len den|len toi|up to)\s*$/;
const UPPER_RE = /(duoi|toi da|den|under|less than|max|<)\s*$/;

const round1 = (n: number) => Math.round(n * 10) / 10;

/**
 * Chuỗi kinh nghiệm -> số năm.
 *  "Không yêu cầu kinh nghiệm" -> 0..null (không đòi hỏi, KHÔNG phải "tối đa 0 năm") ; "1 - 3 Năm" -> 1..3 ; "Trên 5 năm" -> 5..null ;
 *  "Lên đến 2 năm" -> 0..2 ; "Dưới 1 năm" -> null..1 ; "6 tháng" -> 0.5..0.5 ; "null Năm" -> null..null
 */
export function parseExperience(text: string | null | undefined): ExperienceResult {
  if (!text) return { ...NONE };
  const f = stripDiacritics(text).toLowerCase().replace(/\s+/g, ' ').trim();
  if (!f || /\bnull\b|\bundefined\b/.test(f)) return { ...NONE };
  if (NOT_REQUIRED_RE.test(f)) return { minYears: 0, maxYears: null };

  const re = /(\d+(?:[.,]\d+)?)(?:\s*(nam|year|years|thang|month|months)(?![a-z]))?/g;
  const tokens: Array<{ value: number; unit: string | null; before: string }> = [];
  let m: RegExpExecArray | null;
  let last = 0;
  while ((m = re.exec(f))) {
    const value = parseNumberToken(m[1]!);
    if (value == null) continue;
    tokens.push({ value, unit: m[2] ?? null, before: f.slice(last, m.index) });
    last = m.index + m[0].length;
  }
  if (tokens.length === 0) return { ...NONE };

  const trailingUnit = [...tokens].reverse().find((t) => t.unit)?.unit ?? 'nam';
  const toYears = (t: { value: number; unit: string | null }) =>
    round1(/^(thang|month)/.test(t.unit ?? trailingUnit) ? t.value / 12 : t.value);

  if (tokens.length >= 2) {
    const a = toYears(tokens[0]!);
    const b = toYears(tokens[1]!);
    return { minYears: Math.min(a, b), maxYears: Math.max(a, b) };
  }
  const v = toYears(tokens[0]!);
  const before = tokens[0]!.before.trim();
  if (UP_TO_RE.test(before)) return { minYears: 0, maxYears: v };
  if (UPPER_RE.test(before)) return { minYears: null, maxYears: v };
  if (LOWER_RE.test(before)) return { minYears: v, maxYears: null };
  return { minYears: v, maxYears: v };
}

/**
 * Ưu tiên chuỗi hiển thị trên trang (.job-overview-item "Kinh nghiệm").
 * Chỉ khi không có mới dùng JSON-LD monthsOfExperience (chỉ là mức tối thiểu).
 */
export function normalizeExperience(text: string | null, ldMonths: number | null): ExperienceResult {
  const fromText = parseExperience(text);
  if (fromText.minYears != null || fromText.maxYears != null) return fromText;
  if (ldMonths != null && Number.isFinite(ldMonths) && ldMonths >= 0) {
    return { minYears: round1(ldMonths / 12), maxYears: null };
  }
  return fromText;
}
