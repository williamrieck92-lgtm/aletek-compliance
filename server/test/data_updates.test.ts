// A copy built from the old seed (Denver, Los Angeles, San Francisco offices, FS-087, office-only fact and wording) is cleaned up.
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { freshDb, ctxFor, HSEQ } from './helpers.js';
import { generateForSite } from '../src/schedule.js';
import { setSiteFact } from '../src/sitefacts.js';
import { applyDataUpdates } from '../src/data-updates.js';
import { getSetting } from '../src/db.js';
import type { DB } from '../src/db.js';

const FROM = '2026-12-07';
const OLD = ['DEN', 'LAX', 'SFO'];
const ALL = ['2026-12-us-offices', '2026-12-us-offices-removed', '2026-12-us-office-references-removed'];
let db: DB;
beforeEach(() => { process.env.TODAY = FROM; db = freshDb(); });
afterEach(() => { delete process.env.TODAY; });
const n = (sql: string, ...a: unknown[]) => (db.prepare(sql).get(...a) as { n: number }).n;
const tpl = (id: string) => db.prepare('SELECT * FROM task_template WHERE id = ?').get(id) as any;

/** Put back what the old seed had on a device. */
function oldLayout() {
  const ins = db.prepare(`INSERT INTO site(id, name, country, jurisdiction, type, address, timezone, compliance_year_start_month, asset_flags, onboarding_complete)
    VALUES (?, ?, 'US', 'US_FED', 'Office', 'TBC', 'America/Denver', 1, ?, 0)`);
  ins.run('DEN', 'Denver', '{}'); ins.run('LAX', 'Los Angeles', '{}'); ins.run('SFO', 'San Francisco', '{"landlord_maintains_building":true}');
  for (const t of db.prepare("SELECT id, sites FROM task_template WHERE sites LIKE '%ELP%'").all() as any[]) {
    db.prepare('UPDATE task_template SET sites = ? WHERE id = ?').run(JSON.stringify([...JSON.parse(t.sites), ...OLD]), t.id);
  }
  db.prepare("UPDATE task_template SET legal_ref = 'local fire code / AHJ (El Paso, Denver, Los Angeles, San Francisco)', category = 'F. El Paso TX and US sites – OSHA / NFPA' WHERE id = 'FS-065'").run();
  db.prepare("UPDATE task_template SET asset_condition = '!landlord_maintains_building' WHERE id = 'FS-078'").run();
  db.prepare("UPDATE task_template SET asset_condition = 'has_fdas && !landlord_maintains_building' WHERE id = 'FS-069'").run();
  db.prepare(`INSERT INTO task_template(id, module, category, title, frequency_code, legal_ref, role_code, evidence_required, sites, anchor, version, active)
    VALUES ('FS-087', 'fire', 'F', 'Office sites: landlord certificates', 'A', 'California Fire Code', 'HSEQ_MANAGER', 'x', '["DEN","LAX","SFO"]', 'calendar', 1, 1)`).run();
  db.prepare(`INSERT INTO site_fact_def(key, kind, question, options, sites, tasks) VALUES ('landlord_fire_certificate', 'site_fact', 'Landlord?', '[]', '["SFO"]', '["FS-087"]')`).run();
  db.prepare("INSERT INTO site_setting(site_id, key) VALUES ('SFO', 'landlord_fire_certificate')").run();
  db.prepare("UPDATE site_fact_def SET options = ? WHERE key = 'workers_comp_status'").run(JSON.stringify(['ELP subscriber', 'ELP non-subscriber', 'AU/CA/CO certificate on file']));
  setSiteFact(db, ctxFor(db, HSEQ), 'BDG', 'workers_comp_status', 'AU/CA/CO certificate on file: Qld WorkCover', 'fixture');
  for (const s of ['ELP', ...OLD]) generateForSite(db, s, { from: FROM });
}

