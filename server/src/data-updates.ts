import type { DB } from './db.js';
import { getSetting, setSetting, tx } from './db.js';
import { audit } from './audit.js';
import { readJson } from './data.js';
import { seedAll } from './seed.js';
import { generateForSite, reconcileSite } from './schedule.js';

/**
 * One-off changes to data already on a device (or server), for seed changes that INSERT OR IGNORE
 * can't carry: renamed sites, retired sites, new sites added to existing task lists.
 * Each update runs once; the ids done are kept in the `data_updates` setting, which travels with the
 * database, so a device that pulls an updated copy from the cloud doesn't run it again.
 * Never touch addresses here: this repository is public.
 */
interface DataUpdate { id: string; run(db: DB): void }

const LANDLORD_GATED = ['FS-060', 'FS-061', 'FS-068', 'FS-078', 'FS-088', 'HS-038'];
const LANDLORD_FLAG = 'landlord_maintains_building';

const UPDATES: DataUpdate[] = [
  {
    // US office details from the US team (Dec 2026): CA = one shared serviced office in San Ramon (no LA office),
    // OH = shared serviced office in Columbus, CO = mainly storage, team visits about weekly.
    id: '2026-12-us-offices',
    run(db) {
      const seed = new Map((readJson('docs/seed/sites.json') as any[]).map((s) => [s.id, s]));
      const rename = (id: string, oldName: string) => {
        const cur = db.prepare('SELECT name, type, asset_flags FROM site WHERE id = ?').get(id) as { name: string; type: string; asset_flags: string } | undefined;
        const s = seed.get(id);
        if (!cur || !s || cur.name !== oldName) return; // missing, or already renamed by hand: leave it
        const flags = { ...JSON.parse(cur.asset_flags || '{}'), ...(s.asset_flags ?? {}) };
        db.prepare('UPDATE site SET name = ?, type = ?, asset_flags = ? WHERE id = ?').run(s.name, s.type, JSON.stringify(flags), id);
        audit(db, null, 'site', id, { before: { name: cur.name, type: cur.type, asset_flags: cur.asset_flags }, after: { name: s.name, type: s.type, asset_flags: flags } });
      };
      rename('DEN', 'Denver');
      rename('SFO', 'San Francisco');

      const lax = db.prepare('SELECT active FROM site WHERE id = ?').get('LAX') as { active: number } | undefined;
      if (lax?.active) {
        db.prepare('UPDATE site SET active = 0 WHERE id = ?').run('LAX');
        audit(db, null, 'site', 'LAX', { before: { active: 1 }, after: { active: 0 }, reason: 'No Los Angeles office: California is the San Ramon office' });
      }

      // new site (Columbus), its site-fact rows, and any library tasks this copy doesn't have yet
      seedAll(db, { demoUsers: false });

      // library tasks already on the device keep their own site lists: add Columbus wherever San Ramon is, drop LA
      for (const t of db.prepare('SELECT id, sites, asset_condition FROM task_template').all() as { id: string; sites: string; asset_condition: string | null }[]) {
        const before: string[] = JSON.parse(t.sites);
        let sites = before.filter((s) => s !== 'LAX');
        if (sites.includes('SFO') && !sites.includes('CMH')) sites.splice(sites.indexOf('SFO') + 1, 0, 'CMH');
        let cond = t.asset_condition;
        if (LANDLORD_GATED.includes(t.id) && !(cond ?? '').includes(LANDLORD_FLAG)) {
          cond = cond?.trim() ? `(${cond}) && !${LANDLORD_FLAG}` : `!${LANDLORD_FLAG}`;
        }
        if (JSON.stringify(sites) === t.sites && cond === t.asset_condition) continue;
        db.prepare('UPDATE task_template SET sites = ?, asset_condition = ? WHERE id = ?').run(JSON.stringify(sites), cond, t.id);
        audit(db, null, 'task_template', t.id, { before: { sites: before, asset_condition: t.asset_condition }, after: { sites, asset_condition: cond } });
      }

      // LA's untouched planned tasks are superseded; anything with work or evidence on it is kept as a record
      if (lax) reconcileSite(db, 'LAX', null, false);
    },
  },
  {
    // Dec 2026: the app covers El Paso and the Australian sites only. The US offices are retired (kept as records, hidden).
    id: '2026-12-us-offices-removed',
    run(db) {
      for (const id of ['DEN', 'SFO', 'CMH', 'LAX']) {
        const s = db.prepare('SELECT active FROM site WHERE id = ?').get(id) as { active: number } | undefined;
        if (!s) continue;
        if (s.active) {
          db.prepare('UPDATE site SET active = 0 WHERE id = ?').run(id);
          audit(db, null, 'site', id, { before: { active: 1 }, after: { active: 0 }, reason: 'US offices removed from the app; El Paso is the only US site covered' });
        }
        reconcileSite(db, id, null, false);
      }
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
  // refresh the schedule: supersedes tasks a change switched off, adds tasks for new sites
  for (const { id } of db.prepare('SELECT id FROM site WHERE active = 1').all() as { id: string }[]) generateForSite(db, id);
  return todo.map((u) => u.id);
}
