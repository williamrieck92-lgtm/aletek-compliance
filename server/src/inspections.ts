import type { DB } from './db.js';
import { tx } from './db.js';
import { audit } from './audit.js';
import { bad, forbid, notFound } from './errors.js';
import { canReadSite, canRunInspection, type Ctx } from './access.js';
import { loadChecklist } from './seed.js';
import { score } from './scoring.js';
import { createAction, type Priority } from './actions.js';
import { defaultAssignee, getSite } from './schedule.js';
import { todayISO } from './dates.js';

export const TEMPLATES = { fire_audit: { prefix: 'FIRE', title: 'Building Fire Safety Compliance Audit' }, hse_audit: { prefix: 'HSE', title: 'HSE Compliance Audit' } } as const;
type Tpl = keyof typeof TEMPLATES;

export function nextDocNo(db: DB, template: Tpl, site: string, year: string) {
  const prefix = `${TEMPLATES[template].prefix}-${site}-${year}-`;
  const row = db.prepare("SELECT doc_no FROM inspection WHERE doc_no LIKE ? ORDER BY doc_no DESC LIMIT 1").get(prefix + '%') as { doc_no: string } | undefined;
  const n = row ? Number(row.doc_no.slice(prefix.length)) + 1 : 1;
  return prefix + String(n).padStart(3, '0');
}

export function createInspection(db: DB, ctx: Ctx, body: { site_id: string; template: Tpl; conducted_on?: string; personnel?: string; location?: string; task_instance_id?: number; doc_no?: string; prepared_by_name?: string }) {
  if (!TEMPLATES[body.template]) throw bad('template must be fire_audit or hse_audit');
  const site = getSite(db, body.site_id);
  if (!site) throw notFound('Site not found');
  if (!canRunInspection(ctx, body.site_id)) throw forbid('You cannot run inspections at this site');
  const conducted = body.conducted_on ?? todayISO();
  const checklist = loadChecklist(body.template);
  const flags = JSON.parse(site.asset_flags || '{}');
  return tx(db, () => {
    const docNo = body.doc_no ?? nextDocNo(db, body.template, body.site_id, conducted.slice(0, 4));
    const r = db.prepare(`INSERT INTO inspection(site_id, template, doc_no, title, conducted_on, prepared_by, prepared_by_name, personnel, location, task_instance_id)
       VALUES (?,?,?,?,?,?,?,?,?,?)`).run(body.site_id, body.template, docNo, `Aletek ${site.name} ${TEMPLATES[body.template].title} ${conducted.slice(0, 4)}`,
      conducted, ctx.user.id, body.prepared_by_name ?? ctx.user.name, body.personnel ?? null, body.location ?? null, body.task_instance_id ?? null);
    const id = Number(r.lastInsertRowid);
    const ins = db.prepare(`INSERT INTO inspection_question(inspection_id, section_id, section_title, section_group, seq, code, text, kind, scored, answer, comment)
       VALUES (?,?,?,?,?,?,?,?,?,?,?)`);
    let seq = 0;
    for (const s of checklist.sections) {
      for (const q of s.questions) {
        const off = q.asset_flag && !flags[q.asset_flag];
        ins.run(id, s.id, s.title, s.group, seq++, q.code, q.text, q.kind ?? 'question', q.scored === false ? 0 : 1, off ? 'N/A' : null, off ? `Not installed at site (asset flag ${q.asset_flag} off)` : null);
      }
    }
    audit(db, ctx.user.id, 'inspection', id, { created: docNo, template: body.template, site: body.site_id });
    return getInspection(db, ctx, id);
  });
}

export function getInspection(db: DB, ctx: Ctx, id: number) {
  const insp = db.prepare('SELECT i.*, s.name AS site_name, s.jurisdiction FROM inspection i JOIN site s ON s.id = i.site_id WHERE i.id = ?').get(id) as any;
  if (!insp) throw notFound('Inspection not found');
  if (!canReadSite(ctx, insp.site_id)) throw forbid();
  const questions = db.prepare(`SELECT q.*, (SELECT COUNT(*) FROM action a WHERE a.inspection_id = q.inspection_id AND a.question_code = q.code) AS action_count,
       (SELECT COUNT(*) FROM evidence e WHERE e.question_id = q.id AND e.superseded = 0) AS photo_count
     FROM inspection_question q WHERE q.inspection_id = ? ORDER BY q.seq`).all(id) as any[];
  const actions = db.prepare(`SELECT a.*, u.name AS assignee_name, c.name AS created_by_name FROM action a JOIN app_user u ON u.id = a.assignee
     JOIN app_user c ON c.id = a.created_by WHERE a.inspection_id = ? ORDER BY a.id`).all(id);
  const photos = db.prepare(`SELECT e.id, e.question_id, e.file_name, e.captured_on, e.uploaded_on, u.name AS uploaded_by_name FROM evidence e
     JOIN inspection_question q ON q.id = e.question_id JOIN app_user u ON u.id = e.uploaded_by
     WHERE q.inspection_id = ? AND e.superseded = 0 ORDER BY e.id`).all(id) as any[];
  for (const q of questions) q.photos = photos.filter((p) => p.question_id === q.id);
  const checklist = loadChecklist(insp.template);
  return { ...insp, questions, actions, score: score(questions), consistency: consistencyIssues(checklist, questions) };
}

