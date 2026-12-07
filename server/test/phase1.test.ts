// Acceptance criteria 1-5 (Phase 0-1)
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { freshDb, ctxFor, HSEQ, BDG_LEAD, memStorage, file, userId } from './helpers.js';
import { generateForSite, listInstances } from '../src/schedule.js';
import { createSite, updateSite, setBaseline } from '../src/library.js';
import { completeTask, changeDueDate, startTask } from '../src/tasks.js';
import { addEvidence } from '../src/evidence.js';
import { displayStatus, plan } from '../src/recurrence.js';
import { setSiteFact } from '../src/sitefacts.js';
import { scanNotifications } from '../src/notifications.js';
import type { DB } from '../src/db.js';

const FROM = '2026-12-06';
let db: DB;
beforeEach(() => { db = freshDb(); process.env.TODAY = FROM; });
afterEach(() => { delete process.env.TODAY; });

const inst = (site: string, tpl: string, today = FROM) => listInstances(db, null, { site, templateId: tpl }, today);

describe('AC1 sites and library seed', () => {
  it('loads 8 sites with jurisdiction tags and 88 fire + 95 HSE tasks', () => {
    const sites = db.prepare('SELECT id, jurisdiction FROM site ORDER BY id').all() as any[];
    expect(sites.map((s) => `${s.id}:${s.jurisdiction}`)).toEqual(['BDG:QLD', 'CMH:US_FED', 'DEN:US_FED', 'ELP:TX_US_FED', 'MKY:QLD', 'PER:WA', 'RUT:NSW', 'SFO:US_FED']);
    const c = db.prepare('SELECT module, COUNT(*) AS n FROM task_template GROUP BY module ORDER BY module').all() as any[];
    expect(c).toEqual([{ module: 'fire', n: 88 }, { module: 'hse', n: 95 }]);
  });
  it('admin can create a site with jurisdiction tag and asset flags; non-admin cannot', () => {
    createSite(db, ctxFor(db, HSEQ), { id: 'TST', name: 'Test', country: 'AU', jurisdiction: 'NSW', asset_flags: { has_sprinklers: true } });
    expect(JSON.parse((db.prepare("SELECT asset_flags FROM site WHERE id='TST'").get() as any).asset_flags)).toEqual({ has_sprinklers: true });
    expect(() => createSite(db, ctxFor(db, BDG_LEAD), { id: 'TSB', name: 'x', country: 'AU', jurisdiction: 'QLD' })).toThrow(/HSEQ/);
    expect(() => createSite(db, ctxFor(db, HSEQ), { id: 'TSC', name: 'x', country: 'AU', jurisdiction: 'VIC' })).toThrow(/jurisdiction/);
  });
});

