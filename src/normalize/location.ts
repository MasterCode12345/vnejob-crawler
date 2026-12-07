import type { NamedCode, RawLdLocation, RawPlace, StagingLocation } from '../careerviet/types.js';
import { cleanText, foldKey } from './text.js';

/** Khóa so khớp tên tỉnh: bỏ dấu + bỏ tiền tố "Tỉnh", "TP.", "Thành phố". */
export function provinceKey(name: string): string {
  return foldKey(name).replace(/^(tinh|thanh pho|tp)\s+/, '');
}

/**
 * Gộp địa điểm từ 3 nguồn trên trang:
 *  - header (.meta-location-link): tên tỉnh + mã CareerViet (l63) — danh sách tỉnh chuẩn của tin
 *  - places (mục "Địa điểm làm việc"): tỉnh + địa chỉ cụ thể
 *  - ldLocations (JSON-LD jobLocation): tỉnh (locality) + khu vực (region) + địa chỉ (street)
 * Giữ nguyên tên tỉnh GỐC của CareerViet (63 tỉnh cũ), không đổi sang tỉnh mới.
 */
export function mergeLocations(header: NamedCode[], places: RawPlace[], ld: RawLdLocation[]): StagingLocation[] {
  const headerByKey = new Map<string, NamedCode>();
  for (const h of header) headerByKey.set(provinceKey(h.name), h);

  const ldPool = ld
    .map((l) => ({ locality: cleanText(l.locality), region: cleanText(l.region), street: cleanText(l.street), used: false }))
    .filter((l) => l.locality);

  const notSameAs = (value: string | null, province: string) =>
    value && provinceKey(value) !== provinceKey(province) ? value : null;

  const takeLd = (province: string, address: string | null) => {
    const key = provinceKey(province);
    const candidates = ldPool.filter((l) => !l.used && provinceKey(l.locality!) === key);
    const exact = address ? candidates.find((l) => l.street && foldKey(l.street) === foldKey(address)) : undefined;
    const pick = exact ?? candidates[0];
    if (pick) pick.used = true;
    return pick;
  };

  const out: StagingLocation[] = [];
  const build = (provinceRaw: string, addressRaw: string | null): StagingLocation => {
    const h = headerByKey.get(provinceKey(provinceRaw));
    const province = h?.name ?? provinceRaw;
    const ldMatch = takeLd(province, addressRaw);
    return {
      province,
      province_code: h?.code ?? null,
      area: notSameAs(ldMatch?.region ?? null, province),
      address: notSameAs(addressRaw, province) ?? notSameAs(ldMatch?.street ?? null, province),
    };
  };

  const cleanPlaces = places
    .map((p) => ({ province: cleanText(p.province), address: cleanText(p.address) }))
    .filter((p): p is { province: string; address: string | null } => !!p.province);

  if (cleanPlaces.length > 0) {
    for (const p of cleanPlaces) out.push(build(p.province, p.address));
  } else {
    for (const l of ldPool.filter((x) => !x.used)) {
      if (l.used) continue;
      const h = headerByKey.get(provinceKey(l.locality!));
      const province = h?.name ?? l.locality!;
      l.used = true;
      out.push({
        province,
        province_code: h?.code ?? null,
        area: notSameAs(l.region, province),
        address: notSameAs(l.street, province),
      });
    }
  }

  // Bảo đảm mọi tỉnh ở header đều có mặt.
  const present = new Set(out.map((o) => provinceKey(o.province)));
  for (const h of header) {
    const key = provinceKey(h.name);
    if (!present.has(key)) {
      out.push({ province: h.name, province_code: h.code, area: null, address: null });
      present.add(key);
    }
  }

  // Sắp theo thứ tự header, bỏ trùng.
  const order = header.map((h) => provinceKey(h.name));
  const rank = (loc: StagingLocation) => {
    const i = order.indexOf(provinceKey(loc.province));
    return i === -1 ? order.length : i;
  };
  const seen = new Set<string>();
  return out
    .map((loc, i) => ({ loc, i }))
    .sort((a, b) => rank(a.loc) - rank(b.loc) || a.i - b.i)
    .map(({ loc }) => loc)
    .filter((loc) => {
      const k = JSON.stringify([provinceKey(loc.province), loc.area, loc.address]);
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    });
}