export function consistencyIssues(checklist: any, questions: { code: string; answer: string | null }[]) {
  const byCode = new Map(questions.map((q) => [q.code, q.answer]));
  const issues: { code: string; message: string }[] = [];
  for (const r of checklist.consistency_rules ?? []) {
    if (byCode.get(r.if.code) === r.if.answer && byCode.get(r.then_not_na) === 'N/A') issues.push({ code: r.then_not_na, message: r.message });
  }
  return issues;
}

export function listInspections(db: DB, ctx: Ctx, f: { site?: string; template?: string } = {}) {
  const rows = db.prepare(`SELECT i.*, s.name AS site_name, (SELECT COUNT(*) FROM action a WHERE a.inspection_id = i.id) AS action_count
     FROM inspection i JOIN site s ON s.id = i.site_id WHERE (? IS NULL OR i.site_id = ?) AND (? IS NULL OR i.template = ?) ORDER BY i.conducted_on DESC, i.id DESC`)
    .all(f.site ?? null, f.site ?? null, f.template ?? null, f.template ?? null) as any[];
  return rows.filter((r) => canReadSite(ctx, r.site_id));
}

function loadForEdit(db: DB, ctx: Ctx, questionId: number) {
  const q = db.prepare('SELECT q.*, i.site_id, i.status, i.template FROM inspection_question q JOIN inspection i ON i.id = q.inspection_id WHERE q.id = ?').get(questionId) as any;
  if (!q) throw notFound('Question not found');
  if (q.status === 'Complete') throw bad('Inspection is complete and locked');
  if (!canRunInspection(ctx, q.site_id)) throw forbid();
  return q;
}

/**
 * Answer a question. A 'No' raises an Action automatically (owner = site lead by default, priority Medium unless given,
 * due date from the priority SLA). Consistency rules block contradictory N/A answers.
 */
export function answerQuestion(db: DB, ctx: Ctx, questionId: number, body: { answer: 'Yes' | 'No' | 'N/A' | null; comment?: string; action?: { title?: string; priority?: Priority; assignee?: number; due_date?: string } }) {
  const q = loadForEdit(db, ctx, questionId);
  if (body.answer !== null && !['Yes', 'No', 'N/A'].includes(body.answer)) throw bad('answer must be Yes, No or N/A');
  if (q.kind !== 'question' && body.answer) throw bad('Information items take a comment, not an answer');
  return tx(db, () => {
    if (body.answer === 'N/A') {
      const checklist = loadChecklist(q.template);
      const all = db.prepare('SELECT code, answer FROM inspection_question WHERE inspection_id = ?').all(q.inspection_id) as any[];
      const after = all.map((x) => (x.code === q.code ? { ...x, answer: 'N/A' } : x));
      const issue = consistencyIssues(checklist, after).find((i) => i.code === q.code);
      if (issue) throw bad(issue.message);
    }
    db.prepare('UPDATE inspection_question SET answer = ?, comment = COALESCE(?, comment), flagged = ? WHERE id = ?').run(body.answer, body.comment ?? null, body.answer === 'No' ? 1 : 0, questionId);
    audit(db, ctx.user.id, 'inspection_question', questionId, { code: q.code, answer: [q.answer, body.answer] });
    let action = null;
    const existing = db.prepare('SELECT COUNT(*) AS n FROM action WHERE inspection_id = ? AND question_code = ?').get(q.inspection_id, q.code) as { n: number };
    if (body.answer === 'No' && existing.n === 0) {
      action = createAction(db, ctx, {
        site_id: q.site_id, source: 'inspection', source_ref: q.code, inspection_id: q.inspection_id, question_code: q.code,
        title: body.action?.title || body.comment || `${q.code} ${q.text}`, description: body.comment ?? null,
        priority: body.action?.priority ?? 'Medium', assignee: body.action?.assignee ?? defaultAssignee(db, 'SITE_LEAD', q.site_id) ?? ctx.user.id,
        due_date: body.action?.due_date ?? null,
      });
    }
    return { questionId, action };
  });
}

