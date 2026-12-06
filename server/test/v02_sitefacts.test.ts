// v0.2 pack: site facts (SiteSetting), Pending configuration, additional intervals, frequency from site setting. Acceptance 12.
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import request from 'supertest';
import { freshDb, ctxFor, HSEQ, BDG_LEAD, memStorage, userId } from './helpers.js';
import { generateForSite, listInstances } from '../src/schedule.js';
import { startTask, markNotApplicable } from '../src/tasks.js';
import { setSiteFact, listSiteFacts } from '../src/sitefacts.js';
import { dashboard } from '../src/dashboard.js';
import { setRoles } from '../src/library.js';
import { plan, periodLabel, FREQUENCIES } from '../src/recurrence.js';
import { createApp } from '../src/app.js';
import type { DB } from '../src/db.js';

const FROM = '2026-12-06';
const seed = (f: string) => JSON.parse(fs.readFileSync(path.join(__dirname, '../../docs/seed', f), 'utf8'));
let db: DB;
beforeEach(() => { db = freshDb(); process.env.TODAY = FROM; });
afterEach(() => { delete process.env.TODAY; });
const inst = (site: string, tpl: string, today = FROM) => listInstances(db, null, { site, templateId: tpl }, today);
const answer = (site: string, key: string, value: string) => setSiteFact(db, ctxFor(db, HSEQ), site, key, value, 'Test: site walk-through 2026-12-06');
const count = (rows: { frequency_code: string }[]) => rows.reduce((m, r) => ({ ...m, [r.frequency_code]: (m[r.frequency_code] ?? 0) + 1 }), {} as Record<string, number>);

describe('v0.2 seed', () => {
  it('loads 88 fire + 95 HSE tasks, the site-fact catalogue, and the new flags', () => {
    const c = db.prepare("SELECT module, COUNT(*) n, SUM(flag = 'site_fact_needed') f, SUM(flag = 'verify') v FROM task_template GROUP BY module ORDER BY module").all() as any[];
    expect(c).toEqual([{ module: 'fire', n: 88, f: 18, v: 0 }, { module: 'hse', n: 95, f: 17, v: 0 }]);
    const cat = seed('site_facts.json');
    const defs = db.prepare('SELECT kind, COUNT(*) n FROM site_fact_def GROUP BY kind ORDER BY kind').all() as any[];
    expect(defs).toEqual([{ kind: 'setting', n: cat.related_settings.length }, { kind: 'site_fact', n: cat.site_facts.length }]);
    // nothing answered out of the box: no fact is hard-coded
    expect((db.prepare('SELECT COUNT(*) n FROM site_setting WHERE value IS NOT NULL').get() as any).n).toBe(0);
    const t = db.prepare("SELECT additional_intervals, frequency_from_site_setting, site_fact_keys FROM task_template WHERE id = 'FS-075'").get() as any;
    expect(JSON.parse(t.additional_intervals)).toEqual(['M', 'A']);
    expect(t.frequency_from_site_setting).toBe('fire_pump_driver');
    expect(JSON.parse((db.prepare("SELECT site_fact_keys k FROM task_template WHERE id = 'FS-087'").get() as any).k)).toEqual(['adopted_fire_code_and_drill_rule', 'landlord_fire_certificate']);
  });
  it('knows the new frequency codes 2M, 3M, 2Y and 10Y', () => {
    for (const c of ['2M', '3M', '2Y', '10Y']) expect(FREQUENCIES).toHaveProperty(c);
    expect(periodLabel('2027-04-30', { frequency_code: '2M', anchor: 'calendar' })).toBe('2027-B2');
    expect(plan({ template: { frequency_code: '10Y', anchor: 'service' }, from: FROM, to: '2027-12-05', lastCompletedOn: '2017-05-01', complianceYearStartMonth: 7 }).map((o) => o.due_date)).toEqual(['2027-05-01']);
    expect(plan({ template: { frequency_code: '2Y', anchor: 'calendar' }, from: FROM, to: '2029-12-05', complianceYearStartMonth: 7 }).map((o) => o.due_date)).toEqual(['2027-06-30', '2029-06-30']);
  });
});

