import type { DB } from './db.js';
import { tx } from './db.js';
import { audit } from './audit.js';
import { todayISO, type ISODate } from './dates.js';
import { displayStatus, evalCondition, horizon, isEscalated, plan, type DisplayStatus, type FrequencyCode, type TemplateSchedule } from './recurrence.js';
import { canSeeInstance, type Ctx } from './access.js';

export interface TemplateRow extends TemplateSchedule {
  id: string; module: 'fire' | 'hse'; category: string; title: string; legal_ref: string; role_code: string;
  evidence_required: string; evidence_min_files: number; certificate_required: number; sites: string;
  asset_condition: string | null; statutory: number; requires_approval: number; verify_flag: number; verify_note: string | null;
  active: number; version: number; aims_doc_ref: string | null;
}
export interface SiteRow {
  id: string; name: string; country: string; jurisdiction: string; timezone: string; compliance_year_start_month: number;
  asset_flags: string; active: number;
}

export function getSite(db: DB, id: string) {
  return db.prepare('SELECT * FROM site WHERE id = ?').get(id) as SiteRow | undefined;
}

export function templateApplies(t: TemplateRow, site: SiteRow): boolean {
  if (!t.active || !site.active) return false;
  const sites = JSON.parse(t.sites) as string[];
  if (!sites.includes(site.id)) return false;
  return evalCondition(t.asset_condition, JSON.parse(site.asset_flags || '{}'));
}

/** Default assignee: first user holding the template role at the site, else the site lead, else HSEQ manager. */
export function defaultAssignee(db: DB, role: string, siteId: string): number | null {
  const q = (r: string) =>
    db.prepare(`SELECT user_id FROM site_role WHERE role_code = ? AND (site_id = ? OR site_id = '*') ORDER BY site_id = '*', user_id LIMIT 1`).get(r, siteId) as
      | { user_id: number } | undefined;
  return (q(role) ?? q('SITE_LEAD') ?? q('PROD_SUPERVISOR') ?? q('HSEQ_MANAGER'))?.user_id ?? null;
}

function lastCompleted(db: DB, templateId: string, siteId: string): ISODate | null {
  const done = db.prepare(`SELECT MAX(completed_on) AS d FROM task_instance WHERE template_id = ? AND site_id = ? AND state = 'Done'`).get(templateId, siteId) as { d: string | null };
  if (done.d) return done.d.slice(0, 10);
  const b = db.prepare('SELECT last_completed_on AS d FROM task_baseline WHERE template_id = ? AND site_id = ?').get(templateId, siteId) as { d: string } | undefined;
  return b?.d ?? null;
}

/**
 * Creates instances for the next 12 months from `from`. Idempotent: the unique index on
 * (template, site, period_label) for non-superseded rows plus INSERT OR IGNORE means re-runs add nothing.
 */
export function generateForSite(db: DB, siteId: string, opts: { from?: ISODate; months?: number; userId?: number | null; templateId?: string } = {}) {
  const site = getSite(db, siteId);
  if (!site) throw new Error(`Unknown site ${siteId}`);
  const from = opts.from ?? todayISO();
  const to = horizon(from, opts.months ?? 12);
  const templates = (opts.templateId
    ? db.prepare('SELECT * FROM task_template WHERE id = ?').all(opts.templateId)
    : db.prepare("SELECT * FROM task_template WHERE active = 1 AND frequency_code <> 'EVENT'").all()) as unknown as TemplateRow[];
  const ins = db.prepare(`INSERT OR IGNORE INTO task_instance(template_id, site_id, period_label, due_date, window_open_date, assigned_to, created_on)
    VALUES (?, ?, ?, ?, ?, ?, ?)`);
  const now = new Date().toISOString();
  return tx(db, () => {
    let created = 0;
    let skippedExisting = 0;
    for (const t of templates) {
      if (t.frequency_code === 'EVENT' || !templateApplies(t, site)) continue;
      const occ = plan({ template: t, from, to, lastCompletedOn: t.anchor === 'service' ? lastCompleted(db, t.id, siteId) : null, complianceYearStartMonth: site.compliance_year_start_month });
      const assignee = defaultAssignee(db, t.role_code, siteId);
      for (const o of occ) {
        // service tasks: do not create a second open occurrence while an earlier one is still open
        const r = ins.run(t.id, siteId, o.period_label, o.due_date, o.window_open_date, assignee, now);
        if (Number(r.changes)) created++;
        else skippedExisting++;
      }
    }
    reconcileSite(db, siteId, opts.userId ?? null, false);
    audit(db, opts.userId ?? null, 'site', siteId, { action: 'generate', from, to, created });
    return { site: siteId, from, to, created, skippedExisting };
  });
}