describe('AC2 generate year', () => {
  it('monthly: 12 month-end instances; quarterly: 4; weekly 53', () => {
    generateForSite(db, 'BDG', { from: FROM });
    expect(inst('BDG', 'FS-024').map((i) => i.due_date)).toEqual(['2026-12-31', '2027-01-31', '2027-02-28', '2027-03-31', '2027-04-30', '2027-05-31', '2027-06-30', '2027-07-31', '2027-08-31', '2027-09-30', '2027-10-31', '2027-11-30']);
    expect(inst('BDG', 'FS-045').map((i) => `${i.period_label}:${i.due_date}`)).toEqual(['2026-Q4:2026-12-31', '2027-Q1:2027-03-31', '2027-Q2:2027-06-30', '2027-Q3:2027-09-30']);
    expect(inst('BDG', 'HS-013').length).toBe(53); // Sundays 2026-12-06 .. 2027-12-05
  });
  it('annual tasks fall due at the end of the site compliance year (AU 30 Jun, US 31 Dec)', () => {
    generateForSite(db, 'BDG', { from: FROM });
    generateForSite(db, 'ELP', { from: FROM });
    expect(inst('BDG', 'HS-007').map((i) => i.due_date)).toEqual(['2027-06-30']);
    expect(inst('ELP', 'HS-007').map((i) => i.due_date)).toEqual(['2026-12-31']);
  });
  it('fixed statutory dates: OSHA 300A posting 1 Feb, EPCRA Tier II 1 Mar, ITA 2 Mar', () => {
    generateForSite(db, 'ELP', { from: FROM });
    expect(inst('ELP', 'HS-084').map((i) => i.due_date)).toEqual(['2027-02-01']);
    expect(inst('ELP', 'HS-030').map((i) => i.due_date)).toEqual(['2027-03-01']);
    expect(inst('ELP', 'HS-085').map((i) => i.due_date)).toEqual(['2027-03-02']);
  });
  it('service-based tasks roll from the last service date (anchor + n x interval)', () => {
    setBaseline(db, ctxFor(db, HSEQ), 'FS-025', 'BDG', '2026-09-15');
    generateForSite(db, 'BDG', { from: FROM });
    expect(inst('BDG', 'FS-025').map((i) => i.due_date)).toEqual(['2027-03-15', '2027-09-15']);
  });
  it('re-running creates no duplicates', () => {
    const a = generateForSite(db, 'BDG', { from: FROM });
    const b = generateForSite(db, 'BDG', { from: FROM });
    expect(a.created).toBeGreaterThan(100);
    expect(b.created).toBe(0);
    const n = (db.prepare("SELECT COUNT(*) AS n FROM task_instance WHERE site_id='BDG'").get() as any).n;
    generateForSite(db, 'BDG', { from: '2027-01-15' });
    const dupes = db.prepare("SELECT template_id, period_label, COUNT(*) c FROM task_instance WHERE state <> 'Superseded' GROUP BY template_id, site_id, period_label HAVING c > 1").all();
    expect(dupes).toEqual([]);
    expect((db.prepare("SELECT COUNT(*) AS n FROM task_instance WHERE site_id='BDG'").get() as any).n).toBeGreaterThan(n);
  });
  it('completing a service task re-rolls the next due date from the completion date', async () => {
    const lead = ctxFor(db, BDG_LEAD);
    setBaseline(db, ctxFor(db, HSEQ), 'FS-025', 'BDG', '2026-09-15');
    generateForSite(db, 'BDG', { from: FROM });
    process.env.TODAY = '2027-03-01';
    const first = inst('BDG', 'FS-025', '2027-03-01')[0];
    await addEvidence(db, memStorage(), lead, { task_instance_id: first.id }, file('service.pdf', 'application/pdf'), { type: 'report' });
    completeTask(db, lead, first.id, { result: 'Pass', completed_on: '2027-03-01' });
    expect(inst('BDG', 'FS-025', '2027-03-01').filter((i) => i.state !== 'Done').map((i) => i.due_date)).toEqual(['2027-09-01']);
    const old = db.prepare("SELECT state FROM task_instance WHERE template_id='FS-025' AND site_id='BDG' AND due_date='2027-09-15'").get() as any;
    expect(old.state).toBe('Superseded');
  });
});

