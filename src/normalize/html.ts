import * as cheerio from 'cheerio';
import sanitizeHtml from 'sanitize-html';
import { endsWithContactLabel, startsWithRedacted } from './contact-name.js';
import { createRedactStats, redactShielded, shieldTaxCodes, unshieldTaxCodes, type RedactStats } from './pii.js';

/** Chỉ giữ thẻ cơ bản, bỏ toàn bộ thuộc tính. */
export const ALLOWED_TAGS = ['p', 'br', 'ul', 'ol', 'li', 'strong', 'em', 'b', 'i'] as const;

const BLOCK_SELECTOR = 'p, div, ul, ol, li, table, section, article, h1, h2, h3, h4, h5, h6, blockquote, pre';

/**
 * Xử lý <div> trước khi sanitize để không sinh <p> lồng nhau:
 *  - div chứa thẻ khối -> bỏ vỏ (giữ nội dung)
 *  - div "lá" (chỉ có chữ/thẻ inline) -> p
 */
export function flattenDivs(html: string): string {
  if (!/<div[\s>]/i.test(html)) return html;
  const $ = cheerio.load(html, null, false);
  // Duyệt ngược thứ tự tài liệu: con được xử lý trước cha.
  for (const el of $('div').toArray().reverse()) {
    const $el = $(el);
    if ($el.children(BLOCK_SELECTOR).length > 0) $el.replaceWith($el.contents());
    else el.tagName = 'p';
  }
  return $.html();
}

/**
 * Làm sạch HTML mô tả/quyền lợi/yêu cầu:
 *  - chỉ giữ p, br, ul, ol, li, strong, em, b, i (không thuộc tính)
 *  - div bọc ngoài bị bỏ vỏ, div lá / h1..h6 / td / th -> p ; script/style bị xóa cả nội dung
 *  - xóa đoạn rỗng; ẩn SĐT/email
 * Trả null nếu không còn chữ.
 */
export function sanitizeJobHtml(html: string | null | undefined, stats?: RedactStats): string | null {
  if (!html) return null;
  const toP = sanitizeHtml.simpleTransform('p', {});
  let out = sanitizeHtml(flattenDivs(html), {
    allowedTags: [...ALLOWED_TAGS],
    allowedAttributes: {},
    transformTags: { h1: toP, h2: toP, h3: toP, h4: toP, h5: toP, h6: toP, td: toP, th: toP },
    // frame.text đã gồm chữ của các thẻ con -> chỉ xóa thẻ thật sự rỗng
    exclusiveFilter: (frame) =>
      ['p', 'li', 'strong', 'em', 'b', 'i', 'ul', 'ol'].includes(frame.tag) &&
      !frame.text.replace(/[\s\u00a0]|&nbsp;/g, ''),
    // KHÔNG dùng textFilter để ẩn PII: htmlparser2 cắt văn bản tại mỗi entity
    // ("024&nbsp;2220 0282" -> "024" | "\u00a0" | "2220 0282") nên regex không khớp. Ẩn ở bước sau.
  });
  out = out
    .replace(/[\s\u00a0]+/g, ' ')
    .replace(/\s*(<\/?(?:p|ul|ol|li)>|<br \/>)\s*/g, '$1')
    .replace(/(<br \/>){3,}/g, '<br /><br />')
    .replace(/<(p|li)>(<br \/>)+/g, '<$1>')
    .replace(/(<br \/>)+<\/(p|li)>/g, '</$2>')
    .replace(/<p>(<br \/>)*<\/p>/g, '')
    .trim();
  out = redactSanitizedHtml(out, stats);
  return htmlToText(out) ? out : null;
}

const BLOCK_SPLIT_RE = /(<\/?(?:p|ul|ol|li)>|<br \/>)/;
const INLINE_TAG_RE = /<\/?(?:strong|em|b|i)>/g;

/**
 * Ẩn SĐT/email/tên người liên hệ trong HTML đã sanitize (chỉ còn thẻ cho phép, không thuộc tính).
 * Xét từng khối (giữa các thẻ p/ul/ol/li/br):
 *  1. ẩn trong từng đoạn chữ giữa các thẻ (giữ nguyên định dạng);
 *  2. nếu vẫn còn thông tin bị cắt ngang bởi thẻ inline (vd "<b>0912</b> 345 678")
 *     thì bỏ thẻ inline của riêng khối đó rồi ẩn trên chữ thuần.
 * Mã số thuế có nhãn được che trên cả HTML trước khi tách, vì nhãn và số hay nằm ở hai thẻ ("<strong>MST:</strong> 0312...").
 * Tên người có thể nằm riêng một khối ("<p>LIÊN HỆ:</p><p>Ms. Vân</p><p>0912...</p>") nên xét cả khối liền trước/sau.
 */
export function redactSanitizedHtml(html: string, stats?: RedactStats): string {
  const chunks = shieldTaxCodes(html).split(BLOCK_SPLIT_RE);
  const plainOf = (c: string) => c.replace(INLINE_TAG_RE, '');
  const neighbour = (i: number, step: 1 | -1): string => {
    for (let k = i + step; k >= 0 && k < chunks.length; k += step) {
      if (k % 2 === 0 && plainOf(chunks[k]!).trim()) return plainOf(chunks[k]!);
    }
    return '';
  };
  const redacted = chunks
    .map((chunk, i) => {
      if (i % 2 === 1 || !chunk) return chunk; // thẻ khối
      const ctx = { contactBlock: endsWithContactLabel(neighbour(i, -1)) || startsWithRedacted(redactShielded(neighbour(i, 1))) };
      const hasPii = (text: string) => redactShielded(text, undefined, ctx) !== text;
      const plain = plainOf(chunk);
      if (!hasPii(plain)) return chunk;
      const local = createRedactStats();
      const bySegment = chunk
        .split(/(<[^>]+>)/)
        .map((seg, j) => (j % 2 === 1 ? seg : redactShielded(seg, local, ctx)))
        .join('');
      if (!hasPii(plainOf(bySegment))) {
        if (stats) {
          stats.phones += local.phones;
          stats.emails += local.emails;
          stats.names += local.names;
        }
        return bySegment;
      }
      return redactShielded(plain, stats, ctx);
    })
    .join('');
  return unshieldTaxCodes(redacted);
}

/** HTML -> văn bản thuần (dùng cho CSV, tìm kiếm). */
export function htmlToText(html: string | null | undefined): string {
  if (!html) return '';
  const withBreaks = html
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|li|div|h[1-6]|ul|ol|tr)>/gi, '\n')
    .replace(/<li[^>]*>/gi, '• ');
  const text = sanitizeHtml(withBreaks, { allowedTags: [], allowedAttributes: {} });
  return decodeEntities(text)
    .replace(/[ \t ]+/g, ' ')
    .replace(/ *\n[\s\n]*/g, '\n')
    .trim();
}

export function decodeEntities(s: string): string {
  return s
    .replace(/&nbsp;/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/&#(\d+);/g, (_, n: string) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n: string) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&amp;/g, '&');
}