/** Raise an extra action against any question (including a 'Yes' – counted as "Yes with action"). */
export function raiseQuestionAction(db: DB, ctx: Ctx, questionId: number, body: { title: string; priority: Priority; assignee?: number; due_date?: string; description?: string }) {
  const q = db.prepare('SELECT q.*, i.site_id FROM inspection_question q JOIN inspection i ON i.id = q.inspection_id WHERE q.id = ?').get(questionId) as any;
  if (!q) throw notFound();
  if (!canRunInspection(ctx, q.site_id)) throw forbid();
  return createAction(db, ctx, {
    site_id: q.site_id, source: 'inspection', source_ref: q.code, inspection_id: q.inspection_id, question_code: q.code, title: body.title,
    description: body.description ?? null, priority: body.priority, assignee: body.assignee ?? defaultAssignee(db, 'SITE_LEAD', q.site_id) ?? ctx.user.id,
    due_date: body.due_date ?? null,
  });
}

export function completeInspection(db: DB, ctx: Ctx, id: number, body: { site_rep_name?: string } = {}) {
  const insp = getInspection(db, ctx, id);
  if (!canRunInspection(ctx, insp.site_id)) throw forbid();
  if (insp.status === 'Complete') throw bad('Already complete');
  const unanswered = insp.questions.filter((q: any) => q.kind === 'question' && !q.answer);
  if (unanswered.length) throw bad(`Answer every question first (${unanswered.length} left: ${unanswered.slice(0, 5).map((q: any) => q.code).join(', ')}…)`);
  if (insp.consistency.length) throw bad(insp.consistency.map((c: any) => c.message).join(' '));
  return finaliseInspection(db, ctx, id, body.site_rep_name);
}

export function finaliseInspection(db: DB, ctx: Ctx, id: number, siteRep?: string) {
  const insp = getInspection(db, ctx, id);
  const o = insp.score.overall;
  db.prepare(`UPDATE inspection SET status = 'Complete', score_yes = ?, score_total = ?, score_pct = ?, signed_off_by = ?, signed_off_on = ?, site_rep_name = COALESCE(?, site_rep_name) WHERE id = ?`)
    .run(o.yes, o.total, o.pct, ctx.user.id, new Date().toISOString(), siteRep ?? null, id);
  audit(db, ctx.user.id, 'inspection', id, { status: 'Complete', score: `${o.yes}/${o.total}` });
  return getInspection(db, ctx, id);
}

/** Load a historic report as recorded (answers + actions, unanswered kept as-is) – used for the example reports and migration. */
export function importInspection(db: DB, ctx: Ctx, data: { site: string; template: Tpl; doc_no?: string; conducted_on: string; prepared_by?: string; answers: { code: string; answer: any; actions: { priority: Priority; status: string; title: string; due: string }[] }[] }) {
  const insp = createInspection(db, ctx, { site_id: data.site, template: data.template, conducted_on: data.conducted_on, doc_no: data.doc_no && data.doc_no !== '(none)' ? data.doc_no : undefined, prepared_by_name: data.prepared_by });
  return tx(db, () => {
    const qid = new Map<string, number>(insp.questions.map((q: any) => [q.code, q.id]));
    for (const a of data.answers) {
      const id = qid.get(a.code);
      if (!id) throw bad(`Unknown question ${a.code}`);
      db.prepare('UPDATE inspection_question SET answer = ?, flagged = ? WHERE id = ?').run(a.answer, a.answer === 'No' ? 1 : 0, id);
      for (const act of a.actions) {
        const created = createAction(db, ctx, { site_id: data.site, source: 'inspection', source_ref: a.code, inspection_id: insp.id, question_code: a.code, title: act.title, priority: act.priority, assignee: ctx.user.id, due_date: act.due }, { createdOn: data.conducted_on });
        if (act.status !== 'To do') {
          db.prepare('UPDATE action SET status = ?, closure_evidence = ?, done_on = ? WHERE id = ?').run(act.status,
            act.status === 'Done' ? 'Recorded as Done in the imported report (not independently verified)' : null, act.status === 'Done' ? act.due : null, created.id);
        }
      }
    }
    return finaliseInspection(db, ctx, insp.id);
  });
}
