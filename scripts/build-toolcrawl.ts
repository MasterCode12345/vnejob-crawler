/** Đóng gói src/core thành một file .mjs không phụ thuộc gì, để chép thẳng vào dự án Workers. */
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build, type Plugin } from 'esbuild';

const ROOT = join(import.meta.dirname, '..');
export const OUT_JS = join(ROOT, 'integrations/vnejob-worker/careerviet-crawler.mjs');
export const OUT_TYPES = join(ROOT, 'integrations/vnejob-worker/careerviet-crawler.d.mts');

/**
 * sanitize-html chỉ dùng postcss để lọc thuộc tính style, mà ta bỏ mọi thuộc tính nên không bao giờ chạy tới.
 * postcss lại cần path/url/fs của Node; thay bằng stub để chạy được khi không bật nodejs_compat.
 */
const stubPostcss: Plugin = {
  name: 'stub-postcss',
  setup(b) {
    b.onResolve({ filter: /^postcss$/ }, () => ({ path: 'postcss', namespace: 'stub' }));
    b.onLoad({ filter: /.*/, namespace: 'stub' }, () => ({
      contents: "exports.parse = () => { throw new Error('postcss đã được bỏ khỏi bản đóng gói'); };",
      loader: 'js',
    }));
  },
};

export async function bundleToolCrawl(): Promise<string> {
  const r = await build({
    absWorkingDir: ROOT,
    entryPoints: ['src/core/index.ts'],
    bundle: true,
    write: false,
    format: 'esm',
    platform: 'neutral',
    target: 'es2022',
    mainFields: ['module', 'main'],
    conditions: ['workerd', 'worker', 'browser'],
    minify: true,
    legalComments: 'none',
    charset: 'utf8',
    plugins: [stubPostcss],
    banner: { js: '// File sinh tự động từ src/core bằng "npm run build:toolcrawl". Không sửa tay.\n// @ts-nocheck' },
  });
  return r.outputFiles[0]!.text;
}

export async function toolCrawlTypes(): Promise<string> {
  const types = await readFile(join(ROOT, 'src/core/types.ts'), 'utf8');
  return `// File sinh tự động từ src/core/types.ts bằng "npm run build:toolcrawl". Không sửa tay.
${types}
/** Tham số hoặc cấu hình sai. */
export declare class CrawlParamError extends Error {}
/** Đang có lượt chạy khác (chỉ khi options.logRun = true). */
export declare class CrawlBusyError extends Error {}
/** Chạy trọn trong một lần gọi. */
export declare function runCareerVietCrawl(params: CrawlParams, deps: CrawlDeps, options?: CrawlOptions): Promise<CrawlResult>;
/** Mở một lần chạy theo lô, chưa gửi request nào. */
export declare function startRun(params: CrawlParams, deps: CrawlDeps, options?: CrawlOptions): Promise<StepResult>;
/** Chạy tiếp một lô với cursor của lần gọi trước. */
export declare function stepRun(cursor: string, deps: CrawlDeps, options?: CrawlOptions): Promise<StepResult>;
`;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const js = await bundleToolCrawl();
  await writeFile(OUT_JS, js);
  await writeFile(OUT_TYPES, await toolCrawlTypes());
  console.log(`Đã ghi ${OUT_JS} (${Math.round(js.length / 1024)} KB)`);
}
