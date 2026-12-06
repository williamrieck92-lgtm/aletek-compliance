import type { DB } from './db.js';
import { forbid, HttpError } from './errors.js';

export const ROLES = [
  'HSEQ_MANAGER', 'SITE_LEAD', 'PROD_SUPERVISOR', 'FIRE_SAFETY_ADVISER', 'CHIEF_WARDEN', 'FIRE_WARDEN',
  'FIRE_CONTRACTOR', 'ELECTRICIAN', 'LIFT_CONTRACTOR', 'COMPETENT_PERSON', 'INTERNAL_AUDITOR',
  'DOC_CONTROLLER', 'COMPLIANCE_WATCH', 'SITE_FACT_ADMIN', 'FIRST_AID_OFFICER', 'FACILITIES', 'FINANCE', 'OPERATOR', 'VIEWER',
] as const;
export type Role = (typeof ROLES)[number];

const SITE_MANAGERS: Role[] = ['SITE_LEAD', 'PROD_SUPERVISOR'];
const FIRE_ROLES: Role[] = ['FIRE_SAFETY_ADVISER', 'CHIEF_WARDEN', 'FIRE_WARDEN'];
const READ_ALL_AT_SITE: Role[] = ['INTERNAL_AUDITOR', 'VIEWER'];

export interface User { id: number; name: string; email: string; is_guest: number }
export interface Ctx { user: User; roles: { site_id: string; role_code: Role }[] }

export function loadCtx(db: DB, userId: number): Ctx {
  const user = db.prepare('SELECT id, name, email, is_guest FROM app_user WHERE id = ?').get(userId) as User | undefined;
  if (!user) throw new HttpError(401, 'Unknown user');
  const roles = db.prepare('SELECT site_id, role_code FROM site_role WHERE user_id = ?').all(userId) as Ctx['roles'];
  return { user, roles };
}

export const isHSEQ = (c: Ctx) => c.roles.some((r) => r.role_code === 'HSEQ_MANAGER');

export function rolesAt(c: Ctx, site: string): Set<Role> {
  return new Set(c.roles.filter((r) => r.site_id === site || r.site_id === '*').map((r) => r.role_code));
}

export function visibleSites(db: DB, c: Ctx): string[] {
  const all = (db.prepare('SELECT id FROM site WHERE active = 1').all() as { id: string }[]).map((r) => r.id);
  if (c.roles.some((r) => r.site_id === '*')) return all;
  return all.filter((s) => c.roles.some((r) => r.site_id === s));
}

export interface InstanceAccess { site_id: string; role_code: string; module: string; assigned_to: number | null }

export function canSeeInstance(c: Ctx, i: InstanceAccess): boolean {
  if (isHSEQ(c)) return true;
  const roles = rolesAt(c, i.site_id);
  if (roles.size === 0) return false;
  if (SITE_MANAGERS.some((r) => roles.has(r)) || READ_ALL_AT_SITE.some((r) => roles.has(r))) return true;
  if (i.module === 'fire' && FIRE_ROLES.some((r) => roles.has(r))) return true;
  // contractors and supporting roles: only their tasks
  return i.assigned_to === c.user.id || roles.has(i.role_code as Role);
}

export function canWorkInstance(c: Ctx, i: InstanceAccess): boolean {
  if (isHSEQ(c)) return true;
  const roles = rolesAt(c, i.site_id);
  if (SITE_MANAGERS.some((r) => roles.has(r))) return true;
  if (i.module === 'fire' && FIRE_ROLES.some((r) => roles.has(r))) return true;
  return i.assigned_to === c.user.id || roles.has(i.role_code as Role);
}

export function canManageSite(c: Ctx, site: string) {
  if (isHSEQ(c)) return true;
  const roles = rolesAt(c, site);
  return SITE_MANAGERS.some((r) => roles.has(r));
}

export function canReadSite(c: Ctx, site: string) {
  return isHSEQ(c) || rolesAt(c, site).size > 0;
}

export function requireHSEQ(c: Ctx) {
  if (!isHSEQ(c)) throw forbid('Only the HSEQ Manager can do this');
}

/** Roles that may raise/verify actions and run inspections at a site. */
export function canRaiseAction(c: Ctx, site: string) {
  if (isHSEQ(c)) return true;
  const roles = rolesAt(c, site);
  return [...roles].some((r) => r !== 'VIEWER');
}

export function canRunInspection(c: Ctx, site: string) {
  if (isHSEQ(c)) return true;
  const roles = rolesAt(c, site);
  return ['INTERNAL_AUDITOR', 'SITE_LEAD', 'PROD_SUPERVISOR', 'FIRE_SAFETY_ADVISER', 'CHIEF_WARDEN'].some((r) => roles.has(r as Role));
}

/** ISO 19011 independence: an Internal Auditor cannot edit controls (library, tasks) they audit. */
export function assertNotAuditorWrite(c: Ctx) {
  if (!isHSEQ(c) && c.roles.length > 0 && c.roles.every((r) => r.role_code === 'INTERNAL_AUDITOR' || r.role_code === 'VIEWER')) {
    throw forbid('Internal Auditor / Viewer access is read-only for controls');
  }
}