/** Supersede untouched future instances whose template no longer applies (asset flag off, site removed, template inactive). */
export function reconcileSite(db: DB, siteId: string, userId: number | null, wrap = true) {
  const run = () => {
    const site = getSite(db, siteId)!;
    const rows = db.prepare(`SELECT i.id, t.* , i.id AS iid FROM task_instance i JOIN task_template t ON t.id = i.template_id
      WHERE i.site_id = ? AND i.state = 'Planned' AND NOT EXISTS (SELECT 1 FROM evidence e WHERE e.task_instance_id = i.id)`).all(siteId) as unknown as (TemplateRow & { iid: number })[];
    let superseded = 0;
    for (const r of rows) {
      if (!templateApplies(r, site)) {
        db.prepare("UPDATE task_instance SET state = 'Superseded', notes = COALESCE(notes,'') || '[not applicable to site config]' WHERE id = ?").run(r.iid);
        audit(db, userId, 'task_instance', r.iid, { state: 'Superseded', reason: 'template no longer applies to site' });
        superseded++;
      }
    }
    return superseded;
  };
  return wrap ? tx(db, run) : run();
}

/** After a service-based task is completed, re-roll later untouched instances from the completion date. */
export function rerollServiceTask(db: DB, templateId: string, siteId: string, afterDue: ISODate, userId: number | null) {
  const t = db.prepare('SELECT * FROM task_template WHERE id = ?').get(templateId) as unknown as TemplateRow;
  if (t.anchor !== 'service') return { superseded: 0 };
  const rows = db.prepare(`SELECT id FROM task_instance i WHERE template_id = ? AND site_id = ? AND state = 'Planned' AND due_date > ?
    AND NOT EXISTS (SELECT 1 FROM evidence e WHERE e.task_instance_id = i.id)`).all(templateId, siteId, afterDue) as { id: number }[];
  for (const r of rows) {
    db.prepare("UPDATE task_instance SET state = 'Superseded', notes = COALESCE(notes,'') || '[re-rolled from last service]' WHERE id = ?").run(r.id);
  }
  if (rows.length) audit(db, userId, 'task_instance', rows.map((r) => r.id).join(','), { state: 'Superseded', reason: 'service re-roll' });
  return { superseded: rows.length };
}

export interface InstanceView {
  id: number; template_id: string; site_id: string; period_label: string; due_date: string; window_open_date: string;
  assigned_to: number | null; assignee_name: string | null; state: string; completed_on: string | null; result: string | null;
  notes: string | null; na_reason: string | null; approved_by: number | null; approved_on: string | null; due_changed_reason: string | null;
  module: 'fire' | 'hse'; category: string; title: string; legal_ref: string; role_code: string; frequency_code: FrequencyCode;
  evidence_required: string; evidence_min_files: number; certificate_required: number; statutory: number; requires_approval: number;
  verify_flag: number; verify_note: string | null; jurisdiction: string; site_name: string; evidence_count: number;
  status: DisplayStatus; escalated: boolean; anchor: string; event_ref: string | null;
}

