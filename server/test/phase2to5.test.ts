// Acceptance criteria 6-12
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import ExcelJS from 'exceljs';
import request from 'supertest';
import { freshDb, ctxFor, HSEQ, BDG_LEAD, ELP_SUP, CONTRACTOR, AUDITOR, WARDEN, memStorage, file, userId } from './helpers.js';
import { generateForSite, listInstances } from '../src/schedule.js';
import { completeTask } from '../src/tasks.js';
import { addEvidence } from '../src/evidence.js';
import { updateAction, createAction } from '../src/actions.js';
import { answerQuestion, completeInspection, createInspection, getInspection, importInspection, raiseQuestionAction } from '../src/inspections.js';
import { score } from '../src/scoring.js';
import { yearGrid } from '../src/dashboard.js';
import { excelWorkbook, inspectionHtml } from '../src/exports.js';
import { graphTransport, scanNotifications, sendDigests } from '../src/notifications.js';
import { clearVerify, updateTemplate } from '../src/library.js';
import { createApp } from '../src/app.js';
import type { DB } from '../src/db.js';

const FROM = '2026-12-06';
const fixture = (f: string) => JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', f), 'utf8'));
let db: DB;
beforeEach(() => { db = freshDb(); process.env.TODAY = FROM; });
afterEach(() => { delete process.env.TODAY; });
const allSites = () => { for (const s of ['BDG', 'MKY', 'RUT', 'PER', 'ELP', 'DEN', 'LAX', 'SFO']) generateForSite(db, s, { from: FROM }); };

describe('AC6 actions from failures and No answers; independent closure', () => {
  it('a failed task result raises an Action with owner, priority and due date', async () => {
    generateForSite(db, 'BDG', { from: FROM });
    const lead = ctxFor(db, BDG_LEAD);
    const t = listInstances(db, null, { site: 'BDG', templateId: 'FS-024' })[0];
    await addEvidence(db, memStorage(), lead, { task_instance_id: t.id }, file(), { type: 'photo' });
    const r = completeTask(db, lead, t.id, { result: 'Fail', notes: 'Extinguisher E-12 missing tag' });
    const a = db.prepare('SELECT * FROM action WHERE id = ?').get(r.actionId) as any;
    expect(a).toMatchObject({ source: 'task', status: 'To do', priority: 'Medium', site_id: 'BDG' });
    expect(a.assignee).toBeTruthy();
    expect(a.due_date).toBe('2027-01-05'); // Medium = 30 days
  });
  it("a 'No' answer raises an Action; closure needs evidence and a different verifier", () => {
    const hseq = ctxFor(db, HSEQ);
    const lead = ctxFor(db, BDG_LEAD);
    const insp = createInspection(db, hseq, { site_id: 'BDG', template: 'fire_audit' });
    const q = insp.questions.find((x: any) => x.code === '22.1');
    const { action } = answerQuestion(db, hseq, q.id, { answer: 'No', comment: 'Toaster on stove', action: { priority: 'High' } });
    expect(action).toMatchObject({ priority: 'High', due_date: '2026-12-13', status: 'To do', assignee: userId(db, BDG_LEAD) });
    expect(() => updateAction(db, lead, action!.id, { status: 'Done' })).toThrow(/Closure evidence/);
    updateAction(db, lead, action!.id, { status: 'Done', closure_evidence: 'Toaster relocated; photo on file', root_cause: 'No designated appliance area' });
    expect(() => updateAction(db, lead, action!.id, { status: 'Verified' })).toThrow(/other than the assignee/);
    const v = updateAction(db, hseq, action!.id, { status: 'Verified' });
    expect(v).toMatchObject({ status: 'Verified', verified_by: userId(db, HSEQ) });
    expect(() => updateAction(db, hseq, action!.id, { status: 'In progress' })).toThrow(/closed/);
  });
  it('repeat findings on the same question in the previous audit are flagged', () => {
    const hseq = ctxFor(db, HSEQ);
    const a1 = createInspection(db, hseq, { site_id: 'MKY', template: 'hse_audit', conducted_on: '2025-04-10' });
    answerQuestion(db, hseq, a1.questions.find((q: any) => q.code === '8.21').id, { answer: 'No', comment: 'Damaged trolley' });
    const a2 = createInspection(db, hseq, { site_id: 'MKY', template: 'hse_audit', conducted_on: '2026-04-16' });
    const { action } = answerQuestion(db, hseq, a2.questions.find((q: any) => q.code === '8.21').id, { answer: 'No', comment: 'Trolley still not removed' });
    expect(action!.repeat_of_action_id).toBeTruthy();
  });
});

