import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import Database from 'better-sqlite3';
import type { D1Like, D1StatementLike } from '../../src/core/types.js';

const SCHEMA = readFileSync(join(import.meta.dirname, '../../docs/vnejob-schema.sql'), 'utf8');

/** D1 giả lập trên SQLite trong bộ nhớ, dựng từ docs/vnejob-schema.sql. Từ chối undefined và quá 100 tham số như D1 thật. */
export function createD1(): D1Like & { sql: Database.Database } {
  const sql = new Database(':memory:');
  sql.pragma('foreign_keys = OFF'); // bảng users không có trong schema được cung cấp
  sql.exec(SCHEMA);
  const make = (text: string, args: unknown[]): D1StatementLike & { exec(): { meta: { changes: number } } } => {
    const exec = () => ({ meta: { changes: sql.prepare(text).run(...args).changes } });
    return {
      bind: (...v) => {
        if (v.some((x) => x === undefined)) throw new Error('D1_TYPE_ERROR: undefined');
        if (v.length > 100) throw new Error('D1_ERROR: too many SQL variables');
        return make(text, v);
      },
      first: async () => sql.prepare(text).get(...args) ?? null,
      all: async () => ({ results: sql.prepare(text).all(...args) }),
      run: async () => exec(),
      exec,
    };
  };
  return {
    sql,
    prepare: (text) => make(text, []),
    batch: async (statements) => sql.transaction(() => statements.map((s) => s.exec()))(),
  };
}
