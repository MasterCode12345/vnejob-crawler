import type { RawOtherInfoItem, StagingOtherInfo } from '../careerviet/types.js';
import { isContactLabel, redactPii, type RedactStats } from './pii.js';
import { cleanText, foldKey } from './text.js';

type KnownKey = 'age' | 'education' | 'gender' | 'probation' | 'work_hours';

const LABEL_MAP: Array<[RegExp, KnownKey | 'headcount' | 'salary']> = [
  [/^(do tuoi|tuoi)\b/, 'age'],
  [/^(bang cap|hoc van|trinh do)\b/, 'education'],
  [/^gioi tinh\b/, 'gender'],
  [/^(so luong|so luong tuyen|so nguoi)\b/, 'headcount'],
  [/^thoi gian thu viec\b/, 'probation'],
  [/^thoi gian lam viec\b/, 'work_hours'],
  [/^(luong|muc luong)\b/, 'salary'],
];

export function classifyLabel(label: string | null): KnownKey | 'headcount' | 'salary' | null {
  if (!label) return null;
  const key = foldKey(label);
  for (const [re, name] of LABEL_MAP) if (re.test(key)) return name;
  return null;
}

/**
 * Mục "Thông tin khác" -> object có khóa chuẩn + danh sách đầy đủ (items).
 * Bỏ hẳn mục liên hệ (tên người, SĐT, email); ẩn SĐT/email lẫn trong giá trị.
 */
export function normalizeOtherInfo(items: RawOtherInfoItem[], stats?: RedactStats): StagingOtherInfo {
  const out: StagingOtherInfo = { items: [] };
  for (const item of items) {
    if (isContactLabel(item.label)) continue;
    const value = cleanText(redactPii(item.value, stats));
    if (!value) continue;
    const label = cleanText(item.label);
    out.items.push({ label, value });
    const kind = classifyLabel(label);
    if (kind === 'headcount') {
      const n = /\d+/.exec(value);
      if (n) out.headcount = Number(n[0]);
    } else if (kind && kind !== 'salary' && out[kind] === undefined) {
      out[kind] = value;
    }
  }
  return out;
}
