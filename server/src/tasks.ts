import type { DB } from './db.js';
import { tx } from './db.js';
import { audit } from './audit.js';
import { bad, forbid, notFound } from './errors.js';
import { assertNotAuditorWrite, canManageSite, canWorkInstance, isHSEQ, requireHSEQ, type Ctx } from './access.js';
import { generateForSite, getInstance, rerollServiceTask, defaultAssignee } from './schedule.js';
import { createAction } from './actions.js';
import { todayISO, addDays } from './dates.js';
import { windowOpen } from './recurrence.js';

function load(db: DB, ctx: Ctx, id: number) {
  const i = getInstance(db, id);
  if (!i) throw notFound('Task not found');
  if (!canWorkInstance(ctx, i)) throw forbid('You cannot work on this task');
  assertNotAuditorWrite(ctx);
  if (i.state === 'Superseded') throw bad('Task was superseded');
  if (i.state === 'Pending configuration') throw bad(`Site fact needed before this task can be worked: ${(i.missing_facts ?? []).join(', ')}. The HSEQ Manager sets it on the Site facts screen, or marks the task N/A.`);
  return i;
}

export function startTask(db: DB, ctx: Ctx, id: number) {
  const i = load(db, ctx, id);
  if (i.state !== 'Planned') throw bad(`Cannot start a task in state ${i.state}`);
  db.prepare("UPDATE task_instance SET state = 'In progress' WHERE id = ?").run(id);
  audit(db, ctx.user.id, 'task_instance', id, { state: ['Planned', 'In progress'] });
  return getInstance(db, id);
}

/** Checks minimum evidence: file count, and a certificate with expiry where the template requires one. */
export function evidenceProblems(db: DB, id: number): string[] {
  const i = getInstance(db, id)!;
  const ev = db.prepare('SELECT type, expires_on FROM evidence WHERE task_instance_id = ? AND superseded = 0').all(id) as { type: string; expires_on: string | null }[];
  const problems: string[] = [];
  if (ev.length < i.evidence_min_files) problems.push(`Needs at least ${i.evidence_min_files} evidence file(s): ${i.evidence_required}`);
  if (i.certificate_required && !ev.some((e) => e.type === 'certificate' && e.expires_on)) problems.push('Needs a certificate with an expiry date');
  if (ev.some((e) => e.type === 'certificate' && !e.expires_on)) problems.push('Every certificate must have an expiry date');
  return problems;
}

export function completeTask(db: DB, ctx: Ctx, id: number, body: { result: 'Pass' | 'Fail' | 'N/A'; completed_on?: string; notes?: string; action?: { title?: string; priority?: string } }) {
  const i = load(db, ctx, id);
  if (!['Planned', 'In progress'].includes(i.state)) throw bad(`Cannot complete a task in state ${i.state}`);
  if (!['Pass', 'Fail', 'N/A'].includes(body.result)) throw bad('result must be Pass, Fail or N/A');
  const problems = evidenceProblems(db, id);
  if (problems.length) throw bad(`Cannot mark Done without minimum evidence. ${problems.join('; ')}`);
  const completedOn = body.completed_on ?? todayISO();
  if (completedOn > todayISO()) throw bad('Completion date cannot be in the future');
  return tx(db, () => {
    const newState = i.requires_approval ? 'Awaiting approval' : 'Done';
    db.prepare('UPDATE task_instance SET state = ?, completed_on = ?, completed_by = ?, result = ?, notes = COALESCE(?, notes) WHERE id = ?').run(
      newState, completedOn, ctx.user.id, body.result, body.notes ?? null, id);
    audit(db, ctx.user.id, 'task_instance', id, { state: [i.state, newState], result: body.result, completed_on: completedOn });
    let actionId: number | null = null;
    if (body.result === 'Fail') {
      actionId = createAction(db, ctx, {
        site_id: i.site_id, source: 'task', source_ref: `${i.template_id} ${i.period_label}`, task_instance_id: id,
        title: body.action?.title || `Failed: ${i.title}`, description: body.notes ?? null,
        priority: (body.action?.priority as any) || (i.statutory ? 'High' : 'Medium'),
        assignee: i.assigned_to ?? ctx.user.id,
      }, { skipPermission: true }).id;
    }
    if (newState === 'Done') finalise(db, ctx.user.id, id);
    return { task: getInstance(db, id), actionId };
  });
}

function finalise(db: DB, userId: number, id: number) {
  const i = getInstance(db, id)!;
  db.prepare('UPDATE evidence SET locked = 1 WHERE task_instance_id = ?').run(id);
  if (i.anchor === 'service') {
    rerollServiceTask(db, i.template_id, i.site_id, i.due_date, userId, i.frequency_code);
    generateForSite(db, i.site_id, { templateId: i.template_id, userId, from: todayISO() < i.due_date ? todayISO() : i.due_date });
  }
}