describe('AC3 applicability', () => {
  it('tasks only appear for sites in their list', () => {
    for (const s of ['BDG', 'MKY', 'RUT', 'PER', 'ELP', 'DEN', 'SFO', 'CMH']) generateForSite(db, s, { from: FROM });
    const rows = listInstances(db, null, {});
    const tpl = new Map((db.prepare('SELECT id, sites FROM task_template').all() as any[]).map((t) => [t.id, JSON.parse(t.sites)]));
    expect(rows.length).toBeGreaterThan(1000);
    for (const r of rows) expect(tpl.get(r.template_id)).toContain(r.site_id);
    expect(rows.some((r) => r.template_id === 'FS-017' && r.site_id !== 'RUT')).toBe(false);
    expect(rows.some((r) => r.template_id === 'HS-030' && r.site_id !== 'ELP')).toBe(false);
  });
  it('asset-gated tasks never appear while the flag is off; turning a flag off supersedes untouched instances', () => {
    generateForSite(db, 'RUT', { from: FROM });
    expect(inst('RUT', 'FS-029')).toHaveLength(0); // hose reels not installed
    updateSite(db, ctxFor(db, HSEQ), 'RUT', { asset_flags: { has_hose_reels: true } });
    generateForSite(db, 'RUT', { from: FROM });
    expect(inst('RUT', 'FS-029').length).toBeGreaterThan(0);
    updateSite(db, ctxFor(db, HSEQ), 'RUT', { asset_flags: {} });
    expect(inst('RUT', 'FS-029')).toHaveLength(0);
    expect(() => updateSite(db, ctxFor(db, BDG_LEAD), 'BDG', { asset_flags: { has_lift: true } })).toThrow(/HSEQ/);
  });
});

describe('AC4 overdue, locked statutory dates, escalation', () => {
  it('status moves to Overdue the day after the due date', () => {
    const base = { state: 'Planned', due_date: '2027-01-31', window_open_date: '2027-01-01', frequency_code: 'M' as const };
    expect(displayStatus(base, '2026-12-20')).toBe('Not started');
    expect(displayStatus(base, '2027-01-10')).toBe('Open');
    expect(displayStatus(base, '2027-01-25')).toBe('Due soon');
    expect(displayStatus(base, '2027-01-31')).toBe('Due soon');
    expect(displayStatus(base, '2027-02-01')).toBe('Overdue');
    expect(displayStatus({ ...base, state: 'Done' }, '2027-02-01')).toBe('Done');
  });
  it('statutory due dates cannot be moved without a reason; non-statutory can', () => {
    generateForSite(db, 'BDG', { from: FROM });
    const lead = ctxFor(db, BDG_LEAD);
    const stat = inst('BDG', 'FS-001')[0];
    expect(stat.statutory).toBe(1);
    expect(() => changeDueDate(db, lead, stat.id, '2027-07-15')).toThrow(/reason/);
    expect(changeDueDate(db, lead, stat.id, '2027-07-15', 'Building handover delayed – agreed with FSA')!.due_date).toBe('2027-07-15');
    const non = inst('BDG', 'FS-054')[0];
    expect(non.statutory).toBe(0);
    expect(changeDueDate(db, lead, non.id, '2027-05-01')!.due_date).toBe('2027-05-01');
    const audit = db.prepare("SELECT change FROM audit_log WHERE entity='task_instance' AND entity_id = ?").all(String(stat.id)) as any[];
    expect(audit.some((a) => a.change.includes('Building handover delayed'))).toBe(true);
  });
  it('overdue statutory tasks escalate to the HSEQ Manager after 7 days', () => {
    setSiteFact(db, ctxFor(db, HSEQ), 'ELP', 'osha_300a_certifier', 'COO (name): A. Example', 'Test fixture');
    generateForSite(db, 'ELP', { from: FROM });
    const t = inst('ELP', 'HS-084')[0]; // due 2027-02-01
    const hseq = userId(db, HSEQ);
    const esc = () => db.prepare("SELECT * FROM notification WHERE kind='escalation' AND user_id = ? AND task_instance_id = ?").all(hseq, t.id);
    scanNotifications(db, '2027-02-08'); // 7 days overdue
    expect(esc()).toHaveLength(0);
    scanNotifications(db, '2027-02-09'); // 8 days overdue
    expect(esc()).toHaveLength(1);
    scanNotifications(db, '2027-02-10');
    expect(esc()).toHaveLength(1); // deduplicated
  });
});

