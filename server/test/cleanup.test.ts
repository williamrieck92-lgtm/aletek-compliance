// Clearing test data: delete one inspection; clear the whole task list and rebuild it.
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { freshDb, ctxFor, HSEQ, BDG_LEAD, memStorage, file, userId } from './helpers.js';
import { generateForSite } from '../src/schedule.js';
import { startTask } from '../src/tasks.js';
import { addEvidence } from '../src/evidence.js';
import { createInspection, answerQuestion, completeInspection } from '../src/inspections.js';
import { createAction } from '../src/actions.js';
import { clearTasks, deleteInspection } from '../src/cleanup.js';
import type { DB } from '../src/db.js';

const FROM = '2026-12-07';
let db: DB;
beforeEach(() => { process.env.TODAY = FROM; db = freshDb(); for (const s of ['BDG', 'ELP']) generateForSite(db, s, { from: FROM }); });
afterEach(() => { delete process.env.TODAY; });
const n = (sql: string, ...a: unknown[]) => (db.prepare(sql).get(...a) as { n: number }).n;

describe('clean up', () => {
  it('deletes a completed inspection with its answers, actions and photos', async () => {
    const hseq = ctxFor(db, HSEQ);
    const keep = createInspection(db, hseq, { site_id: 'BDG', template: 'hse_audit' }) as any;
    const ins = createInspection(db, hseq, { site_id: 'BDG', template: 'fire_audit' }) as any;
    const q = db.prepare("SELECT id FROM inspection_question WHERE inspection_id = ? AND kind = 'question' LIMIT 1").get(ins.id) as { id: number };
    answerQuestion(db, hseq, q.id, { answer: 'No', comment: 'test', action: { title: 'Fix it', priority: 'High' } });
    await addEvidence(db, memStorage(), hseq, { question_id: q.id }, file(), { type: 'photo' } as any);
    for (const o of db.prepare("SELECT id FROM inspection_question WHERE inspection_id = ? AND kind = 'question' AND answer IS NULL").all(ins.id) as { id: number }[]) {
      answerQuestion(db, hseq, o.id, { answer: 'N/A' });
    }
    completeInspection(db, hseq, ins.id, { site_rep_name: 'Test' });
    expect(n('SELECT COUNT(*) n FROM action WHERE inspection_id = ?', ins.id)).toBe(1);

    expect(() => deleteInspection(db, ctxFor(db, BDG_LEAD), ins.id)).toThrow(/HSEQ/);
    const r = deleteInspection(db, hseq, ins.id);
    expect(r).toMatchObject({ actions: 1, photos: 1 });
    expect(n('SELECT COUNT(*) n FROM inspection WHERE id = ?', ins.id)).toBe(0);
    expect(n('SELECT COUNT(*) n FROM inspection_question WHERE inspection_id = ?', ins.id)).toBe(0);
    expect(n('SELECT COUNT(*) n FROM action WHERE inspection_id = ?', ins.id)).toBe(0);
    expect(n('SELECT COUNT(*) n FROM evidence WHERE question_id = ?', q.id)).toBe(0);
    expect(n('SELECT COUNT(*) n FROM inspection WHERE id = ?', keep.id)).toBe(1);
    expect(n("SELECT COUNT(*) n FROM audit_log WHERE entity = 'inspection' AND entity_id = ?", String(ins.id))).toBeGreaterThan(0);
  });

  it('clears every task and builds a fresh 12 months, keeping actions and inspections', async () => {
    const hseq = ctxFor(db, HSEQ);
    const t = db.prepare("SELECT id FROM task_instance WHERE site_id = 'BDG' AND state = 'Planned' ORDER BY due_date LIMIT 1").get() as { id: number };
    startTask(db, hseq, t.id);
    await addEvidence(db, memStorage(), hseq, { task_instance_id: t.id }, file(), { type: 'photo' } as any);
    const a = createAction(db, hseq, { site_id: 'BDG', source: 'task', task_instance_id: t.id, title: 'From a task', priority: 'Low', assignee: userId(db, HSEQ), due_date: '2027-01-31' } as any) as any;
    const ins = createInspection(db, hseq, { site_id: 'BDG', template: 'hse_audit', task_instance_id: t.id }) as any;
    const before = n('SELECT COUNT(*) n FROM task_instance');

    const r = clearTasks(db, hseq);
    expect(r.tasks).toBe(before);
    expect(r.files).toBe(1);
    expect(r.created).toBeGreaterThan(100);
    expect(n("SELECT COUNT(*) n FROM task_instance WHERE state <> 'Planned' AND state <> 'Pending configuration'")).toBe(0);
    expect(n('SELECT COUNT(*) n FROM evidence WHERE task_instance_id IS NOT NULL')).toBe(0);
    expect(n('SELECT COUNT(*) n FROM action WHERE id = ? AND task_instance_id IS NULL', a.id)).toBe(1);
    expect(n('SELECT COUNT(*) n FROM inspection WHERE id = ? AND task_instance_id IS NULL', ins.id)).toBe(1);
    expect(() => clearTasks(db, ctxFor(db, BDG_LEAD))).toThrow(/HSEQ/);
  });
});
