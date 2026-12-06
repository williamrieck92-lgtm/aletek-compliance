import express, { type NextFunction, type Request, type Response } from 'express';
import multer from 'multer';
import path from 'node:path';
import fs from 'node:fs';
import { createRemoteJWKSet, jwtVerify } from 'jose';
import type { DB } from './db.js';
import { HttpError, bad } from './errors.js';
import { loadCtx, type Ctx } from './access.js';
import { MAX_FILE_BYTES, type Storage } from './evidence.js';
import { localStorage } from './storage-node.js';
import { listUsers } from './library.js';
import { htmlToPdf } from './pdf-node.js';
import { transportFromEnv, type MailTransport } from './notifications.js';
import { ROOT } from './paths-node.js';
import { todayISO } from './dates.js';
import { ROUTES, isFileOut, inspectionHtmlInline } from './routes.js';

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

  for (const r of ROUTES) {
    const handler = wrap(async (req, res) => {
      const out = await r.handler({
        db, ctx: req.ctx, storage, transport, params: req.params as Record<string, string>,
        query: Object.fromEntries(Object.entries(req.query).filter(([, v]) => typeof v === 'string')) as Record<string, string>,
        body: req.body ?? {}, file: req.file ? { originalname: req.file.originalname, mimetype: req.file.mimetype, buffer: req.file.buffer, size: req.file.size } : undefined,
      });
      if (isFileOut(out)) {
        res.setHeader('Content-Type', out.mime);
        res.setHeader('Content-Disposition', `${out.inline ? 'inline' : 'attachment'}; filename="${encodeURIComponent(out.name)}"`);
        res.send(typeof out.data === 'string' ? out.data : Buffer.from(out.data));
        return undefined;
      }
      return out;
    });
    if (r.upload) app[r.method](r.path, upload.single('file'), handler);
    else app[r.method](r.path, handler);
  }

  // server only: PDF rendered by Chromium
  app.get('/api/inspections/:id/report.pdf', wrap(async (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) throw bad('Invalid id');
    const html = await inspectionHtmlInline(db, req.ctx, storage, id);
    const pdf = await htmlToPdf(html);
    const insp = db.prepare('SELECT doc_no FROM inspection WHERE id = ?').get(id) as any;
    if (!pdf) { res.type('html').send(html); return; }
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${insp.doc_no}.pdf"`);
    res.send(Buffer.from(pdf));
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
