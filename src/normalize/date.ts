/**
 * Xử lý ngày giờ theo múi giờ Asia/Ho_Chi_Minh (UTC+7, không có giờ mùa hè).
 *
 * Lưu ý về CareerViet: JSON-LD (datePosted, validThrough) và lastmod trong sitemap gắn hậu tố "Z"
 * nhưng giá trị thực chất là GIỜ VIỆT NAM (vd validThrough "2026-12-26T23:59:00Z" = 23:59 ngày 26/12 giờ VN).
 * Vì vậy dùng parseVnWallClock() cho các giá trị này.
 */

export const VN_TZ = 'Asia/Ho_Chi_Minh';
const VN_OFFSET = '+07:00';

function isValidYmd(y: number, m: number, d: number): boolean {
  if (m < 1 || m > 12 || d < 1 || y < 1900 || y > 2200) return false;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

const pad = (n: number) => String(n).padStart(2, '0');

/** "26/12/2026", "26-12-2026", "26.12.2026", "6/1/2027" -> "2026-12-26". Sai định dạng/ngày không tồn tại -> null. */
export function parseVnDate(text: string | null | undefined): string | null {
  if (!text) return null;
  const m = /(\d{1,2})\s*[/\-.]\s*(\d{1,2})\s*[/\-.]\s*(\d{4})/.exec(text);
  if (!m) return null;
  const d = Number(m[1]);
  const mo = Number(m[2]);
  const y = Number(m[3]);
  return isValidYmd(y, mo, d) ? `${y}-${pad(mo)}-${pad(d)}` : null;
}

/** "2026-12-26" -> ISO UTC của 00:00 ngày đó giờ VN ("2026-12-25T17:00:00.000Z"). */
export function vnDateToIso(ymd: string | null | undefined): string | null {
  if (!ymd || !/^\d{4}-\d{2}-\d{2}$/.test(ymd)) return null;
  const [y, m, d] = ymd.split('-').map(Number) as [number, number, number];
  if (!isValidYmd(y, m, d)) return null;
  return new Date(`${ymd}T00:00:00${VN_OFFSET}`).toISOString();
}

/**
 * Đọc chuỗi ngày giờ ISO coi như giờ VN nếu gắn "Z" hoặc không có múi giờ.
 * Nếu có offset khác "Z" (vd "+08:00") thì tôn trọng offset đó.
 * Chỉ có ngày ("2026-12-07") -> 00:00 giờ VN.
 * Trả ISO UTC hoặc null.
 */
export function parseVnWallClock(input: string | null | undefined): string | null {
  if (!input) return null;
  const s = input.trim();
  const dateOnly = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (dateOnly) return vnDateToIso(s);
  const m = /^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2}(?::\d{2}(?:\.\d{1,9})?)?)(Z|[+-]\d{2}:?\d{2})?$/i.exec(s);
  if (!m) return null;
  const [, date, time, tz] = m;
  const offset = !tz || tz.toUpperCase() === 'Z' ? VN_OFFSET : tz.includes(':') ? tz : `${tz.slice(0, 3)}:${tz.slice(3)}`;
  const t = Date.parse(`${date}T${time}${offset}`);
  return Number.isNaN(t) ? null : new Date(t).toISOString();
}

/** Ngày (YYYY-MM-DD) theo giờ VN của một thời điểm. */
export function vnDateOf(instant: string | Date): string {
  const d = typeof instant === 'string' ? new Date(instant) : instant;
  return new Intl.DateTimeFormat('en-CA', { timeZone: VN_TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
}

/** Hôm nay theo giờ VN, dạng YYYY-MM-DD. */
export function todayVn(now: Date = new Date()): string {
  return vnDateOf(now);
}

/** Tham số --since "2026-12-01" -> ISO UTC của 00:00 ngày đó giờ VN. Sai định dạng -> ném lỗi. */
export function parseSinceArg(value: string): string {
  const iso = /^\d{4}-\d{2}-\d{2}$/.test(value) ? vnDateToIso(value) : null;
  if (!iso) throw new Error(`--since phải có dạng YYYY-MM-DD (nhận được "${value}")`);
  return iso;
}

/** Hạn nộp đã qua? (hạn nộp là ngày cuối còn nhận hồ sơ, nên hết hạn khi deadline < hôm nay). */
export function isPastDeadline(deadline: string | null, today: string): boolean {
  return deadline != null && deadline < today;
}
