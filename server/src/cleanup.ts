import type { DB } from './db.js';
import { tx } from './db.js';
import { audit } from './audit.js';
import { requireHSEQ, type Ctx } from './access.js';
import { notFound } from './errors.js';
import { generateForSite } from './schedule.js';
import { todayISO } from './dates.js';

/** Remove evidence rows and anything that points at them (notifications, supersede links). */
function dropEvidence(db: DB, where: string, ...args: unknown[]): number {
  const ids = (db.prepare(`SELECT id FROM evidence WHERE ${where}`).all(...args) as { id: number }[]).map((r) => r.id);
  for (const id of ids) {
    db.prepare('UPDATE evidence SET supersedes_id = NULL WHERE supersedes_id = ?').run(id);
    db.prepare('DELETE FROM notification WHERE evidence_id = ?').run(id);
  }
  for (const id of ids) db.prepare('DELETE FROM evidence WHERE id = ?').run(id);
  return ids.length;
}

function dropActions(db: DB, where: string, ...args: unknown[]): number {
  const ids = (db.prepare(`SELECT id FROM action WHERE ${where}`).all(...args) as { id: number }[]).map((r) => r.id);
  for (const id of ids) {
    dropEvidence(db, 'action_id = ?', id);
    db.prepare('DELETE FROM notification WHERE action_id = ?').run(id);
    db.prepare('UPDATE action SET repeat_of_action_id = NULL WHERE repeat_of_action_id = ?').run(id);
  }
  for (const id of ids) db.prepare('DELETE FROM action WHERE id = ?').run(id);
  return ids.length;
}

/**
 * Delete an inspection for good: its answers, the actions raised from it and their photos.
 * For test or mistaken audits. The deletion itself stays in the audit log.
 */
export function deleteInspection(db: DB, ctx: Ctx, id: number) {
  requireHSEQ(ctx);
  const ins = db.prepare('SELECT id, doc_no, site_id, template, conducted_on, status FROM inspection WHERE id = ?').get(id) as any;
  if (!ins) throw notFound('Inspection not found');
  return tx(db, () => {
    const photos = dropEvidence(db, 'question_id IN (SELECT id FROM inspection_question WHERE inspection_id = ?)', id);
    const actions = dropActions(db, 'inspection_id = ?', id);
    db.prepare('DELETE FROM inspection_question WHERE inspection_id = ?').run(id);
    db.prepare('DELETE FROM inspection WHERE id = ?').run(id);
    audit(db, ctx.user.id, 'inspection', id, { action: 'deleted', ...ins, actions_deleted: actions, photos_deleted: photos });
    return { deleted: ins.doc_no, actions, photos };
  });
}

/**
 * Clear the task list: every task (done, in progress or planned), its evidence and reminders, then
 * build a fresh 12 months from today. Keeps sites, the task library, site facts, last-service baselines,
 * inspections and actions (actions raised from a task lose the link to it).
 */
export function clearTasks(db: DB, ctx: Ctx) {
  requireHSEQ(ctx);
  const result = tx(db, () => {
    const tasks = (db.prepare('SELECT COUNT(*) AS n FROM task_instance').get() as { n: number }).n;
    const files = dropEvidence(db, 'task_instance_id IS NOT NULL');
    db.prepare('UPDATE action SET task_instance_id = NULL WHERE task_instance_id IS NOT NULL').run();
    db.prepare('UPDATE inspection SET task_instance_id = NULL WHERE task_instance_id IS NOT NULL').run();
    db.prepare('UPDATE ims_audit SET task_instance_id = NULL WHERE task_instance_id IS NOT NULL').run();
    db.prepare('DELETE FROM notification WHERE task_instance_id IS NOT NULL').run();
    db.prepare('DELETE FROM task_instance').run();
    audit(db, ctx.user.id, 'task_instance', '*', { action: 'cleared', tasks_deleted: tasks, files_deleted: files });
    return { tasks, files };
  });
  let created = 0;
  for (const { id } of db.prepare('SELECT id FROM site WHERE active = 1').all() as { id: string }[]) {
    created += generateForSite(db, id, { from: todayISO(), userId: ctx.user.id }).created;
  }
  return { ...result, created };
}
