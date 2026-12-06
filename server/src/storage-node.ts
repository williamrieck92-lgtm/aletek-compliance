import fs from 'node:fs';
import path from 'node:path';
import type { Storage } from './evidence.js';

/** Local disk storage for the server build. */
export function localStorage(dir = process.env.UPLOAD_DIR ?? path.resolve('data/uploads')): Storage {
  return {
    async put(key, data) {
      const p = path.join(dir, key);
      fs.mkdirSync(path.dirname(p), { recursive: true });
      fs.writeFileSync(p, data);
      return `local:${key}`;
    },
    async read(url) {
      return fs.readFileSync(path.join(dir, url.replace(/^local:/, '')));
    },
  };
}