describe('AC7 scoring reproduces the example reports', () => {
  it('Bundaberg fire audit: 42 / 45 (93.33%)', () => {
    const r = importInspection(db, ctxFor(db, HSEQ), { ...fixture('example_fire_bundaberg.json'), template: 'fire_audit' });
    expect(r.score.overall).toMatchObject({ yes: 42, total: 45, pct: 93.33 });
    expect(r.actions).toHaveLength(4);
    const sec = Object.fromEntries(r.score.sections.map((s: any) => [s.id, s]));
    expect(sec['5']).toMatchObject({ yes: 0, total: 1 });
    expect(sec['7'].pct).toBeNull(); // all N/A → shows N/A, not 0%
    const grp = Object.fromEntries(r.score.groups.map((g: any) => [g.group, `${g.yes}/${g.total}`]));
    expect(grp).toMatchObject({ 'Previous audit': '3/3', 'Means of escape from buildings': '7/8', 'Occupancy limits for buildings': '2/2', 'Maintenance of fire safety installations': '8/9', Miscellaneous: '17/18', 'Record keeping': '5/5' });
    expect(r.score.overall.yes_with_action).toBe(1); // 15.1 Yes + hydrant action
  });
  it('Mackay HSE audit: 145 / 145 (100%) with 18 actions on 16 questions all answered Yes', () => {
    const r = importInspection(db, ctxFor(db, HSEQ), { ...fixture('example_hse_mackay.json'), template: 'hse_audit' });
    expect(r.score.overall).toMatchObject({ yes: 145, total: 145, pct: 100, flagged: 0 });
    expect(r.actions).toHaveLength(18);
    expect(r.score.overall.yes_with_action).toBe(16);
  });
  it('rule: Yes / (Yes + No), N/A excluded', () => {
    const q = (answer: any) => ({ section_id: 's', section_title: 's', section_group: 'g', code: Math.random().toString(), answer });
    expect(score([q('Yes'), q('Yes'), q('No'), q('N/A')]).overall).toMatchObject({ yes: 2, total: 3, pct: 66.67 });
    expect(score([q('N/A')]).overall.pct).toBeNull();
  });
  it('consistency check: chemical risk assessment cannot be N/A when the register exists', () => {
    const hseq = ctxFor(db, HSEQ);
    const i = createInspection(db, hseq, { site_id: 'MKY', template: 'hse_audit' });
    answerQuestion(db, hseq, i.questions.find((q: any) => q.code === '10.1').id, { answer: 'Yes' });
    expect(() => answerQuestion(db, hseq, i.questions.find((q: any) => q.code === '10.3').id, { answer: 'N/A' })).toThrow(/cannot be N\/A/);
  });
  it('an inspection cannot be completed with unanswered questions', () => {
    const hseq = ctxFor(db, HSEQ);
    const i = createInspection(db, hseq, { site_id: 'BDG', template: 'fire_audit' });
    expect(() => completeInspection(db, hseq, i.id)).toThrow(/Answer every question/);
  });
});

