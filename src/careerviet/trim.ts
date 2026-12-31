import * as cheerio from 'cheerio';

/**
 * Thu gọn HTML trước khi lưu cache: bỏ script inline (payload Next.js ~92% dung lượng), style, svg...
 * GIỮ LẠI các khối JSON-LD. Parser cho kết quả như nhau trên bản gốc và bản thu gọn (có test).
 */
export function trimHtmlForCache(html: string): string {
  const $ = cheerio.load(html);
  $('script:not([type="application/ld+json"])').remove();
  $('style, noscript, svg, iframe, template, link[rel="preload"], link[rel="stylesheet"], link[as]').remove();
  $('[class*="ListSimilarJobs"], [class*="SimilarJob"]').remove();
  return $.html();
}

/**
 * Bỏ script inline (trừ JSON-LD), style và svg bằng regex, KHÔNG dựng DOM. Dùng trước khi parse để giảm CPU
 * trên Cloudflare Workers (khoảng 92% dung lượng trang là script). Parser cho kết quả như trên bản gốc (có test).
 */
export function stripInlineScripts(html: string): string {
  return html
    .replace(/<script\b(?![^>]*application\/ld\+json)[^>]*>[\s\S]*?<\/script\s*>/gi, '')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style\s*>/gi, '')
    .replace(/<svg\b[^>]*>[\s\S]*?<\/svg\s*>/gi, '');
}