describe('AC5 evidence before Done; certificate expiry', () => {
  it('cannot mark Done without the minimum evidence', async () => {
    generateForSite(db, 'BDG', { from: FROM });
    const lead = ctxFor(db, BDG_LEAD);
    const t = inst('BDG', 'HS-001')[0];
    expect(() => completeTask(db, lead, t.id, { result: 'Pass' })).toThrow(/minimum evidence/);
    startTask(db, lead, t.id);
    expect(listInstances(db, null, { templateId: 'HS-001', site: 'BDG' }, '2026-12-20')[0].status).toBe('Awaiting evidence');
    await addEvidence(db, memStorage(), lead, { task_instance_id: t.id }, file(), { type: 'photo' });
    const r = completeTask(db, lead, t.id, { result: 'Pass', completed_on: FROM });
    expect(r.task!.state).toBe('Done');
    const ev = db.prepare('SELECT locked FROM evidence WHERE task_instance_id = ?').get(t.id) as any;
    expect(ev.locked).toBe(1);
  });
  it('certificates must carry an expiry; certificate-required tasks need one; expiry reminders fire at 60/30 days', async () => {
    const hseq = ctxFor(db, HSEQ);
    setSiteFact(db, hseq, 'BDG', 'workers_comp_status', 'AU/CA/CO certificate on file', 'Test fixture');
    generateForSite(db, 'BDG', { from: FROM });
    const t = inst('BDG', 'HS-012')[0]; // workers comp certificate
    await expect(addEvidence(db, memStorage(), hseq, { task_instance_id: t.id }, file('cert.pdf', 'application/pdf'), { type: 'certificate' })).rejects.toThrow(/expiry/);
    await addEvidence(db, memStorage(), hseq, { task_instance_id: t.id }, file('photo.jpg'), { type: 'photo' });
    expect(() => completeTask(db, hseq, t.id, { result: 'Pass' })).toThrow(/certificate/);
    await addEvidence(db, memStorage(), hseq, { task_instance_id: t.id }, file('cert.pdf', 'application/pdf'), { type: 'certificate', expires_on: '2027-06-30' });
    completeTask(db, hseq, t.id, { result: 'Pass' });
    scanNotifications(db, '2027-04-15'); // 76 days out: nothing
    expect(db.prepare("SELECT * FROM notification WHERE kind='evidence_expiring'").all()).toHaveLength(0);
    scanNotifications(db, '2027-05-05'); // 56 days: 60-day reminder
    scanNotifications(db, '2027-06-05'); // 25 days: 30-day reminder
    const n = db.prepare("SELECT dedupe_key FROM notification WHERE kind='evidence_expiring' ORDER BY id").all() as any[];
    expect(n.map((x) => x.dedupe_key.split(':').slice(1).join(':'))).toEqual(expect.arrayContaining([expect.stringMatching(/cert:\d+:60/), expect.stringMatching(/cert:\d+:30/)]));
  });
});

describe('recurrence engine edge cases', () => {
  it('clamps month ends and keeps month-end anchoring', () => {
    const o = plan({ template: { frequency_code: 'M', anchor: 'calendar' }, from: '2027-01-15', to: '2027-04-30', complianceYearStartMonth: 7 });
    expect(o.map((x) => x.due_date)).toEqual(['2027-01-31', '2027-02-28', '2027-03-31', '2027-04-30']);
  });
  it('5-yearly with history rolls from the last test', () => {
    const o = plan({ template: { frequency_code: '5Y', anchor: 'service' }, from: '2026-12-06', to: '2027-12-05', lastCompletedOn: '2022-03-10', complianceYearStartMonth: 7 });
    expect(o.map((x) => x.due_date)).toEqual(['2027-03-10']);
  });
  it('an overdue service occurrence before today is kept (once)', () => {
    const o = plan({ template: { frequency_code: '6M', anchor: 'service' }, from: '2026-12-06', to: '2027-12-05', lastCompletedOn: '2026-01-10', complianceYearStartMonth: 7 });
    expect(o.map((x) => x.due_date)).toEqual(['2026-07-10', '2027-01-10', '2027-07-10']);
  });
});
