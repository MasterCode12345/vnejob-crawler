/** Các giá trị giữ chỗ mà trang dùng thay cho "không có". */
const PLACEHOLDERS = new Set(['', '-', '--', '---', 'n/a', 'null', 'undefined', 'đang cập nhật']);

/** Gộp khoảng trắng, trim; trả null nếu rỗng hoặc là giá trị giữ chỗ ("--"). */
export function cleanText(input: string | null | undefined): string | null {
  if (input == null) return null;
  const s = input.replace(/[\s ​]+/g, ' ').trim();
  return PLACEHOLDERS.has(s.toLowerCase()) ? null : s;
}

/** Bỏ dấu tiếng Việt (đ -> d). */
export function stripDiacritics(input: string): string {
  return input
    .normalize('NFD')
    .replace(/\p{M}+/gu, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D');
}

/** Khóa so khớp: chữ thường, bỏ dấu, chỉ giữ chữ/số, gộp khoảng trắng. */
export function foldKey(input: string): string {
  return stripDiacritics(input)
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

/** Tên chuẩn hóa để so khớp công ty (giữ nguyên nghĩa, chỉ đổi dạng chữ). */
export function normalizeName(input: string): string {
  return foldKey(input);
}

/** Tách danh sách "a, b, c" -> ['a','b','c'] (bỏ phần rỗng, bỏ trùng). */
export function splitList(input: string | null | undefined, sep: RegExp = /\s*,\s*/): string[] {
  if (!input) return [];
  return uniq(input.split(sep).map((s) => cleanText(s)).filter((s): s is string => !!s));
}

export function uniq<T>(items: readonly T[]): T[] {
  return [...new Set(items)];
}