describe('AC8 year grid', () => {
  it('filters by site, jurisdiction, role and frequency and builds 600+ instances in under 2 s', () => {
    allSites();
    const hseq = ctxFor(db, HSEQ);
    const t0 = performance.now();
    const g = yearGrid(db, hseq, { startYear: 2027, startMonth: 1 }, FROM);
    const ms = performance.now() - t0;
    expect(g.instance_count).toBeGreaterThan(600);
    expect(ms).toBeLessThan(2000);
    expect(g.months).toHaveLength(12);
    const qld = yearGrid(db, hseq, { jurisdiction: 'QLD', startYear: 2027 }, FROM);
    expect(qld.rows.every((r: any) => Object.values(r.cells).every((c: any) => c.sites.every((s: string) => ['BDG', 'MKY'].includes(s))))).toBe(true);
    const fw = yearGrid(db, hseq, { role: 'FIRE_WARDEN', frequency: 'M', startYear: 2027 }, FROM);
    expect(fw.rows.every((r: any) => r.role === 'FIRE_WARDEN' && r.frequency === 'M')).toBe(true);
    expect(fw.rows.length).toBeGreaterThan(0);
  });
});

describe('AC9 exports', () => {
  it('Excel workbook has the five sheets with the section 7 fields', async () => {
    allSites();
    const buf = await excelWorkbook(db, ctxFor(db, HSEQ), { site: 'BDG' });
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buf as any);
    expect(wb.worksheets.map((w) => w.name)).toEqual(['Task library', 'Task instances', 'Action register', 'Annual schedule grid', 'Evidence index']);
    expect(wb.getWorksheet('Task library')!.rowCount).toBe(181);
    const hdr = (n: string) => (wb.getWorksheet(n)!.getRow(1).values as any[]).filter(Boolean);
    expect(hdr('Task instances')).toEqual(expect.arrayContaining(['Site', 'Task ID', 'Due', 'Status', 'Assigned to', 'Evidence files', 'Legal ref']));
    expect(hdr('Action register')).toEqual(expect.arrayContaining(['Priority', 'Status', 'Assignee', 'Due', 'Root cause', 'Closure evidence', 'Repeat of']));
    expect(hdr('Evidence index')).toEqual(expect.arrayContaining(['File', 'Type', 'Uploaded by', 'Expires', 'SHA-256']));
  });
  it('report follows the example layout: title block, actions, sections, sign-off', () => {
    const r = importInspection(db, ctxFor(db, HSEQ), { ...fixture('example_fire_bundaberg.json'), template: 'fire_audit' });
    const html = inspectionHtml(db, ctxFor(db, HSEQ), r.id);
    for (const s of ['Document No.', 'FCFC000073', 'Conducted on', 'Prepared by', 'Personnel', '42 / 45 (93.33%)', 'Flagged items 2', 'Actions 4', 'Maintenance of fire safety installations', 'Sign off', 'Fire blanket in downstairs kitchen'])
      expect(html).toContain(s);
  });
  it('document numbers follow FIRE-<SITE>-<YYYY>-<nnn> / HSE-…', () => {
    const hseq = ctxFor(db, HSEQ);
    expect(createInspection(db, hseq, { site_id: 'MKY', template: 'hse_audit', conducted_on: '2027-03-01' }).doc_no).toBe('HSE-MKY-2027-001');
    expect(createInspection(db, hseq, { site_id: 'MKY', template: 'hse_audit', conducted_on: '2027-09-01' }).doc_no).toBe('HSE-MKY-2027-002');
    expect(createInspection(db, hseq, { site_id: 'BDG', template: 'fire_audit', conducted_on: '2027-03-01' }).doc_no).toBe('FIRE-BDG-2027-001');
  });
});

