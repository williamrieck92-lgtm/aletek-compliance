// IMS internal audits to ALK-FRM-116 V3: plan → checklist → findings → report → follow-up → close.
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { freshDb, ctxFor, HSEQ, BDG_LEAD, AUDITOR } from './helpers.js';
import { addImsFinding, addImsItem, addWorkingDays, createImsAudit, deleteImsAudit, deleteImsItem, getImsAudit, imsAuditHtml, listImsAudits, setImsStatus, updateImsAudit, updateImsFinding, updateImsItem } from '../src/ims-audit.js';
import type { DB } from '../src/db.js';

let db: DB;
beforeEach(() => { process.env.TODAY = '2026-12-08'; db = freshDb(); });
afterEach(() => { delete process.env.TODAY; });
const hseq = () => ctxFor(db, HSEQ);
const scoped = (a: any, section: string) => a.items.filter((i: any) => i.section_id === section && i.in_scope).length;

describe('IMS internal audit', () => {
  it('seeds the 61 checklist rows and scopes them by standard and site country', () => {
    const { id, audit_no } = createImsAudit(db, hseq(), { sites: ['BDG'], standards: ['ISO 9001', 'ISO 45001', 'Legal'], start_date: '2026-12-08' });
    expect(audit_no).toBe('IA-2026-001');
    const a = getImsAudit(db, hseq(), id);
    expect(a.items).toHaveLength(61);
    expect(scoped(a, 'D1')).toBe(20);
    expect(scoped(a, 'D2')).toBe(0); // ISO 14001 not in scope
    expect(scoped(a, 'D3')).toBe(16);
    const legal = a.items.filter((i: any) => i.section_id === 'D4');
    expect(legal.filter((i: any) => i.clause.startsWith('Australia')).every((i: any) => i.in_scope)).toBe(true);
    expect(legal.filter((i: any) => i.clause.startsWith('USA')).every((i: any) => !i.in_scope)).toBe(true); // Bundaberg only
    expect(JSON.stringify(a.items)).not.toMatch(/California|Cal\/OSHA|Los Angeles|San Francisco|Denver/);
    // adding El Paso brings the US legal rows in
    const b = updateImsAudit(db, hseq(), id, { sites: ['BDG', 'ELP'] });
    expect(b.items.filter((i: any) => i.clause.startsWith('USA')).every((i: any) => i.in_scope)).toBe(true);
    expect(createImsAudit(db, hseq(), { sites: ['ELP'], standards: ['ISO 9001'] }).audit_no).toBe('IA-2026-002');
  });

  it('only the HSEQ Manager or an internal auditor can run audits', () => {
    expect(() => createImsAudit(db, ctxFor(db, BDG_LEAD), { sites: ['BDG'], standards: ['ISO 9001'] })).toThrow(/internal auditor/);
    expect(createImsAudit(db, ctxFor(db, AUDITOR), { sites: ['BDG'], standards: ['ISO 9001'] }).id).toBeGreaterThan(0);
    expect(listImsAudits(db, ctxFor(db, BDG_LEAD))).toEqual([]);
  });

  it('runs a full audit: ratings open findings, report checks, NCR numbers, follow-up, close', () => {
    const c = hseq();
    const { id } = createImsAudit(db, c, { sites: ['MKY'], standards: ['ISO 45001'], start_date: '2026-12-08' });
    expect(() => setImsStatus(db, c, id, 'issue')).toThrow(/Start the audit/);
    updateImsAudit(db, c, id, { parts: { A: { processes: 'Fabrication', audit_type: 'Full (Audit A)' }, team: [{ role: 'Lead auditor', name: 'W Rieck', competence: true, coi: true }] } });
    setImsStatus(db, c, id, 'start');
    let a = getImsAudit(db, c, id);
    const rows = a.items.filter((i: any) => i.in_scope);
    expect(() => setImsStatus(db, c, id, 'issue')).toThrow(/have no rating/);

    // rate everything Conforms with evidence, then one Major NC, one OFI, and one row not audited
    for (const r of rows) updateImsItem(db, c, r.id, { evidence: 'Sighted records', rating: 'Conforms' });
    updateImsItem(db, c, rows[2].id, { rating: 'Major NC' });
    updateImsItem(db, c, rows[5].id, { rating: 'OFI' });
    updateImsItem(db, c, rows[7].id, { rating: null, evidence: 'Not audited – access' });
    a = getImsAudit(db, c, id);
    expect(a.findings.map((f: any) => [f.finding_no, f.rating, f.severity])).toEqual([['F1', 'Major NC', 'High'], ['F2', 'OFI', 'N/A']]);
    // rating back to Conforms removes an untouched finding
    updateImsItem(db, c, rows[5].id, { rating: 'Conforms' });
    expect(getImsAudit(db, c, id).findings).toHaveLength(1);
    // a manual finding, then a custom row that gets deleted
    addImsFinding(db, c, id, { rating: 'Minor NC', ref: 'Site walk', statement: 'Guard missing on drill press – 45001 8.1.2 – no record' });
    const extra = addImsItem(db, c, id, { section_id: 'D3', clause: 'Site rule', criteria: 'Visitor sign-in' });
    deleteImsItem(db, c, extra.id);
    expect(() => deleteImsItem(db, c, rows[0].id)).toThrow(/out of scope/);

    expect(() => setImsStatus(db, c, id, 'issue')).toThrow(/F1.*Part E|conclusion/);
    const f1 = getImsAudit(db, c, id).findings.find((f: any) => f.finding_no === 'F1');
    updateImsFinding(db, c, f1.id, { statement: 'Requirement 6.1.2 – no hazard ID for new laser – gap', process_owner: 'Ops Manager' });
    updateImsAudit(db, c, id, { parts: { F: { conclusion: 'AIMS effective with one major exception', iso45001: 'Conforms with exceptions (see findings)' }, G: { date: '2026-12-09' } } });
    a = setImsStatus(db, c, id, 'issue');
    expect(a.status).toBe('Reported');
    expect(a.report_issued_on).toBe('2026-12-08');
    expect(a.findings.find((f: any) => f.finding_no === 'F1').next_step.ncr_by).toBe(addWorkingDays('2026-12-09', 2));
    expect(addWorkingDays('2026-12-11', 2)).toBe('2026-12-15'); // Fri + 2 working days = Tue
    expect(() => updateImsFinding(db, c, f1.id, { statement: 'changed' })).toThrow(/report is issued/);

    expect(() => setImsStatus(db, c, id, 'close')).toThrow(/NCR number/);
    for (const f of getImsAudit(db, c, id).findings) updateImsFinding(db, c, f.id, { ncr_no: `NCR-${f.finding_no}`, result: 'Closed', impl_verified: '2027-01-10 sighted' });
    expect(() => setImsStatus(db, c, id, 'close')).toThrow(/CAR number/);
    updateImsFinding(db, c, f1.id, { car_no: 'CAR-001' });
    a = setImsStatus(db, c, id, 'close');
    expect(a.status).toBe('Closed');
    expect(() => updateImsItem(db, c, rows[0].id, { evidence: 'x' })).toThrow(/closed/);
    expect(setImsStatus(db, c, id, 'reopen').status).toBe('Reported');

    const html = imsAuditHtml(db, c, id);
    for (const s of ['Part A – Audit plan', 'Part E – Findings register', 'NCR-F1', 'CAR-001', 'Guard missing', 'Fabrication', 'Not in scope']) expect(html).toContain(s);
  });

  it('the HSEQ Manager can delete an audit', () => {
    const { id } = createImsAudit(db, hseq(), { sites: ['BDG'], standards: ['ISO 9001'] });
    expect(() => deleteImsAudit(db, ctxFor(db, AUDITOR), id)).toThrow(/HSEQ/);
    expect(deleteImsAudit(db, hseq(), id).deleted).toBe('IA-2026-001');
    expect(listImsAudits(db, hseq())).toEqual([]);
  });
});
