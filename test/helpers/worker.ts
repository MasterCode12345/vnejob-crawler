import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { build } from 'esbuild';
import { Miniflare, type MiniflareOptions } from 'miniflare';

const ROOT = join(import.meta.dirname, '../..');

/** Dựng Worker từ integrations/vnejob-worker/example.ts (dùng bản đóng gói) trong runtime Workers cục bộ, có D1 và R2. */
export async function startExampleWorker(extra: Partial<MiniflareOptions> = {}): Promise<Miniflare> {
  const r = await build({ entryPoints: [join(ROOT, 'integrations/vnejob-worker/example.ts')], bundle: true, write: false, format: 'esm', platform: 'neutral', logLevel: 'error' });
  const mf = new Miniflare({
    modules: true,
    script: r.outputFiles[0]!.text,
    compatibilityDate: '2025-01-01',
    compatibilityFlags: [], // cố ý không bật nodejs_compat
    d1Databases: ['DB'],
    r2Buckets: ['STORAGE'],
    bindings: { LOCAL_DEMO: 'yes', LOGO_PUBLIC_BASE_URL: 'https://cdn.example.vn' },
    ...extra,
  } as MiniflareOptions);
  const db = await mf.getD1Database('DB');
  const schema = readFileSync(join(ROOT, 'docs/vnejob-schema.sql'), 'utf8').replace(/^--.*$/gm, '');
  const wanted = /(?:TABLE|INDEX|ON)\s+`?(imported_companies|employer_jobs|imported_job_sources|crawler_runs|employer_profiles)`?[\s(]/i;
  const statements = schema.split(/;\s*(?:\n|$)/).map((s) => s.trim()).filter((s) => wanted.test(s));
  await db.batch(statements.map((s) => db.prepare(s)));
  return mf;
}