describe('AC12 site facts drive tasks', () => {
  it('unanswered fact: one Pending configuration placeholder with the missing keys; it cannot be worked', () => {
    generateForSite(db, 'BDG', { from: FROM });
    const rows = inst('BDG', 'FS-001');
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ state: 'Pending configuration', status: 'Pending configuration', flag: 'site_fact_needed', missing_facts: ['occupier'] });
    expect(() => startTask(db, ctxFor(db, BDG_LEAD), rows[0].id)).toThrow(/Site fact needed.*occupier/);
    // never turns Overdue while pending
    expect(inst('BDG', 'FS-001', '2027-09-01')[0].status).toBe('Pending configuration');
  });
  it('pending tasks do not count in compliance %, overdue or due-next-30', () => {
    generateForSite(db, 'BDG', { from: FROM });
    const ctx = ctxFor(db, HSEQ);
    const d = dashboard(db, ctx, { site: 'BDG' }, '2027-08-01') as any;
    expect(d.global.pending_configuration).toBeGreaterThan(0);
    const pendingIds = new Set(listInstances(db, null, { site: 'BDG' }).filter((i) => i.state === 'Pending configuration').map((i) => i.id));
    const all = listInstances(db, null, { site: 'BDG' }, '2027-08-01');
    const overdue = all.filter((i) => i.status === 'Overdue');
    expect(overdue.some((i) => pendingIds.has(i.id))).toBe(false);
    expect(d.global.overdue).toBe(overdue.length);
    expect(d.site_facts_needed).toBe(listSiteFacts(db, ctx, { site: 'BDG', unanswered: true }).length);
  });
  it('only HSEQ (or a nominated site-fact admin) sets a fact, the source is recorded, and the schedule follows', () => {
    generateForSite(db, 'BDG', { from: FROM });
    expect(() => setSiteFact(db, ctxFor(db, BDG_LEAD), 'BDG', 'occupier', 'Aletek (tenant)', 'Lease')).toThrow(/HSEQ/);
    expect(() => setSiteFact(db, ctxFor(db, HSEQ), 'BDG', 'occupier', 'Aletek (tenant)', '')).toThrow(/source/);
    expect(() => setSiteFact(db, ctxFor(db, HSEQ), 'BDG', 'occupier', 'Tenant', 'Lease')).toThrow(/one of/);
    expect(() => setSiteFact(db, ctxFor(db, HSEQ), 'ELP', 'occupier', 'Aletek (tenant)', 'Lease')).toThrow(/does not apply/);
    const before = dashboard(db, ctxFor(db, HSEQ), { site: 'BDG' }).site_facts_needed;
    const row = answer('BDG', 'occupier', 'Aletek (tenant)') as any;
    expect(row).toMatchObject({ value: 'Aletek (tenant)', answered_by: userId(db, HSEQ) });
    expect(row.source).toMatch(/site walk-through/);
    generateForSite(db, 'BDG', { from: FROM });
    expect(inst('BDG', 'FS-001').map((i) => `${i.state}:${i.due_date}`)).toEqual(['Planned:2027-06-30']);
    expect(dashboard(db, ctxFor(db, HSEQ), { site: 'BDG' }).site_facts_needed).toBe(before - 1);
    const log = db.prepare("SELECT change FROM audit_log WHERE entity = 'site_setting' AND entity_id = 'BDG:occupier'").get() as any;
    expect(log.change).toContain('site walk-through');
    // a nominated admin at the site can also set facts
    setRoles(db, ctxFor(db, HSEQ), userId(db, BDG_LEAD), [{ site_id: 'BDG', role_code: 'SITE_LEAD' }, { site_id: 'BDG', role_code: 'SITE_FACT_ADMIN' }]);
    expect(setSiteFact(db, ctxFor(db, BDG_LEAD), 'BDG', 'normal_headcount', '42', 'Payroll Nov 2026')).toMatchObject({ value: '42' });
  });
  it('"Not yet checked" is still unanswered; an off answer retires the task; N/A by HSEQ is allowed while pending', () => {
    generateForSite(db, 'RUT', { from: FROM });
    answer('RUT', 'nger_thresholds_met', 'Not yet checked');
    generateForSite(db, 'RUT', { from: FROM });
    expect(inst('RUT', 'HS-029').map((i) => i.state)).toEqual(['Pending configuration']);
    answer('RUT', 'nger_thresholds_met', 'Below thresholds');
    generateForSite(db, 'RUT', { from: FROM });
    expect(inst('RUT', 'HS-029')).toHaveLength(0);
    const p = inst('RUT', 'HS-028')[0];
    expect(markNotApplicable(db, ctxFor(db, HSEQ), p.id, 'Site closes March 2027')!.state).toBe('Not applicable');
  });
  it('setting a fact over HTTP regenerates the site', async () => {
    generateForSite(db, 'ELP', { from: FROM });
    const app = createApp(db, { storage: memStorage(), authMode: 'dev', transport: { name: 'test', send: async () => {} } });
    const hseq = String(userId(db, HSEQ));
    const list = await request(app).get('/api/site-facts?site=ELP&unanswered=1').set('x-user-id', hseq);
    expect(list.status).toBe(200);
    expect(list.body.find((r: any) => r.key === 'osha_300a_certifier')).toMatchObject({ needed: true, pending_tasks: 1 });
    const lead = await request(app).put('/api/site-facts/ELP/osha_300a_certifier').set('x-user-id', String(userId(db, BDG_LEAD))).send({ value: 'COO (name): X', source: 'x' });
    expect(lead.status).toBe(403);
    const r = await request(app).put('/api/site-facts/ELP/osha_300a_certifier').set('x-user-id', hseq).send({ value: 'COO (name): A. Example', source: 'Board minute 2026-11' });
    expect(r.status).toBe(200);
    expect(inst('ELP', 'HS-084').map((i) => `${i.state}:${i.due_date}`)).toEqual(['Planned:2027-02-01']);
  });
});

