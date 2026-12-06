import express, { type NextFunction, type Request, type Response } from 'express';
import multer from 'multer';
import path from 'node:path';
import fs from 'node:fs';
import { createRemoteJWKSet, jwtVerify } from 'jose';
import type { DB } from './db.js';
import { getSetting, setSetting } from './db.js';
import { HttpError, bad, forbid, notFound } from './errors.js';
import { canReadSite, canSeeInstance, isHSEQ, loadCtx, requireHSEQ, visibleSites, type Ctx } from './access.js';
import { generateForSite, getInstance, listInstances, getSite } from './schedule.js';
import { approveTask, changeDueDate, completeTask, createEventTask, evidenceProblems, markNotApplicable, reassignTask, rejectTask, startTask } from './tasks.js';
import { addEvidence, listEvidence, localStorage, MAX_FILE_BYTES, withdrawEvidence, type Storage } from './evidence.js';
import { createAction, getAction, listActions, updateAction, slaDays } from './actions.js';
import { answerQuestion, completeInspection, createInspection, getInspection, listInspections, raiseQuestionAction } from './inspections.js';
import { listSiteFacts, setSiteFact } from './sitefacts.js';
import { clearVerify, updateSite, createSite, createUser, listTemplates, listUsers, setBaseline, setRoles, templateVersions, updateTemplate } from './library.js';
import { dashboard, yearGrid } from './dashboard.js';
import { excelWorkbook, htmlToPdf, inspectionHtml } from './exports.js';
import { scanNotifications, sendDigests, transportFromEnv, weeklySummary, type MailTransport } from './notifications.js';
import { ROOT } from './seed.js';
import { FREQUENCIES } from './recurrence.js';
import { ROLES } from './access.js';
import { todayISO } from './dates.js';

declare module 'express-serve-static-core' {
  interface Request { ctx: Ctx }
}

export interface AppOptions { storage?: Storage; transport?: MailTransport; authMode?: 'dev' | 'entra' }

function entraAuth(db: DB) {
  const tenant = process.env.ENTRA_TENANT_ID;
  const audience = process.env.ENTRA_API_AUDIENCE;
  if (!tenant || !audience) throw new Error('AUTH_MODE=entra needs ENTRA_TENANT_ID and ENTRA_API_AUDIENCE');
  const jwks = createRemoteJWKSet(new URL(`https://login.microsoftonline.com/${tenant}/discovery/v2.0/keys`));
  return async (req: Request): Promise<number> => {
    const token = req.headers.authorization?.replace(/^Bearer /, '');
    if (!token) throw new HttpError(401, 'Sign in required');
    const { payload } = await jwtVerify(token, jwks, { issuer: `https://login.microsoftonline.com/${tenant}/v2.0`, audience });
    const oid = String(payload.oid ?? '');
    const email = String(payload.preferred_username ?? payload.email ?? '').toLowerCase();
    let u = db.prepare('SELECT id FROM app_user WHERE entra_object_id = ?').get(oid) as { id: number } | undefined;
    if (!u && email) {
      u = db.prepare('SELECT id FROM app_user WHERE lower(email) = ?').get(email) as { id: number } | undefined;
      if (u) db.prepare('UPDATE app_user SET entra_object_id = ? WHERE id = ?').run(oid, u.id);
    }
    if (!u) throw new HttpError(403, 'Your account has no access to this app yet – ask the HSEQ Manager');
    return u.id;
  };
}

