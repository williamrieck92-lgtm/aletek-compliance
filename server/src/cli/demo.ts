import fs from 'node:fs';
import path from 'node:path';
import type { DB } from '../db.js';
import { loadCtx } from '../access.js';
import { importInspection } from '../inspections.js';
import { ROOT } from '../seed.js';

/** Imports the two example audit reports so the inspection, action and dashboard screens have real data. */
export async function loadDemo(db: DB) {
  const hseq = db.prepare("SELECT user_id FROM site_role WHERE role_code = 'HSEQ_MANAGER' LIMIT 1").get() as { user_id: number };
  const ctx = loadCtx(db, hseq.user_id);
  const out: string[] = [];
  for (const [file, template] of [['example_fire_bundaberg.json', 'fire_audit'], ['example_hse_mackay.json', 'hse_audit']] as const) {
    const data = JSON.parse(fs.readFileSync(path.join(ROOT, 'server/test/fixtures', file), 'utf8'));
    const exists = data.doc_no && db.prepare('SELECT id FROM inspection WHERE doc_no = ?').get(data.doc_no);
    const already = db.prepare('SELECT id FROM inspection WHERE site_id = ? AND conducted_on = ? AND template = ?').get(data.site, data.conducted_on, template);
    if (exists || already) { out.push(`${file}: already loaded`); continue; }
    const r = importInspection(db, ctx, { ...data, template });
    out.push(`${file}: ${r.doc_no} ${r.score.overall.yes}/${r.score.overall.total}, ${r.actions.length} actions`);
  }
  return out;
}