export interface InstanceFilter {
  site?: string; module?: string; jurisdiction?: string; role?: string; frequency?: string; status?: string;
  from?: string; to?: string; templateId?: string; includeSuperseded?: boolean; q?: string;
}

export function listInstances(db: DB, ctx: Ctx | null, f: InstanceFilter = {}, today = todayISO()): InstanceView[] {
  const where: string[] = [];
  const args: (string | number)[] = [];
  if (!f.includeSuperseded) where.push("i.state <> 'Superseded'");
  if (f.site) { where.push('i.site_id = ?'); args.push(f.site); }
  if (f.module) { where.push('t.module = ?'); args.push(f.module); }
  if (f.jurisdiction) { where.push('s.jurisdiction = ?'); args.push(f.jurisdiction); }
  if (f.role) { where.push('t.role_code = ?'); args.push(f.role); }
  if (f.frequency) { where.push('t.frequency_code = ?'); args.push(f.frequency); }
  if (f.from) { where.push('i.due_date >= ?'); args.push(f.from); }
  if (f.to) { where.push('i.due_date <= ?'); args.push(f.to); }
  if (f.templateId) { where.push('i.template_id = ?'); args.push(f.templateId); }
  if (f.q) { where.push('(t.title LIKE ? OR t.id LIKE ?)'); args.push(`%${f.q}%`, `%${f.q}%`); }
  const sql = `SELECT i.*, t.module, t.category, t.title, t.legal_ref, t.role_code, t.frequency_code, t.evidence_required, t.evidence_min_files,
      t.certificate_required, t.statutory, t.requires_approval, t.verify_flag, t.verify_note, t.anchor, s.jurisdiction, s.name AS site_name,
      u.name AS assignee_name,
      (SELECT COUNT(*) FROM evidence e WHERE e.task_instance_id = i.id AND e.superseded = 0) AS evidence_count
    FROM task_instance i JOIN task_template t ON t.id = i.template_id JOIN site s ON s.id = i.site_id
    LEFT JOIN app_user u ON u.id = i.assigned_to
    ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY i.due_date, i.site_id, t.id`;
  const rows = db.prepare(sql).all(...args) as unknown as InstanceView[];
  const out: InstanceView[] = [];
  for (const r of rows) {
    if (ctx && !canSeeInstance(ctx, r)) continue;
    r.status = displayStatus({ state: r.state, due_date: r.due_date, window_open_date: r.window_open_date, frequency_code: r.frequency_code, evidence_count: r.evidence_count, evidence_min: r.evidence_min_files }, today);
    r.escalated = isEscalated(r.status, !!r.statutory, r.due_date, today);
    if (f.status && r.status !== f.status) continue;
    out.push(r);
  }
  return out;
}

export function getInstance(db: DB, id: number, today = todayISO()): InstanceView | undefined {
  const sql = `SELECT i.*, t.module, t.category, t.title, t.legal_ref, t.role_code, t.frequency_code, t.evidence_required, t.evidence_min_files,
      t.certificate_required, t.statutory, t.requires_approval, t.verify_flag, t.verify_note, t.anchor, s.jurisdiction, s.name AS site_name,
      u.name AS assignee_name,
      (SELECT COUNT(*) FROM evidence e WHERE e.task_instance_id = i.id AND e.superseded = 0) AS evidence_count
    FROM task_instance i JOIN task_template t ON t.id = i.template_id JOIN site s ON s.id = i.site_id
    LEFT JOIN app_user u ON u.id = i.assigned_to WHERE i.id = ?`;
  const r = db.prepare(sql).get(id) as unknown as InstanceView | undefined;
  if (!r) return undefined;
  r.status = displayStatus({ state: r.state, due_date: r.due_date, window_open_date: r.window_open_date, frequency_code: r.frequency_code, evidence_count: r.evidence_count, evidence_min: r.evidence_min_files }, today);
  r.escalated = isEscalated(r.status, !!r.statutory, r.due_date, today);
  return r;
}
