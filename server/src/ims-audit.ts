// IMS internal audits to ALK-FRM-116 V3 (IMS Internal Audit Checklist and Report).
// Part A plan, B independence, C opening meeting, D checklist (D1–D4 rows, D5 previous findings),
// E findings register, F report and distribution, G closing meeting, H follow-up and close-out.
// Corrective actions are not kept here: NCs are raised on ALK-FRM-052 (NCR) and the NCR number recorded.
import type { DB } from './db.js';
import { tx } from './db.js';
import { audit } from './audit.js';
import { isHSEQ, type Ctx } from './access.js';
import { bad, forbid, notFound } from './errors.js';
import { readJson } from './data.js';
import { addDays, todayISO, type ISODate } from './dates.js';
import { BRAND, LOGO_DATA_URL } from './brand.js';

export const STANDARDS = ['ISO 9001', 'ISO 14001', 'ISO 45001', 'Legal'] as const;
export const RATINGS = ['Conforms', 'OFI', 'Minor NC', 'Major NC'] as const;
const FINDING_RATINGS = ['OFI', 'Minor NC', 'Major NC'];
const PART_KEYS = ['A', 'team', 'approval', 'B', 'B_review', 'C', 'D5', 'legal_missing', 'F', 'distribution', 'G', 'H'] as const;

export const DEFAULT_DISTRIBUTION = [
  { recipient: 'Process owner and managers of processes and sites concerned', required: 'Always' },
  { recipient: 'GHQCI', required: 'Always' },
  { recipient: 'CEO and COO', required: 'Always' },
  { recipient: 'HSE Compliance Manager', required: 'OH&S or environmental findings' },
  { recipient: 'Legal register owner (Compliance Watch)', required: 'Findings on legal and other requirements' },
  { recipient: "Workers and workers' representatives (HSE Committee, HSRs, toolbox meeting) – summary of relevant OH&S results", required: 'OH&S in scope – within 30 days of report issue; English and Spanish at El Paso' },
  { recipient: 'ALK-REG-011 updated (report reference, finding counts, NCR numbers)', required: 'Always' },
];

export const checklist = () => readJson('docs/seed/ims_audit_checklist.json') as {
  ratings: { rating: string; definition: string; next_step: string }[];
  sections: { id: string; title: string; standard: string; items: { ref: string; clause: string; criteria: string; look_for: string; applies_to?: 'AU' | 'US' }[] }[];
};

export function canAudit(c: Ctx) {
  return isHSEQ(c) || c.roles.some((r) => r.role_code === 'INTERNAL_AUDITOR');
}
const canRead = (c: Ctx) => canAudit(c) || c.roles.some((r) => r.site_id === '*');
function requireAuditor(c: Ctx) {
  if (!canAudit(c)) throw forbid('Only the HSEQ Manager or an internal auditor can do this');
}

/** Working days (Mon–Fri) after a date. Public holidays are not known to the app. */
export function addWorkingDays(d: ISODate, n: number): ISODate {
  let x = d;
  while (n > 0) {
    x = addDays(x, 1);
    const wd = new Date(x + 'T00:00:00Z').getUTCDay();
    if (wd !== 0 && wd !== 6) n--;
  }
  return x;
}

function countriesOf(db: DB, sites: string[]) {
  if (!sites.length) return new Set<string>();
  return new Set((db.prepare(`SELECT country FROM site WHERE id IN (${sites.map(() => '?').join(',')})`).all(...sites) as { country: string }[]).map((r) => r.country));
}

/** Default scope for a checklist row: its standard is in scope and, for jurisdiction rows, a selected site is in that country. */
function defaultInScope(sectionStandard: string, appliesTo: string | null | undefined, standards: string[], countries: Set<string>) {
  if (!standards.includes(sectionStandard)) return false;
  if (appliesTo && countries.size && !countries.has(appliesTo)) return false;
  return true;
}

function nextAuditNo(db: DB, year: string) {
  const rows = db.prepare('SELECT audit_no FROM ims_audit WHERE audit_no LIKE ?').all(`IA-${year}-%`) as { audit_no: string }[];
  const n = rows.reduce((m, r) => Math.max(m, Number(r.audit_no.split('-')[2]) || 0), 0) + 1;
  return `IA-${year}-${String(n).padStart(3, '0')}`;
}

const arr = (v: unknown): string[] => (Array.isArray(v) ? v.map(String).filter(Boolean) : []);

