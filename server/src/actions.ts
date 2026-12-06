import type { DB } from './db.js';
import { getSetting } from './db.js';
import { audit } from './audit.js';
import { bad, forbid, notFound } from './errors.js';
import { canRaiseAction, isHSEQ, rolesAt, type Ctx } from './access.js';
import { addDays, todayISO } from './dates.js';

export const PRIORITIES = ['Low', 'Medium', 'High', 'Critical'] as const;
export type Priority = (typeof PRIORITIES)[number];
export const DEFAULT_SLA_DAYS: Record<Priority, number> = { Critical: 1, High: 7, Medium: 30, Low: 90 };

export function slaDays(db: DB): Record<Priority, number> {
  return { ...DEFAULT_SLA_DAYS, ...getSetting(db, 'action_sla_days', {}) };
}

export interface NewAction {
  site_id: string; source: 'task' | 'inspection' | 'incident'; source_ref?: string | null; title: string; description?: string | null;
  priority: Priority; assignee: number; due_date?: string | null; task_instance_id?: number | null; inspection_id?: number | null;
  question_code?: string | null; asset_id?: number | null; root_cause?: string | null;
}

/** Same question (previous inspection of the same template/site) or same asset/template → repeat finding. */
function findRepeat(db: DB, a: NewAction): number | null {
  if (a.inspection_id && a.question_code) {
    const cur = db.prepare('SELECT template, site_id, conducted_on FROM inspection WHERE id = ?').get(a.inspection_id) as any;
    const prev = db.prepare(`SELECT id FROM inspection WHERE template = ? AND site_id = ? AND id <> ? AND conducted_on <= ?
       ORDER BY conducted_on DESC, id DESC LIMIT 1`).get(cur.template, cur.site_id, a.inspection_id, cur.conducted_on) as { id: number } | undefined;
    if (prev) {
      const hit = db.prepare('SELECT id FROM action WHERE inspection_id = ? AND question_code = ? ORDER BY id LIMIT 1').get(prev.id, a.question_code) as { id: number } | undefined;
      if (hit) return hit.id;
    }
  }
  if (a.asset_id) {
    const hit = db.prepare('SELECT id FROM action WHERE asset_id = ? ORDER BY id DESC LIMIT 1').get(a.asset_id) as { id: number } | undefined;
    if (hit) return hit.id;
  }
  if (a.task_instance_id) {
    const t = db.prepare('SELECT template_id, site_id FROM task_instance WHERE id = ?').get(a.task_instance_id) as any;
    const hit = db.prepare(`SELECT a.id FROM action a JOIN task_instance i ON i.id = a.task_instance_id
       WHERE i.template_id = ? AND i.site_id = ? AND a.task_instance_id <> ? ORDER BY a.id DESC LIMIT 1`).get(t.template_id, t.site_id, a.task_instance_id) as { id: number } | undefined;
    if (hit) return hit.id;
  }
  return null;
}

