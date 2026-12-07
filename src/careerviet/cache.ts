import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { gunzipSync, gzipSync } from 'node:zlib';

export interface CacheMeta {
  url: string;
  finalUrl: string;
  /** lastmod trong sitemap lúc tải (ISO UTC) */
  lastmod: string | null;
  fetchedAt: string;
  status: number;
}

export interface CachedPage {
  html: string;
  meta: CacheMeta;
}

const ID_RE = /^[0-9A-Za-z_-]{1,64}$/;

/** Cache HTML đã thu gọn, nén gzip: {dir}/{id}.html.gz + {dir}/{id}.meta.json */
export class HtmlCache {
  constructor(private readonly dir: string) {}

  private paths(id: string) {
    if (!ID_RE.test(id)) throw new Error(`ID cache không hợp lệ: ${id}`);
    return { html: join(this.dir, `${id}.html.gz`), meta: join(this.dir, `${id}.meta.json`) };
  }

  async read(id: string): Promise<CachedPage | null> {
    const p = this.paths(id);
    try {
      const [gz, metaText] = await Promise.all([readFile(p.html), readFile(p.meta, 'utf8')]);
      return { html: gunzipSync(gz).toString('utf8'), meta: JSON.parse(metaText) as CacheMeta };
    } catch {
      return null;
    }
  }

  async write(id: string, html: string, meta: CacheMeta): Promise<void> {
    const p = this.paths(id);
    await mkdir(this.dir, { recursive: true });
    const tmpHtml = `${p.html}.tmp`;
    const tmpMeta = `${p.meta}.tmp`;
    await writeFile(tmpHtml, gzipSync(html, { level: 9 }));
    await writeFile(tmpMeta, JSON.stringify(meta, null, 2));
    await rename(tmpHtml, p.html);
    await rename(tmpMeta, p.meta);
  }

  /**
   * Bản cache còn dùng được nếu đã tải SAU lần sửa cuối (lastmod) của tin.
   * Không có lastmod -> dùng cache.
   */
  static isFresh(meta: CacheMeta, lastmod: string | null): boolean {
    if (!lastmod) return true;
    const fetched = Date.parse(meta.fetchedAt);
    const modified = Date.parse(lastmod);
    if (Number.isNaN(fetched) || Number.isNaN(modified)) return false;
    return fetched >= modified;
  }
}