describe('AC10 notifications via Microsoft Graph; daily digest', () => {
  it('sends due soon / overdue / escalation digests through Graph sendMail', async () => {
    generateForSite(db, 'ELP', { from: FROM });
    scanNotifications(db, '2027-02-10');
    const calls: { url: string; body: any }[] = [];
    const fakeFetch = (async (url: string, init: any) => {
      calls.push({ url, body: init.body });
      if (url.includes('oauth2')) return new Response(JSON.stringify({ access_token: 'tok', expires_in: 3600 }), { status: 200 });
      return new Response(null, { status: 202 });
    }) as any;
    const t = graphTransport({ tenantId: 'tenant', clientId: 'cid', clientSecret: 'sec', sender: 'compliance@example.com' }, fakeFetch);
    const sent = await sendDigests(db, t, { force: true });
    expect(sent).toBeGreaterThan(0);
    const mails = calls.filter((c) => c.url.includes('/sendMail'));
    expect(mails[0].url).toBe('https://graph.microsoft.com/v1.0/users/compliance%40example.com/sendMail');
    const kinds = (db.prepare('SELECT DISTINCT kind FROM notification').all() as any[]).map((k) => k.kind);
    expect(kinds).toEqual(expect.arrayContaining(['overdue', 'escalation', 'due_soon']));
    const hseqMail = mails.map((m) => JSON.parse(m.body)).find((b) => b.message.toRecipients[0].emailAddress.address === HSEQ);
    expect(hseqMail.message.body.content).toContain('escalation');
    expect((db.prepare('SELECT COUNT(*) n FROM notification WHERE sent_on IS NULL').get() as any).n).toBe(0);
  });
  it('quiet hours: digest goes out at 07:00 in the user site time zone only', async () => {
    generateForSite(db, 'ELP', { from: FROM });
    scanNotifications(db, '2027-02-10');
    const sent: string[] = [];
    const t = { name: 'test', send: async (to: string) => { sent.push(to); } };
    await sendDigests(db, t, { now: new Date('2027-02-10T03:00:00Z') }); // 20:00 in El Paso
    expect(sent).not.toContain(ELP_SUP);
    await sendDigests(db, t, { now: new Date('2027-02-10T14:00:00Z') }); // 07:00 MST
    expect(sent).toContain(ELP_SUP);
  });
});

describe('AC11 roles and audit log', () => {
  it('Production Supervisor sees only ELP; contractors only their tasks', () => {
    allSites();
    const elp = listInstances(db, ctxFor(db, ELP_SUP), {});
    expect(elp.length).toBeGreaterThan(0);
    expect(new Set(elp.map((i) => i.site_id))).toEqual(new Set(['ELP']));
    const con = listInstances(db, ctxFor(db, CONTRACTOR), {});
    expect(con.length).toBeGreaterThan(0);
    expect(con.every((i) => i.role_code === 'FIRE_CONTRACTOR' && ['BDG', 'MKY'].includes(i.site_id))).toBe(true);
    const warden = listInstances(db, ctxFor(db, WARDEN), {});
    expect(warden.every((i) => i.site_id === 'BDG' && (i.module === 'fire' || ['CHIEF_WARDEN', 'FIRE_WARDEN', 'FIRE_SAFETY_ADVISER'].includes(i.role_code)))).toBe(true);
  });
  it('Internal Auditor is read-only on controls and cannot complete tasks or edit the library', async () => {
    allSites();
    const aud = ctxFor(db, AUDITOR);
    const t = listInstances(db, aud, { site: 'BDG', templateId: 'FS-024' })[0];
    expect(t).toBeTruthy();
    await expect(addEvidence(db, memStorage(), aud, { task_instance_id: t.id }, file(), { type: 'photo' })).rejects.toThrow(/read-only|cannot/);
    expect(() => completeTask(db, aud, t.id, { result: 'Pass' })).toThrow(/read-only|cannot/);
    expect(() => updateTemplate(db, aud, 'FS-024', { title: 'x' })).toThrow(/HSEQ/);
    // …but can run an audit
    expect(createInspection(db, aud, { site_id: 'BDG', template: 'fire_audit' }).status).toBe('In progress');
  });
  it('every change is in the append-only audit log', () => {
    generateForSite(db, 'BDG', { from: FROM, userId: userId(db, HSEQ) });
    const a = createAction(db, ctxFor(db, HSEQ), { site_id: 'BDG', source: 'incident', title: 'Spill', priority: 'Low', assignee: userId(db, BDG_LEAD) });
    updateAction(db, ctxFor(db, BDG_LEAD), a.id, { status: 'In progress' });
    const rows = db.prepare("SELECT entity, entity_id FROM audit_log WHERE entity IN ('action','site')").all() as any[];
    expect(rows.filter((r) => r.entity === 'action' && r.entity_id === String(a.id))).toHaveLength(2);
    expect(rows.some((r) => r.entity === 'site' && r.entity_id === 'BDG')).toBe(true);
    expect(() => db.exec('UPDATE audit_log SET change = 1')).toThrow(/append-only/);
    expect(() => db.exec('DELETE FROM audit_log')).toThrow(/append-only/);
  });
});

