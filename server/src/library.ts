import type { DB } from './db.js';
import { tx } from './db.js';
import { audit } from './audit.js';
import { bad, notFound } from './errors.js';
import { canManageSite, requireHSEQ, ROLES, type Ctx } from './access.js';
import { FREQUENCIES, evalCondition } from './recurrence.js';
import { reconcileSite, type TemplateRow } from './schedule.js';
import { notifyHSEQ } from './notifications.js';

export function listTemplates(db: DB, f: { module?: string; verify?: string; flag?: string } = {}) {
  const rows = db.prepare(`SELECT t.*, u.name AS verified_by_name FROM task_template t LEFT JOIN app_user u ON u.id = t.verified_by
     WHERE (? IS NULL OR t.module = ?) ORDER BY t.id`).all(f.module ?? null, f.module ?? null) as any[];
  return rows
    .filter((r) => (f.verify === '1' ? r.verify_flag === 1 : true))
    .filter((r) => (f.flag ? r.flag === f.flag : true))
    .map((r) => ({ ...r, sites: JSON.parse(r.sites), additional_intervals: JSON.parse(r.additional_intervals), site_fact_keys: JSON.parse(r.site_fact_keys) }));
}

const EDITABLE = ['category', 'title', 'frequency_code', 'legal_ref', 'role_code', 'evidence_required', 'evidence_min_files', 'certificate_required',
  'sites', 'asset_condition', 'additional_intervals', 'anchor', 'fixed_month', 'fixed_day', 'fixed_window_days', 'statutory', 'requires_approval', 'aims_doc_ref', 'active',
  'verify_flag', 'verify_note'] as const;

/** Library edits are HSEQ-only and versioned (snapshot of the previous version kept). */
export function updateTemplate(db: DB, ctx: Ctx, id: string, patch: Record<string, any>) {
  requireHSEQ(ctx);
  const cur = db.prepare('SELECT * FROM task_template WHERE id = ?').get(id) as any;
  if (!cur) throw notFound('Template not found');
  const changes: Record<string, any> = {};
  for (const k of EDITABLE) if (k in patch) changes[k] = k === 'sites' || k === 'additional_intervals' ? JSON.stringify(patch[k]) : patch[k];
  if (patch.additional_intervals) for (const c of patch.additional_intervals) if (!(c in FREQUENCIES) || c === 'EVENT') throw bad(`Unknown frequency ${c}`);
  if (changes.verify_flag === 0 || changes.verify_flag === false) throw bad('Use "clear verify" (with a source) to remove a verify flag');
  if (changes.frequency_code && !(changes.frequency_code in FREQUENCIES)) throw bad('Unknown frequency');
  if (changes.role_code && !ROLES.includes(changes.role_code)) throw bad('Unknown role');
  if (changes.asset_condition) evalCondition(changes.asset_condition, {});
  if ((changes.anchor ?? cur.anchor) === 'fixed' && !((changes.fixed_month ?? cur.fixed_month) && (changes.fixed_day ?? cur.fixed_day))) throw bad('Fixed anchor needs month and day');
  if (!Object.keys(changes).length) return cur;
  return tx(db, () => {
    db.prepare('INSERT INTO task_template_version(template_id, version, snapshot, changed_by, changed_on) VALUES (?,?,?,?,?)').run(id, cur.version, JSON.stringify(cur), ctx.user.id, new Date().toISOString());
    const sets = Object.keys(changes).map((k) => `${k} = ?`);
    db.prepare(`UPDATE task_template SET ${sets.join(', ')}, version = version + 1, last_reviewed_on = ?, reviewed_by = ? WHERE id = ?`).run(
      ...Object.values(changes).map((v) => (typeof v === 'boolean' ? Number(v) : v)), new Date().toISOString().slice(0, 10), ctx.user.id, id);
    audit(db, ctx.user.id, 'task_template', id, { version: cur.version + 1, changes });
    if ((changes.verify_flag === 1 || changes.verify_flag === true) && !cur.verify_flag) {
      db.prepare("UPDATE task_template SET verified_by = NULL, verified_on = NULL, verify_source = NULL, flag = 'verify' WHERE id = ?").run(id);
      notifyHSEQ(db, 'verify_flag', `verify:${id}:${cur.version + 1}`, `New verify flag: ${id}`, `${cur.title}\n${changes.verify_note ?? ''}`);
    }
    for (const s of db.prepare('SELECT id FROM site').all() as { id: string }[]) reconcileSite(db, s.id, ctx.user.id, false);
    return db.prepare('SELECT * FROM task_template WHERE id = ?').get(id);
  });
}

