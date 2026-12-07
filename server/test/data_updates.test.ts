// US offices update (Dec 2026): an existing copy built from the old seed (Denver, Los Angeles, San Francisco) is brought in line.
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { freshDb } from './helpers.js';
import { generateForSite } from '../src/schedule.js';
import { applyDataUpdates } from '../src/data-updates.js';
import { getSetting } from '../src/db.js';
import type { DB } from '../src/db.js';

const FROM = '2026-12-07';
let db: DB;
beforeEach(() => { process.env.TODAY = FROM; db = freshDb(); });
afterEach(() => { delete process.env.TODAY; });

const site = (id: string) => db.prepare('SELECT * FROM site WHERE id = ?').get(id) as any;
const open = (s: string, tpl?: string) => (db.prepare(`SELECT COUNT(*) n FROM task_instance WHERE site_id = ? AND state <> 'Superseded' ${tpl ? 'AND template_id = ?' : ''}`)
  .get(...(tpl ? [s, tpl] : [s])) as { n: number }).n;

/** Put the database back the way the old seed left it. */
function oldLayout() {
  db.prepare("UPDATE site SET name = 'Denver', type = 'Office (Colorado)' WHERE id = 'DEN'").run();
  db.prepare("UPDATE site SET name = 'San Francisco', type = 'Office (California)', asset_flags = '{}' WHERE id = 'SFO'").run();
  db.prepare(`INSERT INTO site(id, name, country, jurisdiction, type, address, timezone, compliance_year_start_month, asset_flags, onboarding_complete)
    VALUES ('LAX', 'Los Angeles', 'US', 'US_FED', 'Office (California)', 'TBC', 'America/Los_Angeles', 1, '{}', 0)`).run();
  db.prepare("DELETE FROM site_setting WHERE site_id = 'CMH'").run();
  db.prepare("DELETE FROM site_role WHERE site_id = 'CMH'").run();
  db.prepare("DELETE FROM site WHERE id = 'CMH'").run();
  for (const t of db.prepare('SELECT id, sites, asset_condition FROM task_template').all() as any[]) {
    const s = (JSON.parse(t.sites) as string[]).map((x) => (x === 'CMH' ? 'LAX' : x));
    const c = t.asset_condition === '!landlord_maintains_building' ? null : t.asset_condition;
    db.prepare('UPDATE task_template SET sites = ?, asset_condition = ? WHERE id = ?').run(JSON.stringify(s), c, t.id);
  }
  for (const s of ['DEN', 'SFO', 'LAX']) generateForSite(db, s, { from: FROM });
}

describe('US offices data update', () => {
  it('renames Denver and San Francisco, retires Los Angeles, adds Columbus', () => {
    oldLayout();
    expect(open('LAX')).toBeGreaterThan(0);
    expect(open('SFO', 'FS-078')).toBeGreaterThan(0);

    expect(applyDataUpdates(db)).toEqual(['2026-12-us-offices']);

    expect(site('DEN').name).toBe('Centennial');
    expect(site('SFO').name).toBe('San Ramon');
    expect(JSON.parse(site('SFO').asset_flags).landlord_maintains_building).toBe(true);
    expect(site('LAX').active).toBe(0);
    expect(open('LAX')).toBe(0); // untouched planned tasks superseded
    const cmh = site('CMH');
    expect([cmh.name, cmh.jurisdiction, cmh.timezone, cmh.address]).toEqual(['Columbus', 'US_FED', 'America/New_York', 'TBC']);

    // Columbus gets the same task list as San Ramon
    const sfo = db.prepare("SELECT template_id FROM task_instance WHERE site_id = 'SFO' AND state <> 'Superseded' GROUP BY template_id ORDER BY template_id").all();
    const col = db.prepare("SELECT template_id FROM task_instance WHERE site_id = 'CMH' AND state <> 'Superseded' GROUP BY template_id ORDER BY template_id").all();
    expect(col.length).toBeGreaterThan(20);
    expect(col).toEqual(sfo);

    // landlord-run building systems are off at the serviced offices, still on at Centennial
    for (const t of ['FS-060', 'FS-078', 'HS-038']) {
      expect(open('SFO', t)).toBe(0);
      expect(open('CMH', t)).toBe(0);
      expect(open('DEN', t)).toBeGreaterThan(0);
    }
    expect(open('SFO', 'FS-087')).toBeGreaterThan(0); // landlord's certificates still collected
    expect(open('SFO', 'FS-059')).toBeGreaterThan(0); // monthly extinguisher look still done by the team

    // runs once
    expect(applyDataUpdates(db)).toEqual([]);
    expect(getSetting(db, 'data_updates', [])).toEqual(['2026-12-us-offices']);
  });

  it('keeps a site name changed by hand, and keeps LA tasks that have work on them', () => {
    oldLayout();
    db.prepare("UPDATE site SET name = 'Denver storage' WHERE id = 'DEN'").run();
    const one = db.prepare("SELECT id FROM task_instance WHERE site_id = 'LAX' AND state = 'Planned' LIMIT 1").get() as { id: number };
    db.prepare("UPDATE task_instance SET state = 'In progress' WHERE id = ?").run(one.id);
    applyDataUpdates(db);
    expect(site('DEN').name).toBe('Denver storage');
    expect((db.prepare('SELECT state FROM task_instance WHERE id = ?').get(one.id) as any).state).toBe('In progress');
  });

  it('does nothing harmful on a copy built from the new seed', () => {
    for (const s of ['DEN', 'SFO', 'CMH']) generateForSite(db, s, { from: FROM });
    const before = open('CMH');
    expect(applyDataUpdates(db)).toEqual(['2026-12-us-offices']);
    expect(open('CMH')).toBe(before);
    expect(site('LAX')).toBeUndefined();
  });
});
