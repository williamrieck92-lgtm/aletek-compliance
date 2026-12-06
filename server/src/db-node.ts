import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { initSchema, type DB } from './db.js';

export function openDb(file = process.env.DB_FILE ?? path.resolve('data/compliance.db')): DB {
  if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true });
  return initSchema(new DatabaseSync(file) as unknown as DB);
}