/** Only the HSEQ Manager clears a verify flag, and must record the source used to confirm it. */
export function clearVerify(db: DB, ctx: Ctx, id: string, source: string) {
  requireHSEQ(ctx);
  if (!source?.trim()) throw bad('Record the source used to verify (e.g. legislation URL and clause, specialist advice ref)');
  const cur = db.prepare('SELECT * FROM task_template WHERE id = ?').get(id) as any;
  if (!cur) throw notFound();
  if (!cur.verify_flag) throw bad('Task is not flagged for verification');
  return tx(db, () => {
    db.prepare('INSERT INTO task_template_version(template_id, version, snapshot, changed_by, changed_on) VALUES (?,?,?,?,?)').run(id, cur.version, JSON.stringify(cur), ctx.user.id, new Date().toISOString());
    db.prepare(`UPDATE task_template SET verify_flag = 0, flag = CASE flag WHEN 'verify' THEN '' ELSE flag END, verified_by = ?, verified_on = ?, verify_source = ?, version = version + 1 WHERE id = ?`).run(ctx.user.id, new Date().toISOString(), source.trim(), id);
    audit(db, ctx.user.id, 'task_template', id, { verify_cleared: true, source, previous_note: cur.verify_note });
    return db.prepare('SELECT * FROM task_template WHERE id = ?').get(id);
  });
}

export function templateVersions(db: DB, id: string) {
  return db.prepare('SELECT v.*, u.name AS changed_by_name FROM task_template_version v LEFT JOIN app_user u ON u.id = v.changed_by WHERE template_id = ? ORDER BY version DESC').all(id);
}

const SITE_FIELDS = ['name', 'type', 'address', 'building_class', 'floor_area_m2', 'timezone', 'compliance_year_start_month', 'onboarding_complete', 'active'] as const;

export function createSite(db: DB, ctx: Ctx, s: { id: string; name: string; country: string; jurisdiction: string; type?: string; timezone?: string; compliance_year_start_month?: number; asset_flags?: Record<string, boolean> }) {
  requireHSEQ(ctx);
  if (!/^[A-Z]{2,5}$/.test(s.id)) throw bad('Site id must be 2-5 capital letters');
  if (!['QLD', 'NSW', 'WA', 'TX_US_FED', 'US_FED'].includes(s.jurisdiction)) throw bad('Unknown jurisdiction tag');
  db.prepare('INSERT INTO site(id, name, country, jurisdiction, type, timezone, compliance_year_start_month, asset_flags) VALUES (?,?,?,?,?,?,?,?)').run(
    s.id, s.name, s.country, s.jurisdiction, s.type ?? null, s.timezone ?? 'UTC', s.compliance_year_start_month ?? 1, JSON.stringify(s.asset_flags ?? {}));
  audit(db, ctx.user.id, 'site', s.id, { created: s });
  return db.prepare('SELECT * FROM site WHERE id = ?').get(s.id);
}