export function createAction(db: DB, ctx: Ctx, a: NewAction, opts: { skipPermission?: boolean; createdOn?: string } = {}) {
  if (!opts.skipPermission && !canRaiseAction(ctx, a.site_id)) throw forbid('You cannot raise actions at this site');
  if (!a.title?.trim()) throw bad('Action title required');
  if (!PRIORITIES.includes(a.priority)) throw bad('Invalid priority');
  if (!a.assignee) throw bad('Every action needs an owner');
  const created = opts.createdOn ?? todayISO();
  const due = a.due_date || addDays(created, slaDays(db)[a.priority]);
  const repeatOf = findRepeat(db, a);
  const r = db.prepare(`INSERT INTO action(site_id, source, source_ref, task_instance_id, inspection_id, question_code, asset_id, title, description,
      priority, assignee, due_date, created_by, created_on, root_cause, repeat_of_action_id) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
    a.site_id, a.source, a.source_ref ?? null, a.task_instance_id ?? null, a.inspection_id ?? null, a.question_code ?? null, a.asset_id ?? null,
    a.title.trim(), a.description ?? null, a.priority, a.assignee, due, ctx.user.id, created, a.root_cause ?? null, repeatOf);
  const id = Number(r.lastInsertRowid);
  audit(db, ctx.user.id, 'action', id, { created: a.title, priority: a.priority, due, repeat_of: repeatOf });
  return getAction(db, id)!;
}

export function getAction(db: DB, id: number) {
  return db.prepare(`SELECT a.*, u.name AS assignee_name, v.name AS verified_by_name, c.name AS created_by_name,
      (SELECT COUNT(*) FROM evidence e WHERE e.action_id = a.id AND e.superseded = 0) AS evidence_count
    FROM action a JOIN app_user u ON u.id = a.assignee LEFT JOIN app_user v ON v.id = a.verified_by JOIN app_user c ON c.id = a.created_by
    WHERE a.id = ?`).get(id) as any;
}

export function listActions(db: DB, ctx: Ctx, f: { site?: string; status?: string; priority?: string; inspection_id?: number; open?: boolean } = {}) {
  const where: string[] = [];
  const args: (string | number)[] = [];
  if (f.site) { where.push('a.site_id = ?'); args.push(f.site); }
  if (f.status) { where.push('a.status = ?'); args.push(f.status); }
  if (f.priority) { where.push('a.priority = ?'); args.push(f.priority); }
  if (f.inspection_id) { where.push('a.inspection_id = ?'); args.push(f.inspection_id); }
  if (f.open) where.push("a.status <> 'Verified'");
  const rows = db.prepare(`SELECT a.*, u.name AS assignee_name, s.jurisdiction,
      (SELECT COUNT(*) FROM evidence e WHERE e.action_id = a.id AND e.superseded = 0) AS evidence_count
    FROM action a JOIN app_user u ON u.id = a.assignee JOIN site s ON s.id = a.site_id
    ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY CASE a.priority WHEN 'Critical' THEN 0 WHEN 'High' THEN 1 WHEN 'Medium' THEN 2 ELSE 3 END, a.due_date`).all(...args) as any[];
  return rows.filter((r) => isHSEQ(ctx) || rolesAt(ctx, r.site_id).size > 0 && (canRaiseAction(ctx, r.site_id) || r.assignee === ctx.user.id || rolesAt(ctx, r.site_id).has('VIEWER')));
}

const VERIFIER_ROLES = ['HSEQ_MANAGER', 'SITE_LEAD', 'PROD_SUPERVISOR', 'INTERNAL_AUDITOR', 'FIRE_SAFETY_ADVISER'];

/**
 * To do → In progress → Done (needs closure evidence) → Verified (needs a different person from the assignee).
 * "Closed" means Verified.
 */
export function updateAction(db: DB, ctx: Ctx, id: number, patch: { status?: string; closure_evidence?: string; root_cause?: string; assignee?: number; due_date?: string; priority?: string; description?: string }) {
  const a = getAction(db, id);
  if (!a) throw notFound('Action not found');
  if (!canRaiseAction(ctx, a.site_id) && a.assignee !== ctx.user.id) throw forbid();
  if (a.status === 'Verified') throw bad('Action is verified and closed');
  const next = { ...patch };
  if (next.status && !['To do', 'In progress', 'Done', 'Verified'].includes(next.status)) throw bad('Invalid status');
  const closure = next.closure_evidence ?? a.closure_evidence;
  if (next.status === 'Done') {
    if (!closure?.trim() && a.evidence_count === 0) throw bad('Closure evidence is required to mark an action Done');
  }
  if (next.status === 'Verified') {
    if (a.status !== 'Done') throw bad('Only a Done action can be verified');
    // Single-user mode (one person runs the tool on their iPad/iPhone): self-verification is allowed and logged as such.
    if (a.assignee === ctx.user.id && !getSetting(db, 'single_user', false)) throw bad('Verification must be by someone other than the assignee');
    const roles = rolesAt(ctx, a.site_id);
    if (!VERIFIER_ROLES.some((r) => roles.has(r as any))) throw forbid('You cannot verify actions at this site');
    if (a.assignee === ctx.user.id) audit(db, ctx.user.id, 'action', id, { self_verified: true, reason: 'single-user mode' });
  }
  const sets: string[] = [];
  const args: (string | number | null)[] = [];
  const set = (k: string, v: string | number | null) => { sets.push(`${k} = ?`); args.push(v); };
  if (next.closure_evidence !== undefined) set('closure_evidence', next.closure_evidence);
  if (next.root_cause !== undefined) set('root_cause', next.root_cause);
  if (next.description !== undefined) set('description', next.description);
  if (next.assignee !== undefined) set('assignee', next.assignee);
  if (next.due_date !== undefined) set('due_date', next.due_date);
  if (next.priority !== undefined) { if (!PRIORITIES.includes(next.priority as any)) throw bad('Invalid priority'); set('priority', next.priority); }
  if (next.status) {
    set('status', next.status);
    if (next.status === 'Done') set('done_on', todayISO());
    if (next.status === 'Verified') { set('verified_by', ctx.user.id); set('verified_on', new Date().toISOString()); }
  }
  if (!sets.length) return a;
  db.prepare(`UPDATE action SET ${sets.join(', ')} WHERE id = ?`).run(...args, id);
  audit(db, ctx.user.id, 'action', id, { before: { status: a.status }, patch });
  return getAction(db, id);
}
