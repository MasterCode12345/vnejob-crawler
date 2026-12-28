import type { RawLdSalary } from '../careerviet/types.js';
import { stripDiacritics } from './text.js';

export interface SalaryResult {
  /** Theo THÁNG, đơn vị tiền tệ gốc (VND đầy đủ, không phải "triệu"). */
  min: number | null;
  max: number | null;
  currency: string | null;
  negotiable: boolean;
}

const EMPTY: SalaryResult = { min: null, max: null, currency: null, negotiable: false };

const NEGOTIABLE_RE = /(canh tranh|thoa thuan|thuong luong|negotiable|competitive|theo nang luc)/;
const LOWER_BOUND_RE = /(tren|tu|hon|toi thieu|it nhat|from|over|above|at least|min|>)\s*$/;
const UPPER_BOUND_RE = /(len den|len toi|toi da|duoi|den|toi|up to|under|below|max|<)\s*$/;

const UNIT_MULTIPLIER: Record<string, number> = {
  trieu: 1e6,
  tr: 1e6,
  million: 1e6,
  m: 1e6,
  k: 1e3,
  nghin: 1e3,
  ngan: 1e3,
  ty: 1e9,
  billion: 1e9,
};

/**
 * Đọc một số dạng "3.500.000", "1,500", "1,5", "15", "2.5".
 * Nhóm 3 chữ số ngăn bằng . hoặc , được hiểu là phân tách hàng nghìn.
 */
export function parseNumberToken(token: string): number | null {
  const t = token.trim();
  if (/^\d{1,3}([.,]\d{3})+$/.test(t)) return Number(t.replace(/[.,]/g, ''));
  const n = Number(t.replace(',', '.'));
  return Number.isFinite(n) ? n : null;
}

interface Token {
  value: number;
  unit: string | null;
  /** Chữ đứng trước số (để nhận "Trên", "Lên đến"...). */
  before: string;
}

function detectCurrency(f: string): string | null {
  if (/\busd\b|\$|\bdo la\b|\bdollar/.test(f)) return 'USD';
  // f đã bỏ dấu: "vnđ" -> "vnd", "15.000.000đ" -> "15.000.000d"
  if (/\bvnd\b|\bdong\b|\d\s?d\b|\btrieu\b|\btr\b/.test(f)) return 'VND';
  if (/\beur\b|€/.test(f)) return 'EUR';
  if (/\bjpy\b|\byen\b|¥/.test(f)) return 'JPY';
  return null;
}

/**
 * Chuỗi lương -> { min, max, currency, negotiable } theo tháng.
 * Không đoán: không đọc được thì để null.
 */
export function parseSalaryText(text: string | null | undefined): SalaryResult {
  if (!text) return { ...EMPTY };
  const raw = text.replace(/^\s*(muc\s+)?(lương|luong|salary)\s*:?\s*/i, '');
  const f = stripDiacritics(raw).toLowerCase().replace(/\s+/g, ' ').trim();
  if (!f) return { ...EMPTY };

  const tokens: Token[] = [];
  const re = /(\d+(?:[.,]\d+)*)(?:\s*(trieu|million|nghin|ngan|billion|tr|ty|k|m)(?![a-z]))?/g;
  let m: RegExpExecArray | null;
  let last = 0;
  while ((m = re.exec(f))) {
    const value = parseNumberToken(m[1]!);
    if (value == null) continue;
    tokens.push({ value, unit: m[2] ?? null, before: f.slice(last, m.index) });
    last = m.index + m[0].length;
  }

  const currency = detectCurrency(f);
  if (tokens.length === 0) {
    return { min: null, max: null, currency: null, negotiable: NEGOTIABLE_RE.test(f) };
  }

  // Lương theo giờ/ngày/tuần: không quy đổi được sang tháng một cách chắc chắn -> không đoán.
  if (/(\/|moi|per)\s*(gio|hour|ngay|day|tuan|week)\b/.test(f)) {
    return { min: null, max: null, currency, negotiable: false };
  }
  const yearly = /(\/|moi|per)\s*(nam|year)\b|\bhang nam\b|\bannual/.test(f);

  // Đơn vị áp cho cả khoảng: "15 - 20 Triệu" -> cả 15 và 20 đều là triệu.
  const trailingUnit = [...tokens].reverse().find((t) => t.unit)?.unit ?? null;
  const values = tokens.map((t) => t.value * (UNIT_MULTIPLIER[t.unit ?? trailingUnit ?? ''] ?? 1));
  const scale = (v: number | null) => (v == null ? null : Math.round(yearly ? v / 12 : v));
  const cur = currency ?? (trailingUnit && UNIT_MULTIPLIER[trailingUnit] === 1e6 ? 'VND' : null);

  if (values.length >= 2) {
    const [a, b] = [values[0]!, values[1]!];
    return { min: scale(Math.min(a, b)), max: scale(Math.max(a, b)), currency: cur, negotiable: false };
  }
  const v = values[0]!;
  const before = tokens[0]!.before.trim();
  if (UPPER_BOUND_RE.test(before)) return { min: null, max: scale(v), currency: cur, negotiable: false };
  if (LOWER_BOUND_RE.test(before)) return { min: scale(v), max: null, currency: cur, negotiable: false };
  return { min: scale(v), max: scale(v), currency: cur, negotiable: false };
}

/**
 * Kết hợp JSON-LD baseSalary (ưu tiên khi có đủ min+max theo tháng) với chuỗi hiển thị.
 * Chuỗi chỉ có một cận ("Trên 15 Triệu", "Lên đến 20 Triệu") thì theo chuỗi: JSON-LD ghi min = max cho các tin này.
 */
export function normalizeSalary(text: string | null, ld: RawLdSalary | null): SalaryResult {
  const fromText = parseSalaryText(text);
  const textHasAmount = fromText.min != null || fromText.max != null;

  if (ld) {
    const unit = (ld.unitText ?? 'MONTH').toUpperCase();
    const ldMin = ld.minValue != null && ld.minValue > 0 ? ld.minValue : null;
    const ldMax = ld.maxValue != null && ld.maxValue > 0 ? ld.maxValue : null;
    const ldCurrency = ld.currency ? ld.currency.toUpperCase() : null;
    if (textHasAmount && (fromText.min == null || fromText.max == null)) {
      return { ...fromText, currency: fromText.currency ?? ldCurrency };
    }
    if (unit === 'MONTH' && ldMin != null && ldMax != null) {
      return { min: Math.min(ldMin, ldMax), max: Math.max(ldMin, ldMax), currency: ldCurrency ?? fromText.currency, negotiable: false };
    }
    if (!textHasAmount && unit === 'MONTH' && (ldMin != null || ldMax != null)) {
      return { min: ldMin, max: ldMax, currency: ldCurrency ?? fromText.currency, negotiable: false };
    }
    if (!textHasAmount && !fromText.negotiable && ld.valueText) {
      const fromLdText = parseSalaryText(ld.valueText);
      if (fromLdText.negotiable) return fromLdText;
    }
  }
  return fromText;
}