export function createImsAudit(db: DB, ctx: Ctx, body: { title?: string; audit_no?: string; sites?: string[]; standards?: string[]; start_date?: string; end_date?: string }) {
  requireAuditor(ctx);
  const sites = arr(body.sites);
  const standards = arr(body.standards).filter((s) => (STANDARDS as readonly string[]).includes(s));
  for (const s of sites) if (!db.prepare('SELECT 1 FROM site WHERE id = ?').get(s)) throw bad(`Unknown site ${s}`);
  const start = body.start_date || todayISO();
  const no = body.audit_no?.trim() || nextAuditNo(db, start.slice(0, 4));
  if (db.prepare('SELECT 1 FROM ims_audit WHERE audit_no = ?').get(no)) throw bad(`Audit ID ${no} is already used`);
  const names = sites.map((x) => (db.prepare('SELECT name FROM site WHERE id = ?').get(x) as { name: string }).name.replace(/ \(.*\)$/, ''));
  const title = body.title?.trim() || `IMS internal audit – ${names.length ? names.join(', ') : 'scope TBC'}`;
  const cl = checklist();
  const countries = countriesOf(db, sites);
  return tx(db, () => {
    const parts = { distribution: DEFAULT_DISTRIBUTION.map((d) => ({ ...d, date_sent: '', method: '' })) };
    const r = db.prepare(`INSERT INTO ims_audit(audit_no, title, sites, standards, start_date, end_date, parts, created_by, created_on)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(no, title, JSON.stringify(sites), JSON.stringify(standards), start, body.end_date || start, JSON.stringify(parts), ctx.user.id, new Date().toISOString());
    const id = Number(r.lastInsertRowid);
    const ins = db.prepare('INSERT INTO ims_audit_item(audit_id, section_id, seq, ref, clause, criteria, look_for, in_scope) VALUES (?, ?, ?, ?, ?, ?, ?, ?)');
    let seq = 0;
    for (const s of cl.sections) for (const it of s.items) {
      ins.run(id, s.id, ++seq, it.ref, it.clause, it.criteria || null, it.look_for || null, defaultInScope(s.standard, it.applies_to, standards, countries) ? 1 : 0);
    }
    audit(db, ctx.user.id, 'ims_audit', id, { action: 'created', audit_no: no, sites, standards });
    return { id, audit_no: no };
  });
}

function loadAudit(db: DB, id: number) {
  const a = db.prepare('SELECT * FROM ims_audit WHERE id = ?').get(id) as any;
  if (!a) throw notFound('Audit not found');
  return { ...a, sites: JSON.parse(a.sites), standards: JSON.parse(a.standards), parts: JSON.parse(a.parts || '{}') };
}

export function listImsAudits(db: DB, ctx: Ctx) {
  if (!canRead(ctx)) return [];
  return (db.prepare(`SELECT a.*,
      (SELECT COUNT(*) FROM ims_audit_finding f WHERE f.audit_id = a.id AND f.rating = 'Major NC') AS major,
      (SELECT COUNT(*) FROM ims_audit_finding f WHERE f.audit_id = a.id AND f.rating = 'Minor NC') AS minor,
      (SELECT COUNT(*) FROM ims_audit_finding f WHERE f.audit_id = a.id AND f.rating = 'OFI') AS ofi
    FROM ims_audit a ORDER BY COALESCE(a.start_date, a.created_on) DESC, a.id DESC`).all() as any[])
    .map(({ parts, ...a }) => ({ ...a, sites: JSON.parse(a.sites), standards: JSON.parse(a.standards) }));
}

/** What the form says to do next for a finding, with a date where the trigger date is known. */
function nextStep(f: any, closingDate: string | null, reportDate: string | null) {
  if (f.rating === 'Major NC') return { text: 'NCR (ALK-FRM-052) within 2 working days of the closing meeting; High severity; CAR (ALK-FRM-128) within 10 working days.', ncr_by: closingDate ? addWorkingDays(closingDate, 2) : null, car_by: closingDate ? addWorkingDays(closingDate, 10) : null };
  if (f.rating === 'Minor NC') return { text: 'NCR (ALK-FRM-052) within 5 working days of report issue; Medium severity (Low only if all ALK-STD-011 Low criteria are met).', ncr_by: reportDate ? addWorkingDays(reportDate, 5) : null, car_by: null };
  return { text: 'Process owner response within 30 days; optional ALK-FRM-114.', ncr_by: null, car_by: null, respond_by: reportDate ? addDays(reportDate, 30) : null };
}

export function getImsAudit(db: DB, ctx: Ctx, id: number) {
  if (!canRead(ctx)) throw forbid();
  const a = loadAudit(db, id);
  const items = db.prepare('SELECT * FROM ims_audit_item WHERE audit_id = ? ORDER BY section_id, seq').all(id) as any[];
  const closing = a.parts.G?.date || null;
  const findings = (db.prepare('SELECT * FROM ims_audit_finding WHERE audit_id = ? ORDER BY id').all(id) as any[]).map((f) => ({ ...f, next_step: nextStep(f, closing, a.report_issued_on) }));
  const inScope = items.filter((i) => i.in_scope);
  const counts = {
    major: findings.filter((f) => f.rating === 'Major NC').length,
    minor: findings.filter((f) => f.rating === 'Minor NC').length,
    ofi: findings.filter((f) => f.rating === 'OFI').length,
    conforms: inScope.filter((i) => i.rating === 'Conforms').length,
    in_scope: inScope.length,
    done: inScope.filter((i) => i.rating || /^not audited/i.test(i.evidence ?? '')).length,
  };
  const sites = a.sites.map((s: string) => (db.prepare('SELECT id, name FROM site WHERE id = ?').get(s) as any) ?? { id: s, name: s });
  const cl = checklist();
  return { ...a, site_list: sites, items, findings, counts, sections: cl.sections.map(({ items: _, ...s }) => s), ratings: cl.ratings, editable: canAudit(ctx) && a.status !== 'Closed' };
}

function assertEditable(db: DB, ctx: Ctx, auditId: number, checklist = false) {
  requireAuditor(ctx);
  const a = db.prepare('SELECT status FROM ims_audit WHERE id = ?').get(auditId) as { status: string } | undefined;
  if (!a) throw notFound('Audit not found');
  if (a.status === 'Closed') throw bad('This audit is closed. Reopen it to make changes.');
  if (checklist && a.status === 'Reported') throw bad('The report is issued: the checklist and findings are fixed. Reopen the audit to change them.');
}

/** Header fields and form parts. Changing sites or standards re-applies the default scope to rows not yet worked on. */
export function updateImsAudit(db: DB, ctx: Ctx, id: number, patch: Record<string, any>) {
  assertEditable(db, ctx, id);
  const cur = loadAudit(db, id);
  return tx(db, () => {
    const sets: Record<string, unknown> = {};
    if ('title' in patch) sets.title = String(patch.title || '').trim() || cur.title;
    if ('audit_no' in patch && patch.audit_no?.trim() && patch.audit_no.trim() !== cur.audit_no) {
      if (db.prepare('SELECT 1 FROM ims_audit WHERE audit_no = ? AND id <> ?').get(patch.audit_no.trim(), id)) throw bad(`Audit ID ${patch.audit_no} is already used`);
      sets.audit_no = patch.audit_no.trim();
    }
    for (const k of ['start_date', 'end_date'] as const) if (k in patch) sets[k] = patch[k] || null;
    let rescope = false;
    if ('sites' in patch) {
      const s = arr(patch.sites);
      for (const x of s) if (!db.prepare('SELECT 1 FROM site WHERE id = ?').get(x)) throw bad(`Unknown site ${x}`);
      sets.sites = JSON.stringify(s); rescope = true;
    }
    if ('standards' in patch) { sets.standards = JSON.stringify(arr(patch.standards).filter((s) => (STANDARDS as readonly string[]).includes(s))); rescope = true; }
    if (patch.parts && typeof patch.parts === 'object') {
      const parts = { ...cur.parts };
      for (const k of Object.keys(patch.parts)) {
        if (!(PART_KEYS as readonly string[]).includes(k)) throw bad(`Unknown form part ${k}`);
        parts[k] = patch.parts[k];
      }
      sets.parts = JSON.stringify(parts);
    }
    if (Object.keys(sets).length) {
      db.prepare(`UPDATE ims_audit SET ${Object.keys(sets).map((k) => `${k} = ?`).join(', ')} WHERE id = ?`).run(...Object.values(sets), id);
      audit(db, ctx.user.id, 'ims_audit', id, { changed: Object.keys(sets) });
    }
    if (rescope) {
      const a = loadAudit(db, id);
      const countries = countriesOf(db, a.sites);
      const meta = new Map(checklist().sections.flatMap((s) => s.items.map((it) => [it.ref, { std: s.standard, applies: it.applies_to }] as const)));
      const std = new Map(checklist().sections.map((s) => [s.id, s.standard]));
      for (const it of db.prepare("SELECT id, ref, section_id FROM ims_audit_item WHERE audit_id = ? AND rating IS NULL AND COALESCE(evidence, '') = ''").all(id) as any[]) {
        const m = meta.get(it.ref);
        db.prepare('UPDATE ims_audit_item SET in_scope = ? WHERE id = ?').run(defaultInScope(m?.std ?? std.get(it.section_id) ?? '', m?.applies, a.standards, countries) ? 1 : 0, it.id);
      }
    }
    return getImsAudit(db, ctx, id);
  });
}

function nextFindingNo(db: DB, auditId: number) {
  const rows = db.prepare('SELECT finding_no FROM ims_audit_finding WHERE audit_id = ?').all(auditId) as { finding_no: string }[];
  return `F${rows.reduce((m, r) => Math.max(m, Number(r.finding_no.replace(/\D/g, '')) || 0), 0) + 1}`;
}

/** Evidence, rating and scope for a checklist row. An OFI or NC rating opens a finding in Part E. */
export function updateImsItem(db: DB, ctx: Ctx, itemId: number, body: { evidence?: string; rating?: string | null; in_scope?: boolean; clause?: string; criteria?: string; look_for?: string }) {
  const it = db.prepare('SELECT * FROM ims_audit_item WHERE id = ?').get(itemId) as any;
  if (!it) throw notFound('Checklist row not found');
  assertEditable(db, ctx, it.audit_id, true);
  if ('rating' in body && body.rating && !(RATINGS as readonly string[]).includes(body.rating)) throw bad('Rating must be Conforms, OFI, Minor NC or Major NC');
  return tx(db, () => {
    const sets: Record<string, unknown> = {};
    if ('evidence' in body) sets.evidence = body.evidence ?? null;
    if ('rating' in body) sets.rating = body.rating || null;
    if ('in_scope' in body) sets.in_scope = body.in_scope ? 1 : 0;
    if (it.custom) for (const k of ['clause', 'criteria', 'look_for'] as const) if (k in body) sets[k] = body[k] ?? null;
    if (Object.keys(sets).length) db.prepare(`UPDATE ims_audit_item SET ${Object.keys(sets).map((k) => `${k} = ?`).join(', ')} WHERE id = ?`).run(...Object.values(sets), itemId);
    const rating = 'rating' in body ? body.rating || null : it.rating;
    const f = db.prepare('SELECT * FROM ims_audit_finding WHERE item_id = ?').get(itemId) as any;
    if (rating && FINDING_RATINGS.includes(rating)) {
      if (!f) {
        db.prepare(`INSERT INTO ims_audit_finding(audit_id, finding_no, item_id, ref, rating, severity) VALUES (?, ?, ?, ?, ?, ?)`)
          .run(it.audit_id, nextFindingNo(db, it.audit_id), itemId, `${it.ref} ${it.clause ?? ''}`.trim(), rating, rating === 'Major NC' ? 'High' : rating === 'Minor NC' ? 'Medium' : 'N/A');
      } else if (f.rating !== rating) {
        db.prepare('UPDATE ims_audit_finding SET rating = ?, severity = ? WHERE id = ?').run(rating, rating === 'Major NC' ? 'High' : rating === 'Minor NC' ? (f.severity === 'Low' ? 'Low' : 'Medium') : 'N/A', f.id);
      }
    } else if (f) {
      // rated back to Conforms / cleared: drop the finding unless details were already written against it
      if (!f.statement && !f.ncr_no && !f.car_no) db.prepare('DELETE FROM ims_audit_finding WHERE id = ?').run(f.id);
      else db.prepare('UPDATE ims_audit_finding SET item_id = NULL WHERE id = ?').run(f.id);
    }
    audit(db, ctx.user.id, 'ims_audit_item', itemId, { ref: it.ref, ...sets });
    return db.prepare('SELECT * FROM ims_audit_item WHERE id = ?').get(itemId);
  });
}

export function addImsItem(db: DB, ctx: Ctx, auditId: number, body: { section_id: string; clause?: string; criteria?: string; look_for?: string }) {
  assertEditable(db, ctx, auditId, true);
  if (!checklist().sections.some((s) => s.id === body.section_id)) throw bad('Unknown checklist section');
  if (!body.criteria?.trim() && !body.clause?.trim()) throw bad('Give the clause or the requirement');
  const refs = db.prepare('SELECT ref, seq FROM ims_audit_item WHERE audit_id = ? AND section_id = ?').all(auditId, body.section_id) as { ref: string; seq: number }[];
  const n = refs.reduce((m, r) => Math.max(m, Number(r.ref.split('.')[1]) || 0), 0) + 1;
  const seq = refs.reduce((m, r) => Math.max(m, r.seq), 0) + 1;
  const r = db.prepare('INSERT INTO ims_audit_item(audit_id, section_id, seq, ref, clause, criteria, look_for, custom) VALUES (?, ?, ?, ?, ?, ?, ?, 1)')
    .run(auditId, body.section_id, seq, `${body.section_id}.${n}`, body.clause?.trim() || null, body.criteria?.trim() || null, body.look_for?.trim() || null);
  audit(db, ctx.user.id, 'ims_audit', auditId, { action: 'row added', ref: `${body.section_id}.${n}` });
  return { id: Number(r.lastInsertRowid) };
}

export function deleteImsItem(db: DB, ctx: Ctx, itemId: number) {
  const it = db.prepare('SELECT * FROM ims_audit_item WHERE id = ?').get(itemId) as any;
  if (!it) throw notFound('Checklist row not found');
  assertEditable(db, ctx, it.audit_id, true);
  if (!it.custom) throw bad('Rows from the form are marked out of scope, not deleted');
  return tx(db, () => {
    db.prepare('UPDATE ims_audit_finding SET item_id = NULL WHERE item_id = ?').run(itemId);
    db.prepare('DELETE FROM ims_audit_item WHERE id = ?').run(itemId);
    audit(db, ctx.user.id, 'ims_audit', it.audit_id, { action: 'row deleted', ref: it.ref });
    return { ok: true };
  });
}

const FINDING_FIELDS = ['ref', 'statement', 'rating', 'severity', 'ncr_no', 'car_no', 'process_owner', 'due_date', 'impl_verified', 'eff_verified', 'result', 'verified_by'] as const;

export function addImsFinding(db: DB, ctx: Ctx, auditId: number, body: Record<string, any>) {
  assertEditable(db, ctx, auditId, true);
  if (!FINDING_RATINGS.includes(body.rating)) throw bad('Rating must be OFI, Minor NC or Major NC');
  const no = nextFindingNo(db, auditId);
  const r = db.prepare('INSERT INTO ims_audit_finding(audit_id, finding_no, ref, statement, rating, severity) VALUES (?, ?, ?, ?, ?, ?)')
    .run(auditId, no, body.ref ?? null, body.statement ?? null, body.rating, body.rating === 'Major NC' ? 'High' : body.rating === 'Minor NC' ? 'Medium' : 'N/A');
  audit(db, ctx.user.id, 'ims_audit', auditId, { action: 'finding added', finding_no: no });
  return { id: Number(r.lastInsertRowid), finding_no: no };
}

export function updateImsFinding(db: DB, ctx: Ctx, findingId: number, body: Record<string, any>) {
  const f = db.prepare('SELECT * FROM ims_audit_finding WHERE id = ?').get(findingId) as any;
  if (!f) throw notFound('Finding not found');
  requireAuditor(ctx);
  const status = (db.prepare('SELECT status FROM ims_audit WHERE id = ?').get(f.audit_id) as any).status;
  const followUpOnly = ['impl_verified', 'eff_verified', 'result', 'verified_by', 'ncr_no', 'car_no', 'due_date'];
  if (status === 'Closed') throw bad('This audit is closed. Reopen it to make changes.');
  if (status === 'Reported' && Object.keys(body).some((k) => !followUpOnly.includes(k))) throw bad('The report is issued: only NCR/CAR numbers, due dates and follow-up can change. Reopen the audit to edit the finding.');
  if ('rating' in body && !FINDING_RATINGS.includes(body.rating)) throw bad('Rating must be OFI, Minor NC or Major NC');
  if ('severity' in body && body.severity && !['High', 'Medium', 'Low', 'N/A'].includes(body.severity)) throw bad('Severity must be High, Medium, Low or N/A');
  if ('result' in body && body.result && !['Closed', 'Re-raised', 'Extended'].includes(body.result)) throw bad('Result must be Closed, Re-raised or Extended');
  const sets: Record<string, unknown> = {};
  for (const k of FINDING_FIELDS) if (k in body) sets[k] = body[k] === '' ? null : body[k];
  if (!Object.keys(sets).length) return f;
  return tx(db, () => {
    db.prepare(`UPDATE ims_audit_finding SET ${Object.keys(sets).map((k) => `${k} = ?`).join(', ')} WHERE id = ?`).run(...Object.values(sets), findingId);
    if (sets.rating && f.item_id) db.prepare('UPDATE ims_audit_item SET rating = ? WHERE id = ?').run(sets.rating, f.item_id);
    audit(db, ctx.user.id, 'ims_audit_finding', findingId, { finding_no: f.finding_no, ...sets });
    return db.prepare('SELECT * FROM ims_audit_finding WHERE id = ?').get(findingId);
  });
}

export function deleteImsFinding(db: DB, ctx: Ctx, findingId: number) {
  const f = db.prepare('SELECT * FROM ims_audit_finding WHERE id = ?').get(findingId) as any;
  if (!f) throw notFound('Finding not found');
  assertEditable(db, ctx, f.audit_id, true);
  return tx(db, () => {
    if (f.item_id) db.prepare('UPDATE ims_audit_item SET rating = NULL WHERE id = ?').run(f.item_id);
    db.prepare('DELETE FROM ims_audit_finding WHERE id = ?').run(findingId);
    audit(db, ctx.user.id, 'ims_audit', f.audit_id, { action: 'finding deleted', finding_no: f.finding_no });
    return { ok: true };
  });
}

/** Planned → In progress → Reported → Closed, with the form's checks at each step. `reopen` steps back one. */
export function setImsStatus(db: DB, ctx: Ctx, id: number, action: 'start' | 'issue' | 'close' | 'reopen') {
  requireAuditor(ctx);
  const a = getImsAudit(db, ctx, id);
  const problems: string[] = [];
  let next: string;
  if (action === 'start') {
    if (a.status !== 'Planned') throw bad('Only a planned audit can be started');
    if (!a.sites.length) problems.push('Pick at least one site (Part A)');
    if (!a.standards.length) problems.push('Pick the standards in scope (Part A)');
    next = 'In progress';
  } else if (action === 'issue') {
    if (a.status !== 'In progress') throw bad('Start the audit first');
    const open = a.items.filter((i: any) => i.in_scope && !i.rating && !/^not audited/i.test(i.evidence ?? ''));
    if (open.length) problems.push(`${open.length} checklist row(s) in scope have no rating. Rate them, write "Not audited" in the evidence, or mark them out of scope (${open.slice(0, 6).map((i: any) => i.ref).join(', ')}${open.length > 6 ? '…' : ''})`);
    const noEvidence = a.items.filter((i: any) => i.in_scope && i.rating && !i.evidence?.trim());
    if (noEvidence.length) problems.push(`Record the objective evidence for every rated row (${noEvidence.slice(0, 6).map((i: any) => i.ref).join(', ')}${noEvidence.length > 6 ? '…' : ''})`);
    const blank = a.findings.filter((f: any) => !f.statement?.trim());
    if (blank.length) problems.push(`Write the finding (requirement – evidence – gap) for ${blank.map((f: any) => f.finding_no).join(', ')} (Part E)`);
    if (!a.parts.F?.conclusion?.trim()) problems.push('Write the audit conclusion against the objectives (Part F)');
    next = 'Reported';
  } else if (action === 'close') {
    if (a.status !== 'Reported') throw bad('Issue the report first');
    const noNcr = a.findings.filter((f: any) => f.rating !== 'OFI' && !f.ncr_no?.trim());
    if (noNcr.length) problems.push(`Enter the NCR number (ALK-FRM-052) for ${noNcr.map((f: any) => f.finding_no).join(', ')}`);
    const noCar = a.findings.filter((f: any) => f.severity === 'High' && !f.car_no?.trim());
    if (noCar.length) problems.push(`Enter the CAR number (ALK-FRM-128) for High severity ${noCar.map((f: any) => f.finding_no).join(', ')}`);
    const open = a.findings.filter((f: any) => f.rating !== 'OFI' && !f.result);
    if (open.length) problems.push(`Record the follow-up result for ${open.map((f: any) => f.finding_no).join(', ')} (Part H: Closed, Re-raised to the NCR Register or Extended)`);
    next = 'Closed';
  } else {
    if (!isHSEQ(ctx)) throw forbid('Only the HSEQ Manager can reopen an audit');
    next = a.status === 'Closed' ? 'Reported' : a.status === 'Reported' ? 'In progress' : a.status === 'In progress' ? 'Planned' : '';
    if (!next) throw bad('Nothing to reopen');
  }
  if (problems.length) throw bad(problems.join('. '));
  return tx(db, () => {
    const today = todayISO();
    if (action === 'issue') db.prepare('UPDATE ims_audit SET status = ?, report_issued_on = ? WHERE id = ?').run(next, today, id);
    else if (action === 'close') db.prepare('UPDATE ims_audit SET status = ?, closed_on = ? WHERE id = ?').run(next, today, id);
    else if (action === 'reopen' && a.status === 'Closed') db.prepare('UPDATE ims_audit SET status = ?, closed_on = NULL WHERE id = ?').run(next, id);
    else if (action === 'reopen' && a.status === 'Reported') db.prepare('UPDATE ims_audit SET status = ?, report_issued_on = NULL WHERE id = ?').run(next, id);
    else db.prepare('UPDATE ims_audit SET status = ? WHERE id = ?').run(next, id);
    audit(db, ctx.user.id, 'ims_audit', id, { status: [a.status, next] });
    return getImsAudit(db, ctx, id);
  });
}

export function deleteImsAudit(db: DB, ctx: Ctx, id: number) {
  if (!isHSEQ(ctx)) throw forbid('Only the HSEQ Manager can delete an audit');
  const a = loadAudit(db, id);
  return tx(db, () => {
    db.prepare('DELETE FROM ims_audit_finding WHERE audit_id = ?').run(id);
    db.prepare('DELETE FROM ims_audit_item WHERE audit_id = ?').run(id);
    db.prepare('DELETE FROM ims_audit WHERE id = ?').run(id);
    audit(db, ctx.user.id, 'ims_audit', id, { action: 'deleted', audit_no: a.audit_no, status: a.status });
    return { deleted: a.audit_no };
  });
}

// ---------- report (prints to the FRM-116 layout) ----------
const h = (s: unknown) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const nl = (s: unknown) => h(s).replace(/\n/g, '<br>');
const list = (v: unknown) => (Array.isArray(v) ? v.join(', ') : String(v ?? ''));

export function imsAuditHtml(db: DB, ctx: Ctx, id: number) {
  const a = getImsAudit(db, ctx, id);
  const P = a.parts;
  const A = P.A ?? {};
  const kv = (rows: [string, unknown][]) => `<table class="kv">${rows.map(([k, v]) => `<tr><td>${h(k)}</td><td>${nl(v)}</td></tr>`).join('')}</table>`;
  const grid = (head: string[], rows: unknown[][]) => `<table class="g"><tr>${head.map((x) => `<th>${h(x)}</th>`).join('')}</tr>${rows.length ? rows.map((r) => `<tr>${r.map((c) => `<td>${nl(c)}</td>`).join('')}</tr>`).join('') : `<tr><td colspan="${head.length}" class="muted">None recorded</td></tr>`}</table>`;
  const siteNames = a.site_list.map((s: any) => s.name).join(', ') + (A.other_site ? `${a.site_list.length ? ', ' : ''}${A.other_site}` : '');
  let d = '';
  for (const s of a.sections) {
    const rows = a.items.filter((i: any) => i.section_id === s.id && i.in_scope);
    if (!rows.length) continue;
    d += `<h3>${h(s.id)} ${h(s.title)}</h3>` + grid(['Ref', 'Clause', 'Audit criteria', 'Objective evidence', 'Rating', 'Finding'],
      rows.map((i: any) => [i.ref, i.clause, i.criteria, i.evidence, i.rating ?? '', a.findings.find((f: any) => f.item_id === i.id)?.finding_no ?? '']));
  }
  const outOfScope = a.items.filter((i: any) => !i.in_scope).map((i: any) => i.ref);
  const F = P.F ?? {};
  const G = P.G ?? {};
  const H = P.H ?? {};
  const stmt = (k: string, std: string) => (a.standards.includes(std) ? F[k] || '' : 'Not in scope');
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${h(a.audit_no)} – IMS internal audit</title><style>
  *{-webkit-print-color-adjust:exact;print-color-adjust:exact}@page{size:A4 landscape;margin:12mm}
  body{font-family:${BRAND.font};font-size:10.5px;color:#1a1819;margin:20px}
  .brandbar{background:${BRAND.charcoal};border-bottom:3px solid ${BRAND.red};padding:10px 14px;margin:0 0 12px;display:flex;align-items:center;justify-content:space-between}.brandbar img{height:32px}.brandbar span{color:#ddd;font-weight:600;font-size:11px;letter-spacing:.4px;text-transform:uppercase}
  h1{font-size:17px;margin:0 0 4px}h2{font-size:13px;background:${BRAND.charcoal};border-left:4px solid ${BRAND.red};color:#fff;padding:5px 8px;margin:16px 0 6px;page-break-after:avoid}h3{font-size:11.5px;margin:10px 0 4px}
  table{border-collapse:collapse;width:100%;margin:4px 0 10px}td,th{border:1px solid #c9ccd6;padding:3px 5px;vertical-align:top;text-align:left}th{background:#ececec}
  table.kv td:first-child{width:28%;background:#f6f6f6;font-weight:600}tr{page-break-inside:avoid}.muted{color:#777}.small{font-size:9.5px;color:#555}
  .foot{margin-top:18px;border-top:1px solid #ccc;padding-top:4px;font-size:9px;color:#666}
  </style></head><body>
  <div class="brandbar"><img src="${LOGO_DATA_URL}" alt="Aletek"><span>IMS Internal Audit Checklist and Report</span></div>
  <h1>${h(a.title)}</h1>
  <div class="small">Audit ID ${h(a.audit_no)} · ${h(siteNames || 'Sites TBC')} · ${h(a.start_date ?? '')}${a.end_date && a.end_date !== a.start_date ? ` to ${h(a.end_date)}` : ''} · Status: ${h(a.status)}${a.report_issued_on ? ` · Report issued ${h(a.report_issued_on)}` : ''}${a.closed_on ? ` · Closed ${h(a.closed_on)}` : ''}</div>

  <h2>Part A – Audit plan</h2>
  ${kv([['Audit ID (ALK-REG-011)', a.audit_no], ['Site(s)', siteNames], ['Processes / departments / programme modules', A.processes], ['Standards and requirements in scope', a.standards.map((s: string) => ({ 'ISO 9001': 'ISO 9001:2026', 'ISO 14001': 'ISO 14001:2026', 'ISO 45001': 'ISO 45001:2018', Legal: 'Legal and other requirements' } as any)[s] ?? s).join(', ')],
    ['Audit type', A.audit_type], ['Method', [A.method, A.method_notes].filter(Boolean).join(' – ')], ['Programme risk rating', A.risk], ['Audit dates', `${a.start_date ?? ''}${a.end_date ? ` to ${a.end_date}` : ''}`],
    ['Audit objectives', [list(A.objectives), A.objectives_other].filter(Boolean).join('; ')], ['Audit criteria', A.criteria], ['Audit scope', A.scope], ['Sampling plan and people to interview', A.sampling],
    ['Previous findings / NCR numbers to verify', A.previous_findings], ['Safety induction and PPE requirements', A.safety_ppe], ['Process owner / auditee manager', A.process_owner], ['Auditee representative(s)', A.auditee_reps], ['Plan sent to process owner', A.plan_sent_on]])}
  ${grid(['Role', 'Name', 'Position / organisation', 'Competence confirmed (ALK-REG-011)', 'COI declaration signed'], (P.team ?? []).map((t: any) => [t.role, t.name, t.position, t.competence ? 'Yes' : 'No', t.coi ? 'Yes' : 'No']))}
  ${kv([['Plan approved by (GHQCI, or COO / delegate for section 5.2 c) audits)', [P.approval?.name, P.approval?.date].filter(Boolean).join(' – ')]])}

  <h2>Part B – Auditor conflict-of-interest and impartiality declaration</h2>
  ${grid(['Name', 'Audit role', 'Conflict to declare?', 'Details of any interest', 'Declared (date)'], (P.B ?? []).map((b: any) => [b.name, b.role, b.conflict ? 'Yes' : 'No', b.details, b.date]))}
  ${kv([['Declared interest reviewed – decision', [P.B_review?.decision, P.B_review?.reason].filter(Boolean).join(' – ')], ['Reviewer and date', [P.B_review?.name, P.B_review?.date].filter(Boolean).join(' – ')]])}

  <h2>Part C – Opening meeting</h2>
  ${kv([['Date, time and location / platform', P.C?.when], ['Confirmed at the meeting', list(P.C?.confirmed)]])}
  ${grid(['Attendee name', 'Position'], (P.C?.attendees ?? []).map((x: any) => [x.name, x.position]))}

  <h2>Part D – Audit checklist</h2>
  ${d || '<p class="muted">No checklist rows in scope.</p>'}
  ${outOfScope.length ? `<p class="small">Rows outside the audit scope: ${h(outOfScope.join(', '))}</p>` : ''}
  ${a.standards.includes('Legal') ? kv([['Obligations found that are missing from ALK-REG-010', P.legal_missing]]) : ''}
  <h3>D5 Verification of previous findings</h3>
  ${grid(['Previous audit ID / finding No.', 'NCR / CAR No.', 'Action taken', 'Implemented?', 'Effective?', 'Evidence of verification'], (P.D5 ?? []).map((x: any) => [x.ref, x.ncr, x.action, x.implemented, x.effective, x.evidence]))}

  <h2>Part E – Findings register</h2>
  ${grid(['Finding No.', 'Checklist ref and clause', 'Finding (requirement – evidence – gap)', 'Rating', 'Severity (ALK-STD-011)', 'NCR No. (ALK-FRM-052)', 'CAR No. (ALK-FRM-128)', 'Process owner', 'Due date'],
    a.findings.map((f: any) => [f.finding_no, f.ref, f.statement, f.rating, f.severity, f.ncr_no, f.car_no, f.process_owner, f.due_date]))}

  <h2>Part F – Audit report summary and distribution</h2>
  ${kv([['Audit conclusion against the objectives', F.conclusion], ['Conformity and effectiveness – ISO 9001:2026', stmt('iso9001', 'ISO 9001')], ['Conformity and effectiveness – ISO 14001:2026', stmt('iso14001', 'ISO 14001')],
    ['Conformity and effectiveness – ISO 45001:2018', stmt('iso45001', 'ISO 45001')], ['Legal and other requirements', stmt('legal', 'Legal')],
    ['Number of Major NC findings', a.counts.major], ['Number of Minor NC findings', a.counts.minor], ['Number of OFIs', a.counts.ofi], ['Number of checklist rows rated Conforms', a.counts.conforms],
    ['Good practices observed', F.good_practice], ['Limitations (sample, access, remote methods, unresolved disagreements)', F.limitations],
    ['Report approved by (GHQCI, or COO / delegate for section 5.2 c) audits)', [F.approved_by, F.approved_on].filter(Boolean).join(' – ')], ['Report issued (within 7 calendar days of the closing meeting)', a.report_issued_on ?? '']])}
  ${grid(['Recipient', 'Required when', 'Date sent', 'Method'], (P.distribution ?? []).map((x: any) => [x.recipient, x.required, x.date_sent, x.method]))}

  <h2>Part G – Closing meeting and auditee sign-off</h2>
  ${kv([['Closing meeting date and attendees', [G.date, G.attendees].filter(Boolean).join(' – ')], ['Auditee confirmation', G.confirmation === 'disagree' ? `Disagrees with finding(s) ${G.disagree_findings ?? ''} (referred to the GHQCI, or COO / delegate, for decision within 5 working days)` : G.confirmation === 'agree' ? 'Confirms the findings presented are factually accurate' : ''],
    ['Reasons for disagreement and decision', G.reasons]])}
  ${grid(['Role', 'Name', 'Date'], [['Lead auditor', G.lead_name, G.lead_date], ['Process owner / auditee manager', G.owner_name, G.owner_date], ['Auditee representative (optional)', G.rep_name, G.rep_date]].filter((r) => r[1] || r[0] !== 'Auditee representative (optional)'))}

  <h2>Part H – Follow-up and close-out</h2>
  ${grid(['Finding No.', 'NCR No.', 'Implementation verified (date, evidence)', 'Effectiveness verified (date, evidence)', 'Result', 'Verified by (independent of the process)'],
    a.findings.filter((f: any) => f.rating !== 'OFI').map((f: any) => [f.finding_no, f.ncr_no, f.impl_verified, f.eff_verified, f.result, f.verified_by]))}
  ${kv([['Audit closed by (GHQCI) – all findings closed or transferred to the NCR Register with approved dates', [H.closed_by, a.closed_on].filter(Boolean).join(' – ')]])}
  <div class="foot">ALK-FRM-116 IMS Internal Audit Checklist and Report (V3 draft) · used with ALK-STD-017 IMS Audit Management Standard · generated ${h(todayISO())} by the Aletek Compliance app. Names and dates entered in the app stand in for signatures.</div>
  </body></html>`;
}
