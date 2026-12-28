import { provinceKey } from '../../normalize/location.js';
import data from './provinces.json' with { type: 'json' };

export interface ProvinceEntry {
  code: string;
  old: string;
  new: string;
  aliases?: string[];
}

export const PROVINCES: readonly ProvinceEntry[] = data.provinces;

const byName = new Map<string, ProvinceEntry>();
const byCode = new Map<string, ProvinceEntry>();
for (const p of PROVINCES) {
  byCode.set(p.code, p);
  for (const n of [p.old, ...(p.aliases ?? [])]) byName.set(provinceKey(n), p);
}

export interface ResolvedProvince {
  name: string;
  /** Tên và mã CareerViet chỉ tới hai tỉnh cũ khác nhau (trang nguồn gắn nhầm mã). */
  codeMismatch: boolean;
}

/** Tỉnh cũ của CareerViet -> tỉnh/thành sau sáp nhập. Tra theo TÊN trước, mã chỉ để dự phòng. */
export function resolveProvince(name: string | null, code: string | null = null): ResolvedProvince | null {
  const n = name ? byName.get(provinceKey(name)) : undefined;
  const c = code ? byCode.get(code) : undefined;
  const hit = n ?? c;
  return hit ? { name: hit.new, codeMismatch: !!n && !!c && n !== c } : null;
}

/** Tỉnh của công ty: chỉ nhận khi phần CUỐI của địa chỉ đúng là tên tỉnh; không đoán từ tên đường/quận. */
export function provinceFromAddress(address: string | null): string {
  if (!address) return '';
  const parts = address
    .split(/[,;–|]|\s-\s/)
    .map((s) => s.replace(/[.\s]+$/, '').trim())
    .filter(Boolean);
  while (parts.length && /^(việt\s?nam|viet\s?nam|vn)$/i.test(parts.at(-1)!)) parts.pop();
  const last = parts.at(-1);
  if (!last) return '';
  const hit = byName.get(provinceKey(last)) ?? byName.get(provinceKey(last.replace(/^t\.\s*/i, '').replace(/\s+(province|city)$/i, '')));
  return hit?.new ?? '';
}