describe('additional_intervals: each cadence is its own series', () => {
  it('FS-035 sprinklers (AU): M + 6M + A + 5Y once installed; no duplicates on re-run', () => {
    generateForSite(db, 'RUT', { from: FROM });
    expect(inst('RUT', 'FS-035').map((i) => i.missing_facts)).toEqual([['has_sprinklers_au']]);
    answer('RUT', 'has_sprinklers_au', 'Yes');
    generateForSite(db, 'RUT', { from: FROM });
    const rows = inst('RUT', 'FS-035');
    expect(count(rows)).toEqual({ M: 12, '6M': 2, A: 1, '5Y': 1 });
    expect(new Set(rows.map((r) => r.period_label)).size).toBe(rows.length);
    expect(generateForSite(db, 'RUT', { from: FROM }).created).toBe(0);
    answer('RUT', 'has_sprinklers_au', 'No');
    generateForSite(db, 'RUT', { from: FROM });
    expect(inst('RUT', 'FS-035')).toHaveLength(0);
  });
  it('FS-036 hydrants include the 10-yearly series; HS-058 RCD adds an annual trip-time test', () => {
    answer('PER', 'has_hydrants_au', 'Yes');
    generateForSite(db, 'PER', { from: FROM });
    expect(Object.keys(count(inst('PER', 'FS-036'))).sort()).toEqual(['10Y', '5Y', '6M', 'A', 'M']);
    expect(count(inst('PER', 'HS-058'))).toEqual({ '6M': 2, A: 1 });
  });
});

describe('frequency_from_site_setting', () => {
  it('HS-057 test and tag follows electrical_environment and re-plans when it changes', () => {
    generateForSite(db, 'MKY', { from: FROM });
    expect(inst('MKY', 'HS-057').map((i) => i.state)).toEqual(['Pending configuration']);
    answer('MKY', 'electrical_environment', 'Office / low-risk');
    generateForSite(db, 'MKY', { from: FROM });
    expect(count(inst('MKY', 'HS-057'))).toEqual({ '5Y': 1 });
    answer('MKY', 'electrical_environment', 'Construction / demolition');
    generateForSite(db, 'MKY', { from: FROM });
    expect(count(inst('MKY', 'HS-057'))).toEqual({ '3M': 4 });
    answer('MKY', 'electrical_environment', 'Factory / workshop / manufacture');
    generateForSite(db, 'MKY', { from: FROM });
    expect(count(inst('MKY', 'HS-057'))).toEqual({ '6M': 2 });
  });
  it('FS-075 fire pump: diesel weekly + annual, electric monthly + annual, none = no task', () => {
    answer('ELP', 'has_fire_pump_elp', 'Yes — diesel driver');
    generateForSite(db, 'ELP', { from: FROM });
    expect(count(inst('ELP', 'FS-075'))).toEqual({ W: 53, A: 1 });
    answer('ELP', 'has_fire_pump_elp', 'Yes — electric driver');
    generateForSite(db, 'ELP', { from: FROM });
    expect(count(inst('ELP', 'FS-075'))).toEqual({ M: 12, A: 1 });
    answer('ELP', 'has_fire_pump_elp', 'No fire pump');
    generateForSite(db, 'ELP', { from: FROM });
    expect(inst('ELP', 'FS-075')).toHaveLength(0);
  });
  it('FS-068 employee alarm: not supervised = every 2 months; supervised = no OSHA default interval', () => {
    answer('DEN', 'alarm_supervised', 'No — not supervised');
    generateForSite(db, 'DEN', { from: FROM });
    expect(inst('DEN', 'FS-068').map((i) => i.due_date)).toEqual(['2026-12-31', '2027-02-28', '2027-04-30', '2027-06-30', '2027-08-31', '2027-10-31']);
    answer('DEN', 'alarm_supervised', 'Yes — supervised (1910.165(d)(4))');
    generateForSite(db, 'DEN', { from: FROM });
    expect(inst('DEN', 'FS-068')).toHaveLength(0);
  });
});
