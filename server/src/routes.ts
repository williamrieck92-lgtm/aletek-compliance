// One route table for both runtimes: Express on a server (app.ts) and the in-browser router on the iPad/iPhone (web/src/local).
import type { DB } from './db.js';
import { getSetting, setSetting } from './db.js';
import { bad, forbid, notFound } from './errors.js';
import { canReadSite, canSeeInstance, isHSEQ, requireHSEQ, visibleSites, ROLES, type Ctx } from './access.js';
import { generateForSite, getInstance, listInstances, getSite } from './schedule.js';
import { approveTask, changeDueDate, completeTask, createEventTask, evidenceProblems, markNotApplicable, reassignTask, rejectTask, startTask } from './tasks.js';
import { addEvidence, listEvidence, withdrawEvidence, type Storage } from './evidence.js';
import { createAction, getAction, listActions, updateAction, slaDays } from './actions.js';
import { answerQuestion, completeInspection, createInspection, getInspection, listInspections, raiseQuestionAction } from './inspections.js';
import { listSiteFacts, setSiteFact } from './sitefacts.js';
import { clearVerify, updateSite, createSite, createUser, listTemplates, listUsers, setBaseline, setRoles, templateVersions, updateTemplate } from './library.js';
import { dashboard, yearGrid } from './dashboard.js';
import { excelWorkbook, inspectionHtml } from './exports.js';
import { scanNotifications, sendDigests, weeklySummary, type MailTransport } from './notifications.js';
import { FREQUENCIES } from './recurrence.js';
import { todayISO } from './dates.js';
import { clearTasks, deleteInspection } from './cleanup.js';
import { addImsFinding, addImsItem, createImsAudit, deleteImsAudit, deleteImsFinding, deleteImsItem, getImsAudit, imsAuditHtml, listImsAudits, setImsStatus, updateImsAudit, updateImsFinding, updateImsItem } from './ims-audit.js';

export interface UploadFile { originalname: string; mimetype: string; buffer: Uint8Array; size: number }
export interface RouteReq {
  db: DB; ctx: Ctx; storage: Storage; transport: MailTransport;
  params: Record<string, string>; query: Record<string, string | undefined>; body: any; file?: UploadFile;
}
/** A non-JSON response (file, workbook, HTML report). */
export interface FileOut { __file: true; mime: string; name: string; data: Uint8Array | string; inline?: boolean }
export const fileOut = (mime: string, name: string, data: Uint8Array | string, inline = false): FileOut => ({ __file: true, mime, name, data, inline });
export const isFileOut = (v: unknown): v is FileOut => !!v && typeof v === 'object' && (v as any).__file === true;

export type Method = 'get' | 'post' | 'put' | 'patch' | 'delete';
export interface Route { method: Method; path: string; upload?: boolean; handler: (r: RouteReq) => unknown }

const num = (v: unknown) => { const n = Number(v); if (!Number.isInteger(n)) throw bad('Invalid id'); return n; };
const q = (r: RouteReq, k: string) => (r.query[k] !== undefined && r.query[k] !== '' ? r.query[k] : undefined);
const filters = (r: RouteReq) => ({ site: q(r, 'site'), module: q(r, 'module'), jurisdiction: q(r, 'jurisdiction'), role: q(r, 'role'), frequency: q(r, 'frequency'), status: q(r, 'status'), from: q(r, 'from'), to: q(r, 'to'), q: q(r, 'q') });

function evidenceSite(db: DB, e: any): string | undefined {
  return e.task_instance_id ? getInstance(db, e.task_instance_id)?.site_id
    : e.action_id ? (db.prepare('SELECT site_id FROM action WHERE id = ?').get(e.action_id) as any)?.site_id
    : (db.prepare('SELECT i.site_id FROM inspection_question q JOIN inspection i ON i.id = q.inspection_id WHERE q.id = ?').get(e.question_id) as any)?.site_id;
}