/** Building details: site lead or HSEQ. Asset flags and jurisdiction drive applicability: HSEQ only. */
export function updateSite(db: DB, ctx: Ctx, id: string, patch: Record<string, any>) {
  const cur = db.prepare('SELECT * FROM site WHERE id = ?').get(id) as any;
  if (!cur) throw notFound('Site not found');
  if ('asset_flags' in patch || 'jurisdiction' in patch) requireHSEQ(ctx);
  else if (!canManageSite(ctx, id)) throw bad('Not permitted');
  const changes: Record<string, any> = {};
  for (const k of SITE_FIELDS) if (k in patch) changes[k] = patch[k];
  if ('jurisdiction' in patch) changes.jurisdiction = patch.jurisdiction;
  if ('asset_flags' in patch) changes.asset_flags = JSON.stringify(patch.asset_flags);
  if (!Object.keys(changes).length) return cur;
  return tx(db, () => {
    db.prepare(`UPDATE site SET ${Object.keys(changes).map((k) => `${k} = ?`).join(', ')} WHERE id = ?`).run(...Object.values(changes).map((v) => (typeof v === 'boolean' ? Number(v) : v)), id);
    audit(db, ctx.user.id, 'site', id, { before: Object.fromEntries(Object.keys(changes).map((k) => [k, cur[k]])), after: changes });
    const superseded = reconcileSite(db, id, ctx.user.id, false);
    return { ...(db.prepare('SELECT * FROM site WHERE id = ?').get(id) as any), superseded };
  });
}

export function setBaseline(db: DB, ctx: Ctx, templateId: string, siteId: string, lastCompletedOn: string) {
  if (!canManageSite(ctx, siteId)) throw bad('Not permitted');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(lastCompletedOn)) throw bad('Date must be YYYY-MM-DD');
  db.prepare('INSERT INTO task_baseline(template_id, site_id, last_completed_on) VALUES (?,?,?) ON CONFLICT(template_id, site_id) DO UPDATE SET last_completed_on = excluded.last_completed_on').run(templateId, siteId, lastCompletedOn);
  audit(db, ctx.user.id, 'task_baseline', `${templateId}/${siteId}`, { last_completed_on: lastCompletedOn });
}

export function listUsers(db: DB) {
  const users = db.prepare('SELECT id, name, email, is_guest FROM app_user ORDER BY id').all() as any[];
  const roles = db.prepare('SELECT * FROM site_role').all() as any[];
  return users.map((u) => ({ ...u, roles: roles.filter((r) => r.user_id === u.id).map((r) => ({ site_id: r.site_id, role_code: r.role_code })) }));
}

export function createUser(db: DB, ctx: Ctx, u: { name: string; email: string; is_guest?: boolean; roles?: { site_id: string; role_code: string }[] }) {
  requireHSEQ(ctx);
  if (!u.name || !u.email) throw bad('Name and email required');
  return tx(db, () => {
    const r = db.prepare('INSERT INTO app_user(name, email, is_guest) VALUES (?,?,?)').run(u.name, u.email.toLowerCase(), u.is_guest ? 1 : 0);
    const id = Number(r.lastInsertRowid);
    setRoles(db, ctx, id, u.roles ?? [], false);
    audit(db, ctx.user.id, 'user', id, { created: u.email });
    return id;
  });
}

export function setRoles(db: DB, ctx: Ctx, userId: number, roles: { site_id: string; role_code: string }[], wrap = true) {
  requireHSEQ(ctx);
  for (const r of roles) if (!ROLES.includes(r.role_code as any)) throw bad(`Unknown role ${r.role_code}`);
  const run = () => {
    const before = db.prepare('SELECT site_id, role_code FROM site_role WHERE user_id = ?').all(userId);
    db.prepare('DELETE FROM site_role WHERE user_id = ?').run(userId);
    for (const r of roles) db.prepare('INSERT INTO site_role(user_id, site_id, role_code) VALUES (?,?,?)').run(userId, r.site_id, r.role_code);
    audit(db, ctx.user.id, 'site_role', userId, { before, after: roles });
  };
  return wrap ? tx(db, run) : run();
}

export type { TemplateRow };
