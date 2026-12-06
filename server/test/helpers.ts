import { openDb } from '../src/db-node.js';
import { initSchema, type DB } from '../src/db.js';
import { wrapSqlJs } from '../src/db-sqljs.js';
import { seedAll } from '../src/seed.js';
import { loadCtx } from '../src/access.js';
import type { Storage } from '../src/evidence.js';

// DB_DRIVER=sqljs runs every test on the driver the iPad/iPhone build uses.
const SQL = process.env.DB_DRIVER === 'sqljs' ? await (await import('sql.js')).default() : null;

export function freshDb(): DB {
  const db = SQL ? initSchema(wrapSqlJs(new SQL.Database())) : openDb(':memory:');
  seedAll(db);
  return db;
}
export const userId = (db: DB, email: string) => (db.prepare('SELECT id FROM app_user WHERE email = ?').get(email) as { id: number }).id;
export const ctxFor = (db: DB, email: string) => loadCtx(db, userId(db, email));
export const HSEQ = 'hseq.manager@example.com';
export const BDG_LEAD = 'bdg.lead@example.com';
export const ELP_SUP = 'elp.supervisor@example.com';
export const CONTRACTOR = 'fire.contractor@example.com';
export const AUDITOR = 'internal.auditor@example.com';
export const WARDEN = 'bdg.warden@example.com';

export function memStorage(): Storage {
  const m = new Map<string, Uint8Array>();
  return { async put(k, d) { m.set(k, d); return `mem:${k}`; }, async read(u) { return m.get(u.slice(4))!; } };
}
export const file = (name = 'photo.jpg', type = 'image/jpeg', body = 'x') => ({ originalname: name, mimetype: type, buffer: Buffer.from(body), size: body.length });
