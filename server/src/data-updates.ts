import type { DB } from './db.js';
import { getSetting, setSetting, tx } from './db.js';
import { audit } from './audit.js';
import { readJson } from './data.js';
import { seedFactCatalogue } from './sitefacts.js';
import { generateForSite } from './schedule.js';

/**
 * One-off changes to data already on a device (or server), for seed changes that INSERT OR IGNORE
 * can't carry. Each update runs once; the ids done are kept in the `data_updates` setting, which travels
 * with the database, so a device that pulls an updated copy from the cloud doesn't run it again.
 */
interface DataUpdate { id: string; run(db: DB): void }

/** Site codes from the original seed that the app no longer covers. */
const RETIRED_SITES = ['DEN', 'LAX', 'SFO', 'CMH'];
/** Library tasks removed from the seed. */
const REMOVED_TASKS = ['FS-087'];
const REMOVED_FACTS = ['landlord_fire_certificate'];
const OLD_FLAG = 'landlord_maintains_building';
const OPTION_RENAMES: Record<string, Record<string, string>> = { workers_comp_status: { 'AU/CA/CO certificate on file': 'AU certificate on file' } };

/** Delete tasks nobody worked on (no evidence, not done or started). Links from inspections/actions are cleared first. */
function dropUntouchedTasks(db: DB, where: string, ...args: unknown[]) {
  const ids = (db.prepare(`SELECT id FROM task_instance i WHERE ${where}
    AND state IN ('Planned', 'Pending configuration', 'Superseded', 'Not applicable')
    AND NOT EXISTS (SELECT 1 FROM evidence e WHERE e.task_instance_id = i.id)`).all(...args) as { id: number }[]).map((r) => r.id);
  for (const id of ids) {
    db.prepare('UPDATE inspection SET task_instance_id = NULL WHERE task_instance_id = ?').run(id);
    db.prepare('UPDATE ims_audit SET task_instance_id = NULL WHERE task_instance_id = ?').run(id);
    db.prepare('UPDATE action SET task_instance_id = NULL WHERE task_instance_id = ?').run(id);
    db.prepare('DELETE FROM notification WHERE task_instance_id = ?').run(id);
    db.prepare('DELETE FROM task_instance WHERE id = ?').run(id);
  }
  return ids.length;
}