describe('US office references removed', () => {
  it('removes the old sites, FS-087, the office fact and flag, and the state wording', () => {
    oldLayout();
    const elp = n("SELECT COUNT(*) n FROM task_instance WHERE site_id = 'ELP' AND state <> 'Superseded'");
    expect(n("SELECT COUNT(*) n FROM task_instance WHERE template_id = 'FS-087'")).toBeGreaterThan(0);

    expect(applyDataUpdates(db)).toEqual(ALL);

    for (const s of OLD) expect(n('SELECT COUNT(*) n FROM site WHERE id = ?', s)).toBe(0);
    expect(n("SELECT COUNT(*) n FROM task_instance WHERE site_id IN ('DEN','LAX','SFO','CMH')")).toBe(0);
    expect(n("SELECT COUNT(*) n FROM task_template WHERE sites LIKE '%DEN%' OR sites LIKE '%LAX%' OR sites LIKE '%SFO%' OR sites LIKE '%CMH%'")).toBe(0);
    expect(n("SELECT COUNT(*) n FROM site_setting WHERE site_id IN ('DEN','LAX','SFO','CMH') OR key = 'landlord_fire_certificate'")).toBe(0);
    expect(tpl('FS-087')).toBeUndefined();
    expect(n("SELECT COUNT(*) n FROM site_fact_def WHERE key = 'landlord_fire_certificate'")).toBe(0);
    expect(tpl('FS-065').legal_ref).not.toMatch(/Denver|Los Angeles|San Francisco/);
    expect(tpl('FS-065').category).toBe('F. El Paso TX – OSHA / NFPA');
    expect(tpl('HS-012').legal_ref).not.toMatch(/California|Colorado/);
    expect(tpl('FS-078').asset_condition).toBeNull();
    expect(tpl('FS-069').asset_condition).toBe('has_fdas');
    expect(n("SELECT COUNT(*) n FROM task_template WHERE asset_condition LIKE '%landlord%'")).toBe(0);
    expect(n("SELECT COUNT(*) n FROM site WHERE asset_flags LIKE '%landlord%'")).toBe(0);
    const wc = db.prepare("SELECT options, notes FROM site_fact_def WHERE key = 'workers_comp_status'").get() as any;
    expect(wc.options + wc.notes).not.toMatch(/CA|CO\b/);
    expect((db.prepare("SELECT value FROM site_setting WHERE site_id = 'BDG' AND key = 'workers_comp_status'").get() as any).value).toBe('AU certificate on file: Qld WorkCover');
    expect(n("SELECT COUNT(*) n FROM site_fact_def WHERE notes LIKE '%Denver%' OR notes LIKE '%California%' OR sites LIKE '%SFO%'")).toBe(0);

    expect(n("SELECT COUNT(*) n FROM task_instance WHERE site_id = 'ELP' AND state <> 'Superseded'")).toBe(elp);
    expect(n('SELECT COUNT(*) n FROM site WHERE active = 1')).toBe(5);
    expect(applyDataUpdates(db)).toEqual([]); // runs once
    expect(getSetting(db, 'data_updates', [])).toEqual(ALL);
  });

  it('keeps a removed site hidden when it has recorded work, so the record is not lost', () => {
    oldLayout();
    const one = db.prepare("SELECT id FROM task_instance WHERE site_id = 'SFO' AND state = 'Planned' LIMIT 1").get() as { id: number };
    db.prepare("UPDATE task_instance SET state = 'Done', completed_on = '2026-12-01' WHERE id = ?").run(one.id);
    applyDataUpdates(db);
    expect((db.prepare("SELECT active FROM site WHERE id = 'SFO'").get() as any).active).toBe(0);
    expect(n("SELECT COUNT(*) n FROM task_instance WHERE site_id = 'SFO'")).toBe(1);
    expect(n("SELECT COUNT(*) n FROM site WHERE id = 'DEN'")).toBe(0);
  });

  it('a device that had San Ramon and Columbus from the earlier update is cleaned too', () => {
    oldLayout();
    db.prepare(`INSERT INTO site(id, name, country, jurisdiction, type, address, timezone, compliance_year_start_month, asset_flags, onboarding_complete)
      VALUES ('CMH', 'Columbus', 'US', 'US_FED', 'Office', 'TBC', 'America/New_York', 1, '{"landlord_maintains_building":true}', 0)`).run();
    db.prepare("UPDATE site SET name = 'San Ramon' WHERE id = 'SFO'").run();
    db.prepare("INSERT INTO setting(key, value) VALUES ('data_updates', '[\"2026-12-us-offices\"]')").run();
    generateForSite(db, 'CMH', { from: FROM });
    expect(applyDataUpdates(db)).toEqual(ALL.slice(1));
    expect(n("SELECT COUNT(*) n FROM site WHERE id IN ('SFO','CMH')")).toBe(0);
  });
});
