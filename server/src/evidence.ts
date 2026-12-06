import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import type { DB } from './db.js';
import { audit } from './audit.js';
import { bad, forbid, notFound } from './errors.js';
import { assertNotAuditorWrite, canRaiseAction, canWorkInstance, type Ctx } from './access.js';
import { getInstance } from './schedule.js';

export const MAX_FILE_BYTES = 50 * 1024 * 1024;
export const EVIDENCE_TYPES = ['photo', 'report', 'certificate', 'record'] as const;

/** Storage adapter. Local disk for dev; swap for Azure Blob / SharePoint (Graph) in production. */
export interface Storage { put(key: string, data: Buffer): Promise<string>; read(url: string): Promise<Buffer> }
export function localStorage(dir = process.env.UPLOAD_DIR ?? path.resolve('data/uploads')): Storage {
  return {
    async put(key, data) {
      const p = path.join(dir, key);
      fs.mkdirSync(path.dirname(p), { recursive: true });
      fs.writeFileSync(p, data);
      return `local:${key}`;
    },
    async read(url) {
      return fs.readFileSync(path.join(dir, url.replace(/^local:/, '')));
    },
  };
}

/** Virus scan hook. Production: Defender for Storage / ICAP. Dev: records 'not_scanned'. */
export async function scan(_data: Buffer): Promise<'clean' | 'not_scanned' | 'infected'> {
  return 'not_scanned';
}

