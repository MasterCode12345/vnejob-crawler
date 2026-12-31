import { foldKey } from '../../normalize/text.js';

/** Tên không dấu, đưa các cách viết tắt loại hình về một dạng ("CTCP ABC" = "Công ty CP ABC" = "Công ty Cổ phần ABC"). */
export function companyNameKey(name: string | null | undefined): string {
  return foldKey(name ?? '')
    .replace(/^ctcp\b/, 'cong ty co phan')
    .replace(/^(cty|c ty)\b/, 'cong ty')
    .replace(/^cong ty cp\b/, 'cong ty co phan')
    .replace(/\btrach nhiem huu han\b/, 'tnhh')
    .replace(/\b(mtv|1 thanh vien|1 tv)\b/, 'mot thanh vien');
}