/** Inline every photo in the report as a data: URL so the HTML stands alone (PDF, print, share). */
export async function inspectionHtmlInline(db: DB, ctx: Ctx, storage: Storage, id: number) {
  const ids = (db.prepare(`SELECT e.id, e.file_url, e.mime_type FROM evidence e JOIN inspection_question q ON q.id = e.question_id WHERE q.inspection_id = ? AND e.superseded = 0`).all(id) as any[]);
  const urls = new Map<number, string>();
  for (const e of ids) {
    try {
      const bytes = await storage.read(e.file_url);
      let bin = '';
      for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
      urls.set(e.id, `data:${e.mime_type || 'image/jpeg'};base64,${btoa(bin)}`);
    } catch { /* missing file: leave blank */ }
  }
  return inspectionHtml(db, ctx, id, (eid) => urls.get(eid) ?? '');
}

const uploadMeta = (r: RouteReq) => ({
  type: r.body.type, expires_on: r.body.expires_on || null, serial_or_asset_ref: r.body.serial_or_asset_ref || null,
  asset_id: r.body.asset_id ? num(r.body.asset_id) : null, supersedes_id: r.body.supersedes_id ? num(r.body.supersedes_id) : null,
  client_last_modified: r.body.client_last_modified || null, client_captured_on: r.body.client_captured_on || null,
});
const uploadTo = (key: 'task_instance_id' | 'action_id' | 'question_id') => (r: RouteReq) => {
  if (!r.file) throw bad('No file');
  return addEvidence(r.db, r.storage, r.ctx, { [key]: num(r.params.id) }, r.file, uploadMeta(r));
};

