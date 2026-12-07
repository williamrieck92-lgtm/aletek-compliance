// Dec 2026: an existing copy built from the old seed (Denver, Los Angeles, San Francisco) drops the US offices; El Paso stays.
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { freshDb } from './helpers.js';
import { generateForSite } from '../src/schedule.js';
import { applyDataUpdates } from '../src/data-updates.js';
import { getSetting } from '../src/db.js';
import type { DB } from '../src/db.js';

const FROM = '2026-12-07';
const OLD = ['DEN', 'LAX', 'SFO'];
let db: DB;
beforeEach(() => { process.env.TODAY = FROM; db = freshDb(); });
afterEach(() => { delete process.env.TODAY; });

const site = (id: string) => db.prepare('SELECT * FROM site WHERE id = ?').get(id) as any;
const open = (s: string) => (db.prepare("SELECT COUNT(*) n FROM task_instance WHERE site_id = ? AND state <> 'Superseded'").get(s) as { n: number }).n;

/** Put back the three US offices the old seed had, on the same office tasks El Paso shares. */
function oldLayout() {
  const ins = db.prepare(`INSERT INTO site(id, name, country, jurisdiction, type, address, timezone, compliance_year_start_month, asset_flags, onboarding_complete)
    VALUES (?, ?, 'US', 'US_FED', 'Office', 'TBC', 'America/Denver', 1, '{}', 0)`);
  ins.run('DEN', 'Denver'); ins.run('LAX', 'Los Angeles'); ins.run('SFO', 'San Francisco');
  for (const t of db.prepare("SELECT id, sites FROM task_template WHERE sites LIKE '%ELP%'").all() as any[]) {
    db.prepare('UPDATE task_template SET sites = ? WHERE id = ?').run(JSON.stringify([...JSON.parse(t.sites), ...OLD]), t.id);
  }
  for (const s of ['ELP', ...OLD]) generateForSite(db, s, { from: FROM });
}

describe('US offices removed', () => {
  it('retires Denver, Los Angeles and San Francisco and keeps El Paso', () => {
    oldLayout();
    const elp = open('ELP');
    for (const s of OLD) expect(open(s)).toBeGreaterThan(0);

    expect(applyDataUpdates(db)).toEqual(['2026-12-us-offices', '2026-12-us-offices-removed']);

    for (const s of OLD) { expect(site(s).active).toBe(0); expect(open(s)).toBe(0); }
    expect(site('CMH')).toBeUndefined();
    expect(site('ELP').active).toBe(1);
    expect(open('ELP')).toBe(elp);
    expect((db.prepare('SELECT COUNT(*) n FROM site WHERE active = 1').get() as any).n).toBe(5);

    expect(applyDataUpdates(db)).toEqual([]); // runs once
    expect(getSetting(db, 'data_updates', [])).toEqual(['2026-12-us-offices', '2026-12-us-offices-removed']);
  });

  it('keeps US office tasks that have work on them, as records', () => {
    oldLayout();
    const one = db.prepare("SELECT id FROM task_instance WHERE site_id = 'SFO' AND state = 'Planned' LIMIT 1").get() as { id: number };
    db.prepare("UPDATE task_instance SET state = 'In progress' WHERE id = ?").run(one.id);
    applyDataUpdates(db);
    expect((db.prepare('SELECT state FROM task_instance WHERE id = ?').get(one.id) as any).state).toBe('In progress');
  });

  it('a device that already had San Ramon and Columbus retires them too', () => {
    oldLayout();
    applyDataUpdates(db);
    db.prepare("UPDATE setting SET value = '[\"2026-12-us-offices\"]' WHERE key = 'data_updates'").run();
    db.prepare("UPDATE site SET active = 1, name = 'San Ramon' WHERE id = 'SFO'").run();
    generateForSite(db, 'SFO', { from: FROM });
    expect(applyDataUpdates(db)).toEqual(['2026-12-us-offices-removed']);
    expect(site('SFO').active).toBe(0);
    expect(open('SFO')).toBe(0);
  });
});