const UPDATES: DataUpdate[] = [
  // Two earlier December 2026 updates, replaced by the clean-up below. Kept as ids so devices that ran them don't trip.
  { id: '2026-12-us-offices', run() {} },
  { id: '2026-12-us-offices-removed', run() {} },
  {
    // The app covers El Paso and the four Australian sites only: remove the old US office sites and everything
    // that existed only for them. Work already recorded at those sites is kept (site hidden) rather than lost.
    id: '2026-12-us-office-references-removed',
    run(db) {
      const kept: string[] = [];
      for (const id of RETIRED_SITES) {
        if (!db.prepare('SELECT 1 FROM site WHERE id = ?').get(id)) continue;
        db.prepare('UPDATE site SET active = 0 WHERE id = ?').run(id);
        dropUntouchedTasks(db, 'site_id = ?', id);
        const used = ['task_instance', 'inspection', 'action', 'asset'].some((t) => db.prepare(`SELECT 1 FROM ${t} WHERE site_id = ? LIMIT 1`).get(id));
        if (used) { kept.push(id); continue; }
        db.prepare('DELETE FROM site_setting WHERE site_id = ?').run(id);
        db.prepare('DELETE FROM site_role WHERE site_id = ?').run(id);
        db.prepare('DELETE FROM task_baseline WHERE site_id = ?').run(id);
        db.prepare('DELETE FROM site WHERE id = ?').run(id);
      }

      // library: seed wording and categories, site lists without the old sites, no office-only flag
      const seed = new Map([...(readJson('docs/seed/fire_tasks.json') as any[]), ...(readJson('docs/seed/hse_tasks.json') as any[])].map((t) => [t.id, t]));
      for (const t of db.prepare('SELECT id, category, legal_ref, notes, sites, asset_condition FROM task_template').all() as any[]) {
        const s = seed.get(t.id);
        const sites = (JSON.parse(t.sites) as string[]).filter((x) => !RETIRED_SITES.includes(x));
        let cond: string | null = t.asset_condition;
        if (cond?.includes(OLD_FLAG)) {
          cond = cond.replace(new RegExp(`\\s*&&\\s*!${OLD_FLAG}|!${OLD_FLAG}\\s*&&\\s*|!${OLD_FLAG}`, 'g'), '').trim().replace(/^\((.*)\)$/, '$1') || null;
        }
        const next = { category: s?.category ?? t.category, legal_ref: s?.legal_ref ?? t.legal_ref, notes: s ? s.notes || null : t.notes, sites: JSON.stringify(sites), asset_condition: cond };
        const changed = Object.entries(next).filter(([k, v]) => v !== t[k]);
        if (!changed.length) continue;
        db.prepare(`UPDATE task_template SET ${changed.map(([k]) => `${k} = ?`).join(', ')} WHERE id = ?`).run(...changed.map(([, v]) => v), t.id);
        audit(db, null, 'task_template', t.id, { reason: 'US office sites removed', before: Object.fromEntries(changed.map(([k]) => [k, t[k]])), after: Object.fromEntries(changed) });
      }
      for (const id of REMOVED_TASKS) {
        if (!db.prepare('SELECT 1 FROM task_template WHERE id = ?').get(id)) continue;
        dropUntouchedTasks(db, 'template_id = ?', id);
        if (db.prepare('SELECT 1 FROM task_instance WHERE template_id = ? LIMIT 1').get(id)) {
          db.prepare("UPDATE task_template SET active = 0, sites = '[]' WHERE id = ?").run(id); // has recorded work: keep, switched off
        } else {
          db.prepare('DELETE FROM task_baseline WHERE template_id = ?').run(id);
          db.prepare('DELETE FROM task_template_version WHERE template_id = ?').run(id);
          db.prepare('DELETE FROM task_template WHERE id = ?').run(id);
        }
        audit(db, null, 'task_template', id, { action: 'removed', reason: 'Only applied to the US office sites' });
      }

      // site facts: current questions and notes, drop the office-only one, carry renamed answers across
      const live = (db.prepare('SELECT id FROM site WHERE active = 1').all() as { id: string }[]).map((r) => r.id);
      seedFactCatalogue(db, readJson('docs/seed/site_facts.json'), (readJson('docs/seed/sites.json') as any[]).filter((s) => live.includes(s.id)));
      for (const key of REMOVED_FACTS) {
        db.prepare('DELETE FROM site_setting WHERE key = ?').run(key);
        db.prepare('DELETE FROM site_fact_def WHERE key = ?').run(key);
      }
      for (const [key, map] of Object.entries(OPTION_RENAMES)) {
        for (const [from, to] of Object.entries(map)) {
          db.prepare("UPDATE site_setting SET value = ? || substr(value, ?) WHERE key = ? AND (value = ? OR value LIKE ? || ':%')").run(to, from.length + 1, key, from, from);
        }
      }

      // the office-only equipment flag
      for (const s of db.prepare('SELECT id, asset_flags FROM site').all() as { id: string; asset_flags: string }[]) {
        const f = JSON.parse(s.asset_flags || '{}');
        if (!(OLD_FLAG in f)) continue;
        delete f[OLD_FLAG];
        db.prepare('UPDATE site SET asset_flags = ? WHERE id = ?').run(JSON.stringify(f), s.id);
      }
      audit(db, null, 'site', '*', { action: 'US office sites removed', kept_hidden_with_records: kept });
    },
  },
];

/** Run any updates this database hasn't had. Returns the ids applied (empty if nothing changed). */
export function applyDataUpdates(db: DB): string[] {
  if (!(db.prepare('SELECT COUNT(*) AS n FROM site').get() as { n: number }).n) return []; // not set up yet
  const done = new Set(getSetting<string[]>(db, 'data_updates', []));
  const todo = UPDATES.filter((u) => !done.has(u.id));
  if (!todo.length) return [];
  tx(db, () => {
    for (const u of todo) { u.run(db); done.add(u.id); }
    setSetting(db, 'data_updates', [...done]);
  });
  // refresh the schedule: supersedes tasks a change switched off, adds tasks for new ones
  for (const { id } of db.prepare('SELECT id FROM site WHERE active = 1').all() as { id: string }[]) generateForSite(db, id);
  return todo.map((u) => u.id);
}