export const ROUTES: Route[] = [
  // ---- me & reference data ----
  { method: 'get', path: '/api/me', handler: ({ db, ctx }) => ({ ...ctx, hseq: isHSEQ(ctx), sites: visibleSites(db, ctx), single_user: getSetting(db, 'single_user', false) }) },
  { method: 'get', path: '/api/meta', handler: ({ db }) => ({ roles: ROLES, frequencies: FREQUENCIES, jurisdictions: ['QLD', 'NSW', 'WA', 'TX_US_FED', 'US_FED'], sla_days: slaDays(db), traffic_lights: getSetting(db, 'traffic_lights', { green: 95, amber: 85 }) }) },
  { method: 'get', path: '/api/users', handler: ({ db }) => listUsers(db).map((u) => ({ id: u.id, name: u.name, email: u.email, is_guest: u.is_guest, roles: u.roles })) },
  { method: 'post', path: '/api/users', handler: ({ db, ctx, body }) => ({ id: createUser(db, ctx, body) }) },
  { method: 'put', path: '/api/users/:id/roles', handler: ({ db, ctx, params, body }) => { setRoles(db, ctx, num(params.id), body.roles ?? []); return { ok: true }; } },
  { method: 'put', path: '/api/settings/:key', handler: ({ db, ctx, params, body }) => {
    requireHSEQ(ctx);
    if (!['traffic_lights', 'action_sla_days'].includes(params.key)) throw bad('Unknown setting');
    setSetting(db, params.key, body);
    return { ok: true };
  } },

  // ---- sites ----
  { method: 'get', path: '/api/sites', handler: ({ db, ctx }) => (db.prepare('SELECT * FROM site WHERE active = 1 ORDER BY country, id').all() as any[]).filter((s) => canReadSite(ctx, s.id)).map((s) => ({ ...s, asset_flags: JSON.parse(s.asset_flags) })) },
  { method: 'post', path: '/api/sites', handler: ({ db, ctx, body }) => createSite(db, ctx, body) },
  { method: 'put', path: '/api/sites/:id', handler: ({ db, ctx, params, body }) => updateSite(db, ctx, params.id, body) },
  { method: 'post', path: '/api/sites/:id/generate', handler: ({ db, ctx, params, body }) => {
    if (!isHSEQ(ctx) && !visibleSites(db, ctx).includes(params.id)) throw forbid();
    if (!getSite(db, params.id)) throw notFound('Site not found');
    return generateForSite(db, params.id, { from: body?.from, userId: ctx.user.id });
  } },
  { method: 'post', path: '/api/generate-all', handler: ({ db, ctx, body }) => { requireHSEQ(ctx); return visibleSites(db, ctx).map((s) => generateForSite(db, s, { from: body?.from, userId: ctx.user.id })); } },
  { method: 'put', path: '/api/baselines', handler: ({ db, ctx, body }) => { setBaseline(db, ctx, body.template_id, body.site_id, body.last_completed_on); return { ok: true }; } },

  // ---- site facts (SiteSetting) ----
  { method: 'get', path: '/api/site-facts', handler: (r) => listSiteFacts(r.db, r.ctx, { site: q(r, 'site'), unanswered: q(r, 'unanswered') === '1' }) },
  { method: 'put', path: '/api/site-facts/:site/:key', handler: ({ db, ctx, params, body }) => {
    const row = setSiteFact(db, ctx, params.site, params.key, body?.value ?? null, body?.source);
    const gen = generateForSite(db, params.site, { userId: ctx.user.id });
    return { setting: row, generate: gen };
  } },

  // ---- library ----
  { method: 'get', path: '/api/templates', handler: (r) => listTemplates(r.db, { module: q(r, 'module'), verify: q(r, 'verify'), flag: q(r, 'flag') }) },
  { method: 'put', path: '/api/templates/:id', handler: ({ db, ctx, params, body }) => updateTemplate(db, ctx, params.id, body) },
  { method: 'post', path: '/api/templates/:id/clear-verify', handler: ({ db, ctx, params, body }) => clearVerify(db, ctx, params.id, body.source) },
  { method: 'get', path: '/api/templates/:id/versions', handler: ({ db, params }) => templateVersions(db, params.id) },

  // ---- task instances ----
  { method: 'get', path: '/api/tasks', handler: (r) => {
    const rows = listInstances(r.db, r.ctx, filters(r));
    return q(r, 'mine') === '1' ? rows.filter((x) => x.assigned_to === r.ctx.user.id) : rows;
  } },
  { method: 'get', path: '/api/tasks/:id', handler: ({ db, ctx, params }) => {
    const i = getInstance(db, num(params.id));
    if (!i || !canSeeInstance(ctx, i)) throw notFound('Task not found');
    const actions = db.prepare('SELECT * FROM action WHERE task_instance_id = ?').all(i.id);
    const audit = db.prepare("SELECT a.*, u.name AS user_name FROM audit_log a LEFT JOIN app_user u ON u.id = a.user_id WHERE entity = 'task_instance' AND entity_id = ? ORDER BY id DESC").all(String(i.id));
    return { ...i, evidence: listEvidence(db, { task_instance_id: i.id }), evidence_problems: evidenceProblems(db, i.id), actions, audit };
  } },
  { method: 'post', path: '/api/tasks/:id/start', handler: ({ db, ctx, params }) => startTask(db, ctx, num(params.id)) },
  { method: 'post', path: '/api/tasks/:id/complete', handler: ({ db, ctx, params, body }) => completeTask(db, ctx, num(params.id), body) },
  { method: 'post', path: '/api/tasks/:id/approve', handler: ({ db, ctx, params }) => approveTask(db, ctx, num(params.id)) },
  { method: 'post', path: '/api/tasks/:id/reject', handler: ({ db, ctx, params, body }) => rejectTask(db, ctx, num(params.id), body.reason) },
  { method: 'post', path: '/api/tasks/:id/not-applicable', handler: ({ db, ctx, params, body }) => markNotApplicable(db, ctx, num(params.id), body.reason) },
  { method: 'post', path: '/api/tasks/:id/due-date', handler: ({ db, ctx, params, body }) => changeDueDate(db, ctx, num(params.id), body.due_date, body.reason) },
  { method: 'post', path: '/api/tasks/:id/assign', handler: ({ db, ctx, params, body }) => reassignTask(db, ctx, num(params.id), num(body.user_id)) },
  { method: 'post', path: '/api/events', handler: ({ db, ctx, body }) => createEventTask(db, ctx, body) },

  // ---- evidence ----
  { method: 'post', path: '/api/tasks/:id/evidence', upload: true, handler: uploadTo('task_instance_id') },
  { method: 'post', path: '/api/actions/:id/evidence', upload: true, handler: uploadTo('action_id') },
  { method: 'post', path: '/api/questions/:id/photos', upload: true, handler: uploadTo('question_id') },
  { method: 'delete', path: '/api/evidence/:id', handler: ({ db, ctx, params }) => { withdrawEvidence(db, ctx, num(params.id)); return { ok: true }; } },
  { method: 'get', path: '/api/evidence/:id/file', handler: async ({ db, ctx, storage, params }) => {
    const e = db.prepare('SELECT * FROM evidence WHERE id = ?').get(num(params.id)) as any;
    if (!e) throw notFound();
    const site = evidenceSite(db, e);
    if (!site || !canReadSite(ctx, site)) throw forbid();
    return fileOut(e.mime_type || 'application/octet-stream', e.file_name, await storage.read(e.file_url), true);
  } },

  // ---- actions ----
  { method: 'get', path: '/api/actions', handler: (r) => listActions(r.db, r.ctx, { site: q(r, 'site'), status: q(r, 'status'), priority: q(r, 'priority'), open: q(r, 'open') === '1' }) },
  { method: 'post', path: '/api/actions', handler: ({ db, ctx, body }) => createAction(db, ctx, { ...body, source: body.source ?? 'incident' }) },
  { method: 'get', path: '/api/actions/:id', handler: ({ db, ctx, params }) => {
    const a = getAction(db, num(params.id));
    if (!a || !canReadSite(ctx, a.site_id)) throw notFound();
    return { ...a, evidence: listEvidence(db, { action_id: a.id }) };
  } },
  { method: 'get', path: '/api/actions/:id/evidence', handler: ({ db, params }) => listEvidence(db, { action_id: num(params.id) }) },
  { method: 'patch', path: '/api/actions/:id', handler: ({ db, ctx, params, body }) => updateAction(db, ctx, num(params.id), body) },

  // ---- inspections ----
  { method: 'get', path: '/api/inspections', handler: (r) => listInspections(r.db, r.ctx, { site: q(r, 'site'), template: q(r, 'template') }) },
  { method: 'post', path: '/api/inspections', handler: ({ db, ctx, body }) => createInspection(db, ctx, body) },
  { method: 'get', path: '/api/inspections/:id', handler: ({ db, ctx, params }) => getInspection(db, ctx, num(params.id)) },
  { method: 'put', path: '/api/questions/:id', handler: ({ db, ctx, params, body }) => answerQuestion(db, ctx, num(params.id), body) },
  { method: 'post', path: '/api/questions/:id/actions', handler: ({ db, ctx, params, body }) => raiseQuestionAction(db, ctx, num(params.id), body) },
  { method: 'delete', path: '/api/inspections/:id', handler: ({ db, ctx, params }) => deleteInspection(db, ctx, num(params.id)) },
  { method: 'post', path: '/api/tasks/clear', handler: ({ db, ctx }) => clearTasks(db, ctx) },
  { method: 'post', path: '/api/inspections/:id/complete', handler: ({ db, ctx, params, body }) => completeInspection(db, ctx, num(params.id), body) },
  { method: 'get', path: '/api/inspections/:id/report.html', handler: async ({ db, ctx, storage, params }) => {
    const id = num(params.id);
    const doc = (db.prepare('SELECT doc_no FROM inspection WHERE id = ?').get(id) as any)?.doc_no ?? 'report';
    return fileOut('text/html', `${doc}.html`, await inspectionHtmlInline(db, ctx, storage, id), true);
  } },

  // ---- IMS internal audits (ALK-FRM-116) ----
  { method: 'get', path: '/api/ims-audits', handler: ({ db, ctx }) => listImsAudits(db, ctx) },
  { method: 'post', path: '/api/ims-audits', handler: ({ db, ctx, body }) => createImsAudit(db, ctx, body) },
  { method: 'get', path: '/api/ims-audits/:id', handler: ({ db, ctx, params }) => getImsAudit(db, ctx, num(params.id)) },
  { method: 'put', path: '/api/ims-audits/:id', handler: ({ db, ctx, params, body }) => updateImsAudit(db, ctx, num(params.id), body) },
  { method: 'delete', path: '/api/ims-audits/:id', handler: ({ db, ctx, params }) => deleteImsAudit(db, ctx, num(params.id)) },
  { method: 'post', path: '/api/ims-audits/:id/status', handler: ({ db, ctx, params, body }) => setImsStatus(db, ctx, num(params.id), body?.action) },
  { method: 'post', path: '/api/ims-audits/:id/items', handler: ({ db, ctx, params, body }) => addImsItem(db, ctx, num(params.id), body) },
  { method: 'post', path: '/api/ims-audits/:id/findings', handler: ({ db, ctx, params, body }) => addImsFinding(db, ctx, num(params.id), body) },
  { method: 'get', path: '/api/ims-audits/:id/report.html', handler: ({ db, ctx, params }) => {
    const id = num(params.id);
    const no = (db.prepare('SELECT audit_no FROM ims_audit WHERE id = ?').get(id) as any)?.audit_no ?? 'audit';
    return fileOut('text/html', `${no}.html`, imsAuditHtml(db, ctx, id), true);
  } },
  { method: 'put', path: '/api/ims-audit-items/:id', handler: ({ db, ctx, params, body }) => updateImsItem(db, ctx, num(params.id), body) },
  { method: 'delete', path: '/api/ims-audit-items/:id', handler: ({ db, ctx, params }) => deleteImsItem(db, ctx, num(params.id)) },
  { method: 'put', path: '/api/ims-audit-findings/:id', handler: ({ db, ctx, params, body }) => updateImsFinding(db, ctx, num(params.id), body) },
  { method: 'delete', path: '/api/ims-audit-findings/:id', handler: ({ db, ctx, params }) => deleteImsFinding(db, ctx, num(params.id)) },

  // ---- dashboards, grid, exports ----
  { method: 'get', path: '/api/dashboard', handler: (r) => dashboard(r.db, r.ctx, { site: q(r, 'site'), module: q(r, 'module') }) },
  { method: 'get', path: '/api/year-grid', handler: (r) => yearGrid(r.db, r.ctx, { ...filters(r), startYear: q(r, 'year') ? Number(q(r, 'year')) : undefined, startMonth: q(r, 'startMonth') ? Number(q(r, 'startMonth')) : undefined }) },
  { method: 'get', path: '/api/export.xlsx', handler: async (r) => fileOut('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', `aletek-compliance-${todayISO()}.xlsx`,
    await excelWorkbook(r.db, r.ctx, { ...filters(r), startYear: q(r, 'year') ? Number(q(r, 'year')) : undefined })) },

  // ---- notifications & audit ----
  { method: 'get', path: '/api/notifications', handler: ({ db, ctx }) => db.prepare('SELECT * FROM notification WHERE user_id = ? ORDER BY id DESC LIMIT 200').all(ctx.user.id) },
  { method: 'post', path: '/api/notifications/:id/read', handler: ({ db, ctx, params }) => { db.prepare('UPDATE notification SET read_on = ? WHERE id = ? AND user_id = ?').run(new Date().toISOString(), num(params.id), ctx.user.id); return { ok: true }; } },
  { method: 'post', path: '/api/jobs/run', handler: async ({ db, ctx, transport, body }) => {
    requireHSEQ(ctx);
    const created = scanNotifications(db);
    const summary = body?.weekly ? weeklySummary(db) : null;
    const sent = await sendDigests(db, transport, { force: true });
    return { created, sent, summary, transport: transport.name };
  } },
  { method: 'get', path: '/api/outbox', handler: ({ db, ctx }) => { requireHSEQ(ctx); return db.prepare('SELECT * FROM outbox ORDER BY id DESC LIMIT 100').all(); } },
  { method: 'get', path: '/api/audit-log', handler: (r) => {
    if (!isHSEQ(r.ctx) && !r.ctx.roles.some((x) => x.role_code === 'INTERNAL_AUDITOR')) throw forbid();
    return r.db.prepare(`SELECT a.*, u.name AS user_name FROM audit_log a LEFT JOIN app_user u ON u.id = a.user_id
       WHERE (? IS NULL OR entity = ?) ORDER BY a.id DESC LIMIT 500`).all(q(r, 'entity') ?? null, q(r, 'entity') ?? null);
  } },
];

/** Compile "/api/tasks/:id" into a matcher. */
export function matchRoute(method: string, pathname: string) {
  for (const r of ROUTES) {
    if (r.method !== method.toLowerCase()) continue;
    const names: string[] = [];
    const re = new RegExp('^' + r.path.replace(/:([A-Za-z_]+)/g, (_m, n) => { names.push(n); return '([^/]+)'; }) + '$');
    const m = re.exec(pathname);
    if (m) return { route: r, params: Object.fromEntries(names.map((n, i) => [n, decodeURIComponent(m[i + 1])])) };
  }
  return null;
}