export function approveTask(db: DB, ctx: Ctx, id: number) {
  requireHSEQ(ctx);
  const i = getInstance(db, id);
  if (!i) throw notFound();
  if (i.state !== 'Awaiting approval') throw bad('Task is not awaiting approval');
  return tx(db, () => {
    db.prepare("UPDATE task_instance SET state = 'Done', approved_by = ?, approved_on = ? WHERE id = ?").run(ctx.user.id, new Date().toISOString(), id);
    audit(db, ctx.user.id, 'task_instance', id, { state: ['Awaiting approval', 'Done'], approved: true });
    finalise(db, ctx.user.id, id);
    return getInstance(db, id);
  });
}

export function rejectTask(db: DB, ctx: Ctx, id: number, reason: string) {
  requireHSEQ(ctx);
  if (!reason) throw bad('Reason required');
  db.prepare("UPDATE task_instance SET state = 'In progress', notes = COALESCE(notes,'') || ? WHERE id = ? AND state = 'Awaiting approval'").run(`\n[Returned: ${reason}]`, id);
  audit(db, ctx.user.id, 'task_instance', id, { state: ['Awaiting approval', 'In progress'], reason });
  return getInstance(db, id);
}

export function markNotApplicable(db: DB, ctx: Ctx, id: number, reason: string) {
  requireHSEQ(ctx);
  if (!reason?.trim()) throw bad('A reason is required to mark a task Not applicable');
  const i = getInstance(db, id);
  if (!i) throw notFound();
  db.prepare("UPDATE task_instance SET state = 'Not applicable', na_reason = ?, approved_by = ?, approved_on = ? WHERE id = ?").run(reason, ctx.user.id, new Date().toISOString(), id);
  audit(db, ctx.user.id, 'task_instance', id, { state: [i.state, 'Not applicable'], reason });
  return getInstance(db, id);
}

/** Statutory due dates are locked: changing one needs a reason. Non-statutory dates can be moved by site managers. */
export function changeDueDate(db: DB, ctx: Ctx, id: number, newDue: string, reason?: string) {
  const i = getInstance(db, id);
  if (!i) throw notFound();
  if (!canManageSite(ctx, i.site_id)) throw forbid('Only the site lead or HSEQ Manager can move due dates');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(newDue)) throw bad('Invalid date');
  if (i.statutory && !reason?.trim()) throw bad('Statutory due dates are locked: a reason is required to change them');
  if (['Done', 'Not applicable', 'Superseded'].includes(i.state)) throw bad('Cannot move a closed task');
  const win = windowOpen(newDue, { frequency_code: i.frequency_code, anchor: i.anchor as any });
  db.prepare('UPDATE task_instance SET due_date = ?, window_open_date = ?, due_changed_reason = ? WHERE id = ?').run(newDue, win < newDue ? win : newDue, reason ?? null, id);
  audit(db, ctx.user.id, 'task_instance', id, { due_date: [i.due_date, newDue], reason: reason ?? null, statutory: !!i.statutory });
  return getInstance(db, id);
}

export function reassignTask(db: DB, ctx: Ctx, id: number, userId: number) {
  const i = getInstance(db, id);
  if (!i) throw notFound();
  if (!canManageSite(ctx, i.site_id)) throw forbid();
  db.prepare('UPDATE task_instance SET assigned_to = ? WHERE id = ?').run(userId, id);
  audit(db, ctx.user.id, 'task_instance', id, { assigned_to: [i.assigned_to, userId] });
  return getInstance(db, id);
}

/** EVENT tasks (critical defect notice, hot work permit, notifiable incident…) are created on demand. */
export function createEventTask(db: DB, ctx: Ctx, body: { template_id: string; site_id: string; due_date?: string; event_ref?: string; notes?: string }) {
  const t = db.prepare('SELECT * FROM task_template WHERE id = ?').get(body.template_id) as any;
  if (!t) throw notFound('Template not found');
  if (t.frequency_code !== 'EVENT') throw bad('Only event-driven templates can be raised manually');
  if (!JSON.parse(t.sites).includes(body.site_id)) throw bad('Template does not apply to this site');
  if (!isHSEQ(ctx) && !canManageSite(ctx, body.site_id) && !canWorkInstance(ctx, { site_id: body.site_id, role_code: t.role_code, module: t.module, assigned_to: null })) throw forbid();
  assertNotAuditorWrite(ctx);
  const due = body.due_date ?? addDays(todayISO(), 7);
  const label = `EVENT-${Date.now()}`;
  const r = db.prepare(`INSERT INTO task_instance(template_id, site_id, period_label, due_date, window_open_date, assigned_to, state, event_ref, notes, created_on)
     VALUES (?, ?, ?, ?, ?, ?, 'In progress', ?, ?, ?)`).run(t.id, body.site_id, label, due, todayISO(), defaultAssignee(db, t.role_code, body.site_id), body.event_ref ?? null, body.notes ?? null, new Date().toISOString());
  audit(db, ctx.user.id, 'task_instance', Number(r.lastInsertRowid), { created: 'event', template: t.id, event_ref: body.event_ref });
  return getInstance(db, Number(r.lastInsertRowid));
}
