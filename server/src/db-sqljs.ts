// sql.js (SQLite compiled to WebAssembly) behind the same DB interface as node:sqlite.
// Used by the on-device build (web/src/local) and by `npm run test:sqljs`, which runs the whole suite on this driver.
import type { Database, Statement } from 'sql.js';
import type { DB, Stmt } from './db.js';

const bindable = (v: unknown) => (v === undefined ? null : typeof v === 'boolean' ? (v ? 1 : 0) : typeof v === 'bigint' ? Number(v) : v);

export interface SqlJsDB extends DB { exportBytes(): Uint8Array; close(): void }

export function wrapSqlJs(raw: Database): SqlJsDB {
  raw.exec('PRAGMA foreign_keys = ON');
  // export() frees every prepared statement, so statements are cached per "generation" and re-prepared after an export.
  let gen = 0;
  const cache = new Map<string, { gen: number; st: Statement }>();
  const stmt = (sql: string) => {
    const c = cache.get(sql);
    if (c && c.gen === gen) return c.st;
    const st = raw.prepare(sql);
    cache.set(sql, { gen, st });
    return st;
  };
  const lastId = () => Number(raw.exec('SELECT last_insert_rowid()')[0].values[0][0]);

  const prepare = (sql: string): Stmt => ({
    run(...args) {
      const st = stmt(sql);
      try { st.run(args.map(bindable) as any); } finally { st.reset(); }
      return { changes: raw.getRowsModified(), lastInsertRowid: lastId() };
    },
    get(...args) {
      const st = stmt(sql);
      try { st.bind(args.map(bindable) as any); return st.step() ? st.getAsObject() : undefined; } finally { st.reset(); }
    },
    all(...args) {
      const st = stmt(sql);
      const out: unknown[] = [];
      try { st.bind(args.map(bindable) as any); while (st.step()) out.push(st.getAsObject()); } finally { st.reset(); }
      return out;
    },
  });

  return {
    prepare,
    exec: (sql) => { raw.exec(sql); },
    exportBytes() {
      const b = raw.export();
      gen++;
      raw.exec('PRAGMA foreign_keys = ON'); // export() reopens the database and resets pragmas
      return b;
    },
    close: () => raw.close(),
  };
}
