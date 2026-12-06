// Usage: npm run seed            -> load seeds (idempotent) and generate 12 months for every site
//        npm run seed -- --demo  -> also import the two example audits and add some demo activity
import { openDb } from '../db-node.js';
import { seedAll } from '../seed.js';
import { generateForSite } from '../schedule.js';
import { loadDemo } from './demo.js';

const db = openDb();
console.log(seedAll(db));
for (const { id } of db.prepare('SELECT id FROM site WHERE active = 1').all() as { id: string }[]) console.log(generateForSite(db, id));
if (process.argv.includes('--demo')) console.log(await loadDemo(db));
