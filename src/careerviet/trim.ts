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