describe('AC12 verify flags', () => {
  it('only the HSEQ Manager can clear a verify flag, and the source is recorded', () => {
    const t = db.prepare("SELECT verify_flag, verify_note FROM task_template WHERE id='FS-001'").get() as any;
    expect(t.verify_flag).toBe(1);
    expect(() => clearVerify(db, ctxFor(db, BDG_LEAD), 'FS-001', 'trust me')).toThrow(/HSEQ/);
    expect(() => updateTemplate(db, ctxFor(db, HSEQ), 'FS-001', { verify_flag: 0 })).toThrow(/clear verify/);
    expect(() => clearVerify(db, ctxFor(db, HSEQ), 'FS-001', '')).toThrow(/source/);
    const r = clearVerify(db, ctxFor(db, HSEQ), 'FS-001', 'BFSR 2008 (Qld) s 50 – confirmed by compliance specialist 2027-01-10') as any;
    expect(r).toMatchObject({ verify_flag: 0, verified_by: userId(db, HSEQ) });
    expect(r.verify_source).toContain('compliance specialist');
    expect((db.prepare("SELECT COUNT(*) n FROM task_template_version WHERE template_id='FS-001'").get() as any).n).toBe(1);
  });
  it('seeds every verify item from VERIFY_LIST.md: 71 fire + 48 HSE', () => {
    const c = db.prepare('SELECT module, SUM(verify_flag) n FROM task_template GROUP BY module ORDER BY module').all() as any[];
    expect(c.map((x) => x.n)).toEqual([71, 48]);
  });
});

describe('HTTP API (dev auth, multipart upload)', () => {
  it('upload evidence over HTTP, then complete the task', async () => {
    generateForSite(db, 'BDG', { from: FROM });
    const app = createApp(db, { storage: memStorage(), authMode: 'dev', transport: { name: 'test', send: async () => {} } });
    const lead = String(userId(db, BDG_LEAD));
    const list = await request(app).get('/api/tasks?site=BDG&q=HS-001').set('x-user-id', lead);
    expect(list.status).toBe(200);
    const id = list.body[0].id;
    expect((await request(app).post(`/api/tasks/${id}/complete`).set('x-user-id', lead).send({ result: 'Pass' })).status).toBe(400);
    const up = await request(app).post(`/api/tasks/${id}/evidence`).set('x-user-id', lead).field('type', 'photo').attach('file', Buffer.from('jpg'), 'site.jpg');
    expect(up.status).toBe(200);
    const done = await request(app).post(`/api/tasks/${id}/complete`).set('x-user-id', lead).send({ result: 'Pass' });
    expect(done.body.task.state).toBe('Done');
    expect((await request(app).get('/api/tasks')).status).toBe(401);
    const elp = await request(app).get(`/api/tasks/${id}`).set('x-user-id', String(userId(db, ELP_SUP)));
    expect(elp.status).toBe(404);
  });
});