export function createApp(db: DB, opts: AppOptions = {}) {
  const app = express();
  const storage = opts.storage ?? localStorage();
  const transport = opts.transport ?? transportFromEnv();
  const mode = opts.authMode ?? (process.env.AUTH_MODE === 'entra' ? 'entra' : 'dev');
  const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: MAX_FILE_BYTES } });
  const entra = mode === 'entra' ? entraAuth(db) : null;
  app.use(express.json({ limit: '1mb' }));

  const wrap = (fn: (req: Request, res: Response) => any) => async (req: Request, res: Response, next: NextFunction) => {
    try {
      const out = await fn(req, res);
      if (out !== undefined && !res.headersSent) res.json(out);
    } catch (e) {
      next(e);
    }
  };

  app.get('/api/health', (_req, res) => res.json({ ok: true, today: todayISO(), auth: mode, mail: transport.name }));
  app.get('/api/auth/config', (_req, res) => res.json({ mode, tenantId: process.env.ENTRA_TENANT_ID ?? null, clientId: process.env.ENTRA_SPA_CLIENT_ID ?? null, apiScope: process.env.ENTRA_API_SCOPE ?? null }));
  if (mode === 'dev') app.get('/api/dev/users', wrap(() => listUsers(db)));

  app.use('/api', async (req, _res, next) => {
    try {
      const userId = entra ? await entra(req) : Number(req.header('x-user-id'));
      if (!userId) throw new HttpError(401, 'Pick a user (dev mode) or sign in');
      req.ctx = loadCtx(db, userId);
      next();
    } catch (e) {
      next(e);
    }
  });

  const q = (req: Request, k: string) => (typeof req.query[k] === 'string' && req.query[k] !== '' ? (req.query[k] as string) : undefined);
  const num = (v: unknown) => { const n = Number(v); if (!Number.isInteger(n)) throw bad('Invalid id'); return n; };

  // ---- me & reference data ----
  app.get('/api/me', wrap((req) => ({ ...req.ctx, hseq: isHSEQ(req.ctx), sites: visibleSites(db, req.ctx) })));
  app.get('/api/meta', wrap(() => ({ roles: ROLES, frequencies: FREQUENCIES, jurisdictions: ['QLD', 'NSW', 'WA', 'TX_US_FED', 'US_FED'], sla_days: slaDays(db), traffic_lights: getSetting(db, 'traffic_lights', { green: 95, amber: 85 }) })));
  app.get('/api/users', wrap(() => listUsers(db).map((u) => ({ id: u.id, name: u.name, email: u.email, is_guest: u.is_guest, roles: u.roles }))));
  app.post('/api/users', wrap((req) => ({ id: createUser(db, req.ctx, req.body) })));
  app.put('/api/users/:id/roles', wrap((req) => { setRoles(db, req.ctx, num(req.params.id), req.body.roles ?? []); return { ok: true }; }));
  app.put('/api/settings/:key', wrap((req) => {
    requireHSEQ(req.ctx);
    if (!['traffic_lights', 'action_sla_days'].includes(String(req.params.key))) throw bad('Unknown setting');
    setSetting(db, String(req.params.key), req.body);
    return { ok: true };
  }));

  // ---- sites ----
  app.get('/api/sites', wrap((req) => (db.prepare('SELECT * FROM site ORDER BY country, id').all() as any[]).filter((s) => canReadSite(req.ctx, s.id)).map((s) => ({ ...s, asset_flags: JSON.parse(s.asset_flags) }))));
  app.post('/api/sites', wrap((req) => createSite(db, req.ctx, req.body)));
  app.put('/api/sites/:id', wrap((req) => updateSite(db, req.ctx, String(req.params.id), req.body)));
  app.post('/api/sites/:id/generate', wrap((req) => {
    if (!isHSEQ(req.ctx) && !visibleSites(db, req.ctx).includes(String(req.params.id))) throw forbid();
    if (!getSite(db, String(req.params.id))) throw notFound('Site not found');
    return generateForSite(db, String(req.params.id), { from: req.body?.from, userId: req.ctx.user.id });
  }));
  app.post('/api/generate-all', wrap((req) => { requireHSEQ(req.ctx); return visibleSites(db, req.ctx).map((s) => generateForSite(db, s, { from: req.body?.from, userId: req.ctx.user.id })); }));
  app.put('/api/baselines', wrap((req) => { setBaseline(db, req.ctx, req.body.template_id, req.body.site_id, req.body.last_completed_on); return { ok: true }; }));

  // ---- site facts (SiteSetting) ----
  app.get('/api/site-facts', wrap((req) => listSiteFacts(db, req.ctx, { site: q(req, 'site'), unanswered: q(req, 'unanswered') === '1' })));
  app.put('/api/site-facts/:site/:key', wrap((req) => {
    const site = String(req.params.site);
    const row = setSiteFact(db, req.ctx, site, String(req.params.key), req.body?.value ?? null, req.body?.source);
    const gen = generateForSite(db, site, { userId: req.ctx.user.id });
    return { setting: row, generate: gen };
  }));

  // ---- library ----
  app.get('/api/templates', wrap((req) => listTemplates(db, { module: q(req, 'module'), verify: q(req, 'verify'), flag: q(req, 'flag') })));
  app.put('/api/templates/:id', wrap((req) => updateTemplate(db, req.ctx, String(req.params.id), req.body)));
  app.post('/api/templates/:id/clear-verify', wrap((req) => clearVerify(db, req.ctx, String(req.params.id), req.body.source)));
  app.get('/api/templates/:id/versions', wrap((req) => templateVersions(db, String(req.params.id))));

  // ---- task instances ----
  const filters = (req: Request) => ({ site: q(req, 'site'), module: q(req, 'module'), jurisdiction: q(req, 'jurisdiction'), role: q(req, 'role'), frequency: q(req, 'frequency'), status: q(req, 'status'), from: q(req, 'from'), to: q(req, 'to'), q: q(req, 'q') });
  app.get('/api/tasks', wrap((req) => {
    const mine = q(req, 'mine') === '1';
    const rows = listInstances(db, req.ctx, filters(req));
    return mine ? rows.filter((r) => r.assigned_to === req.ctx.user.id) : rows;
  }));
  app.get('/api/tasks/:id', wrap((req) => {
    const i = getInstance(db, num(req.params.id));
    if (!i || !canSeeInstance(req.ctx, i)) throw notFound('Task not found');
    const actions = db.prepare('SELECT * FROM action WHERE task_instance_id = ?').all(i.id);
    const audit = db.prepare("SELECT a.*, u.name AS user_name FROM audit_log a LEFT JOIN app_user u ON u.id = a.user_id WHERE entity = 'task_instance' AND entity_id = ? ORDER BY id DESC").all(String(i.id));
    return { ...i, evidence: listEvidence(db, { task_instance_id: i.id }), evidence_problems: evidenceProblems(db, i.id), actions, audit };
  }));
  app.post('/api/tasks/:id/start', wrap((req) => startTask(db, req.ctx, num(req.params.id))));
  app.post('/api/tasks/:id/complete', wrap((req) => completeTask(db, req.ctx, num(req.params.id), req.body)));
  app.post('/api/tasks/:id/approve', wrap((req) => approveTask(db, req.ctx, num(req.params.id))));
  app.post('/api/tasks/:id/reject', wrap((req) => rejectTask(db, req.ctx, num(req.params.id), req.body.reason)));
  app.post('/api/tasks/:id/not-applicable', wrap((req) => markNotApplicable(db, req.ctx, num(req.params.id), req.body.reason)));
  app.post('/api/tasks/:id/due-date', wrap((req) => changeDueDate(db, req.ctx, num(req.params.id), req.body.due_date, req.body.reason)));
  app.post('/api/tasks/:id/assign', wrap((req) => reassignTask(db, req.ctx, num(req.params.id), num(req.body.user_id))));
  app.post('/api/events', wrap((req) => createEventTask(db, req.ctx, req.body)));

  // ---- evidence ----
  const uploadTo = (key: 'task_instance_id' | 'action_id' | 'question_id') => [upload.single('file'), wrap(async (req) => {
    if (!req.file) throw bad('No file');
    return addEvidence(db, storage, req.ctx, { [key]: num(req.params.id) }, req.file, {
      type: req.body.type, expires_on: req.body.expires_on || null, serial_or_asset_ref: req.body.serial_or_asset_ref || null,
      asset_id: req.body.asset_id ? num(req.body.asset_id) : null, supersedes_id: req.body.supersedes_id ? num(req.body.supersedes_id) : null,
      client_last_modified: req.body.client_last_modified || null, client_captured_on: req.body.client_captured_on || null,
    });
  })];
  app.post('/api/tasks/:id/evidence', ...(uploadTo('task_instance_id') as any[]));
  app.post('/api/actions/:id/evidence', ...(uploadTo('action_id') as any[]));
  app.post('/api/questions/:id/photos', ...(uploadTo('question_id') as any[]));
  app.delete('/api/evidence/:id', wrap((req) => { withdrawEvidence(db, req.ctx, num(req.params.id)); return { ok: true }; }));
  app.get('/api/evidence/:id/file', wrap(async (req, res) => {
    const e = db.prepare('SELECT * FROM evidence WHERE id = ?').get(num(req.params.id)) as any;
    if (!e) throw notFound();
    const site = e.task_instance_id ? getInstance(db, e.task_instance_id)?.site_id
      : e.action_id ? (db.prepare('SELECT site_id FROM action WHERE id = ?').get(e.action_id) as any)?.site_id
      : (db.prepare('SELECT i.site_id FROM inspection_question q JOIN inspection i ON i.id = q.inspection_id WHERE q.id = ?').get(e.question_id) as any)?.site_id;
    if (!site || !canReadSite(req.ctx, site)) throw forbid();
    res.setHeader('Content-Type', e.mime_type || 'application/octet-stream');
    res.setHeader('Content-Disposition', `inline; filename="${encodeURIComponent(e.file_name)}"`);
    res.send(await storage.read(e.file_url));
  }));
  app.get('/api/actions/:id/evidence', wrap((req) => listEvidence(db, { action_id: num(req.params.id) })));

  // ---- actions ----
  app.get('/api/actions', wrap((req) => listActions(db, req.ctx, { site: q(req, 'site'), status: q(req, 'status'), priority: q(req, 'priority'), open: q(req, 'open') === '1' })));
  app.post('/api/actions', wrap((req) => createAction(db, req.ctx, { ...req.body, source: req.body.source ?? 'incident' })));
  app.get('/api/actions/:id', wrap((req) => {
    const a = getAction(db, num(req.params.id));
    if (!a || !canReadSite(req.ctx, a.site_id)) throw notFound();
    return { ...a, evidence: listEvidence(db, { action_id: a.id }) };
  }));
  app.patch('/api/actions/:id', wrap((req) => updateAction(db, req.ctx, num(req.params.id), req.body)));

  // ---- inspections ----
  app.get('/api/inspections', wrap((req) => listInspections(db, req.ctx, { site: q(req, 'site'), template: q(req, 'template') })));
  app.post('/api/inspections', wrap((req) => createInspection(db, req.ctx, req.body)));
  app.get('/api/inspections/:id', wrap((req) => getInspection(db, req.ctx, num(req.params.id))));
  app.put('/api/questions/:id', wrap((req) => answerQuestion(db, req.ctx, num(req.params.id), req.body)));
  app.post('/api/questions/:id/actions', wrap((req) => raiseQuestionAction(db, req.ctx, num(req.params.id), req.body)));
  app.post('/api/inspections/:id/complete', wrap((req) => completeInspection(db, req.ctx, num(req.params.id), req.body)));
  app.get('/api/inspections/:id/report.html', wrap((req, res) => { res.type('html').send(inspectionHtml(db, req.ctx, num(req.params.id))); }));
  app.get('/api/inspections/:id/report.pdf', wrap(async (req, res) => {
    const id = num(req.params.id);
    const html = inspectionHtml(db, req.ctx, id, (eid) => {
      const e = db.prepare('SELECT file_url, mime_type FROM evidence WHERE id = ?').get(eid) as any;
      try { return `data:${e.mime_type};base64,${fs.readFileSync(path.join(process.env.UPLOAD_DIR ?? path.resolve('data/uploads'), e.file_url.replace(/^local:/, ''))).toString('base64')}`; } catch { return ''; }
    });
    const pdf = await htmlToPdf(html);
    const insp = db.prepare('SELECT doc_no FROM inspection WHERE id = ?').get(id) as any;
    if (!pdf) { res.type('html').send(html); return; }
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${insp.doc_no}.pdf"`);
    res.send(pdf);
  }));

  // ---- dashboards, grid, exports ----
  app.get('/api/dashboard', wrap((req) => dashboard(db, req.ctx, { site: q(req, 'site'), module: q(req, 'module') })));
  app.get('/api/year-grid', wrap((req) => yearGrid(db, req.ctx, { ...filters(req), startYear: q(req, 'year') ? Number(q(req, 'year')) : undefined, startMonth: q(req, 'startMonth') ? Number(q(req, 'startMonth')) : undefined })));
  app.get('/api/export.xlsx', wrap(async (req, res) => {
    const buf = await excelWorkbook(db, req.ctx, { ...filters(req), startYear: q(req, 'year') ? Number(q(req, 'year')) : undefined });
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="aletek-compliance-${todayISO()}.xlsx"`);
    res.send(buf);
  }));

  // ---- notifications & audit ----
  app.get('/api/notifications', wrap((req) => db.prepare('SELECT * FROM notification WHERE user_id = ? ORDER BY id DESC LIMIT 200').all(req.ctx.user.id)));
  app.post('/api/notifications/:id/read', wrap((req) => { db.prepare('UPDATE notification SET read_on = ? WHERE id = ? AND user_id = ?').run(new Date().toISOString(), num(req.params.id), req.ctx.user.id); return { ok: true }; }));
  app.post('/api/jobs/run', wrap(async (req) => {
    requireHSEQ(req.ctx);
    const created = scanNotifications(db);
    const summary = req.body?.weekly ? weeklySummary(db) : null;
    const sent = await sendDigests(db, transport, { force: true });
    return { created, sent, summary, transport: transport.name };
  }));
  app.get('/api/outbox', wrap((req) => { requireHSEQ(req.ctx); return db.prepare('SELECT * FROM outbox ORDER BY id DESC LIMIT 100').all(); }));
  app.get('/api/audit-log', wrap((req) => {
    if (!isHSEQ(req.ctx) && !req.ctx.roles.some((r) => r.role_code === 'INTERNAL_AUDITOR')) throw forbid();
    return db.prepare(`SELECT a.*, u.name AS user_name FROM audit_log a LEFT JOIN app_user u ON u.id = a.user_id
       WHERE (? IS NULL OR entity = ?) ORDER BY a.id DESC LIMIT 500`).all(q(req, 'entity') ?? null, q(req, 'entity') ?? null);
  }));

  // ---- static front end ----
  const dist = path.join(ROOT, 'web/dist');
  if (fs.existsSync(dist)) {
    app.use(express.static(dist));
    app.get(/^\/(?!api).*/, (_req, res) => res.sendFile(path.join(dist, 'index.html')));
  }

  app.use((err: any, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof multer.MulterError) return res.status(400).json({ error: err.code === 'LIMIT_FILE_SIZE' ? 'File exceeds 50 MB' : err.message });
    const status = err instanceof HttpError ? err.status : err?.code === 'ERR_JWT_EXPIRED' || err?.code?.startsWith?.('ERR_JW') ? 401 : 500;
    if (status === 500) console.error(err);
    res.status(status).json({ error: status === 500 ? 'Server error' : err.message });
  });
  return app;
}