async function exifDate(data: Buffer, mime: string): Promise<string | null> {
  if (!/^image\//.test(mime)) return null;
  try {
    const exifr = await import('exifr');
    const r = await exifr.default.parse(data, ['DateTimeOriginal', 'CreateDate']);
    const d = r?.DateTimeOriginal ?? r?.CreateDate;
    return d instanceof Date ? d.toISOString() : null;
  } catch {
    return null;
  }
}

export interface UploadMeta {
  type: string; expires_on?: string | null; serial_or_asset_ref?: string | null; asset_id?: number | null;
  supersedes_id?: number | null; client_last_modified?: string | null;
  /** EXIF capture time read in the browser, for photos resized before upload (resizing drops EXIF) */
  client_captured_on?: string | null;
}

export async function addEvidence(
  db: DB, storage: Storage, ctx: Ctx,
  target: { task_instance_id?: number; action_id?: number; question_id?: number },
  file: { originalname: string; mimetype: string; buffer: Buffer; size: number },
  meta: UploadMeta,
) {
  assertNotAuditorWrite(ctx);
  if (!EVIDENCE_TYPES.includes(meta.type as any)) throw bad(`type must be one of ${EVIDENCE_TYPES.join(', ')}`);
  if (file.size > MAX_FILE_BYTES) throw bad('File exceeds 50 MB');
  if (meta.type === 'certificate' && !meta.expires_on) throw bad('Certificates need an expiry date (expires_on)');
  if (meta.expires_on && !/^\d{4}-\d{2}-\d{2}$/.test(meta.expires_on)) throw bad('expires_on must be YYYY-MM-DD');

  if (target.task_instance_id) {
    const i = getInstance(db, target.task_instance_id);
    if (!i) throw notFound('Task not found');
    if (!canWorkInstance(ctx, i)) throw forbid('You cannot add evidence to this task');
    if (['Not applicable', 'Superseded'].includes(i.state)) throw bad('Task is closed');
    if (['Done', 'Awaiting approval'].includes(i.state) && !meta.supersedes_id) throw bad('Task is closed: use "replace" to add a new version');
  } else if (target.action_id) {
    const a = db.prepare('SELECT site_id FROM action WHERE id = ?').get(target.action_id) as { site_id: string } | undefined;
    if (!a) throw notFound('Action not found');
    if (!canRaiseAction(ctx, a.site_id)) throw forbid();
  } else if (target.question_id) {
    const q = db.prepare('SELECT i.site_id, i.status FROM inspection_question q JOIN inspection i ON i.id = q.inspection_id WHERE q.id = ?').get(target.question_id) as { site_id: string; status: string } | undefined;
    if (!q) throw notFound('Question not found');
    if (q.status === 'Complete') throw bad('Inspection is complete');
    if (!canRaiseAction(ctx, q.site_id)) throw forbid();
  } else throw bad('No target for evidence');

  let prev: any;
  if (meta.supersedes_id) {
    prev = db.prepare('SELECT * FROM evidence WHERE id = ?').get(meta.supersedes_id);
    if (!prev || prev.task_instance_id !== (target.task_instance_id ?? null)) throw bad('Can only replace evidence on the same task');
  }

  const sha = crypto.createHash('sha256').update(file.buffer).digest('hex');
  const scanStatus = await scan(file.buffer);
  if (scanStatus === 'infected') throw bad('File failed virus scan');
  const ext = path.extname(file.originalname).toLowerCase().replace(/[^.a-z0-9]/g, '').slice(0, 10);
  const key = `${new Date().toISOString().slice(0, 7)}/${sha.slice(0, 16)}-${Date.now()}${ext}`;
  const url = await storage.put(key, file.buffer);
  const captured = (await exifDate(file.buffer, file.mimetype)) ?? validIso(meta.client_captured_on) ?? validIso(meta.client_last_modified);

  const r = db.prepare(`INSERT INTO evidence(task_instance_id, action_id, question_id, file_url, file_name, mime_type, size_bytes, type, uploaded_by,
      uploaded_on, captured_on, expires_on, serial_or_asset_ref, asset_id, sha256, scan_status, supersedes_id)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
    target.task_instance_id ?? null, target.action_id ?? null, target.question_id ?? null, url, file.originalname.slice(0, 200), file.mimetype,
    file.size, meta.type, ctx.user.id, new Date().toISOString(), captured, meta.expires_on ?? null, meta.serial_or_asset_ref ?? null,
    meta.asset_id ?? null, sha, scanStatus, meta.supersedes_id ?? null);
  const id = Number(r.lastInsertRowid);
  if (prev) db.prepare('UPDATE evidence SET superseded = 1 WHERE id = ?').run(prev.id);
  audit(db, ctx.user.id, 'evidence', id, { added: file.originalname, type: meta.type, target, supersedes: meta.supersedes_id ?? null });
  return db.prepare('SELECT * FROM evidence WHERE id = ?').get(id);
}

/** Evidence is never hard-deleted; unlocked evidence can be withdrawn (marked superseded). */
export function withdrawEvidence(db: DB, ctx: Ctx, id: number) {
  const e = db.prepare('SELECT * FROM evidence WHERE id = ?').get(id) as any;
  if (!e) throw notFound();
  if (e.locked) throw bad('Evidence is locked once the task is approved/done; upload a replacement instead');
  if (e.question_id) {
    // inspection photos: removable until the inspection is signed off
    const q = db.prepare('SELECT i.site_id, i.status FROM inspection_question q JOIN inspection i ON i.id = q.inspection_id WHERE q.id = ?').get(e.question_id) as { site_id: string; status: string };
    if (q.status === 'Complete') throw bad('Inspection is signed off: its photos are locked');
    if (e.uploaded_by !== ctx.user.id && !canRaiseAction(ctx, q.site_id)) throw forbid();
  } else if (e.uploaded_by !== ctx.user.id) {
    const i = e.task_instance_id ? getInstance(db, e.task_instance_id) : null;
    if (!i || !canWorkInstance(ctx, i)) throw forbid();
  }
  db.prepare('UPDATE evidence SET superseded = 1 WHERE id = ?').run(id);
  audit(db, ctx.user.id, 'evidence', id, { withdrawn: true });
}

export function listEvidence(db: DB, where: { task_instance_id?: number; action_id?: number; question_id?: number }) {
  const [k, v] = Object.entries(where)[0];
  return db.prepare(`SELECT e.*, u.name AS uploaded_by_name FROM evidence e JOIN app_user u ON u.id = e.uploaded_by WHERE e.${k} = ? ORDER BY e.id`).all(v as number);
}

function validIso(v: string | null | undefined): string | null {
  if (!v) return null;
  const d = new Date(v);
  return isNaN(d.getTime()) ? null : d.toISOString();
}
