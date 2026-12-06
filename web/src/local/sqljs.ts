import initSqlJs from 'sql.js';
import wasmUrl from 'sql.js/dist/sql-wasm.wasm?url';
import { wrapSqlJs, type SqlJsDB } from '../../../server/src/db-sqljs';

export type LocalDB = SqlJsDB;

export async function openSqlJs(bytes?: Uint8Array): Promise<LocalDB> {
  const SQL = await initSqlJs({ locateFile: () => wasmUrl });
  return wrapSqlJs(bytes ? new SQL.Database(bytes) : new SQL.Database());
}
