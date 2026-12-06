// SiteSetting: per-site facts that drive whether a task is generated and at which cadence.
// Catalogue: docs/seed/site_facts.json. Build rules: config/site_fact_rules.json. No fact values are hard-coded here.
import fs from 'node:fs';
import path from 'node:path';
import type { DB } from './db.js';
import { tx } from './db.js';
import { audit } from './audit.js';
import { bad, forbid, notFound } from './errors.js';
import { isHSEQ, rolesAt, visibleSites, type Ctx } from './access.js';
import { FREQUENCIES, type FrequencyCode } from './recurrence.js';

export interface FactRules {
  unanswered_values: string[];
  setting_aliases: Record<string, string>;
  setting_keys: Record<string, string[]>;
  options: Record<string, string[]>;
  off_when: Record<string, Record<string, string[]>>;
  frequency_maps: Record<string, Record<string, string[]>>;
  empty_cadence_reason: Record<string, string>;
}

let cached: FactRules | null = null;
export function factRules(): FactRules {
  if (!cached) {
    const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../..');
    const r = JSON.parse(fs.readFileSync(path.join(root, 'config/site_fact_rules.json'), 'utf8'));
    delete r.frequency_maps._note;
    cached = r;
  }
  return cached!;
}

export const resolveKey = (k: string) => factRules().setting_aliases[k] ?? k;

/** The part of an answer before ':' is the option; anything after is detail (e.g. "Other (name): J Smith"). */
export const optionOf = (v: string) => v.split(':')[0].trim();

export interface FactDef { key: string; kind: string; question: string; options: string[]; sites: string[]; tasks: string[]; notes: string | null }
export interface FactValue { value: string | null; source: string | null; answered_on: string | null; answered_by: number | null }

export function loadDefs(db: DB): Map<string, FactDef> {
  const rows = db.prepare('SELECT * FROM site_fact_def').all() as any[];
  return new Map(rows.map((r) => [r.key, { ...r, options: JSON.parse(r.options), sites: JSON.parse(r.sites), tasks: JSON.parse(r.tasks) }]));
}

export function loadValues(db: DB, siteId: string): Map<string, FactValue> {
  const rows = db.prepare('SELECT * FROM site_setting WHERE site_id = ?').all(siteId) as any[];
  return new Map(rows.map((r) => [r.key, r]));
}

export function isAnswered(v: FactValue | undefined): boolean {
  if (!v?.value?.trim()) return false;
  return !factRules().unanswered_values.includes(optionOf(v.value));
}

export interface GateTemplate {
  id: string; frequency_code: string; additional_intervals: string; frequency_from_site_setting: string | null; site_fact_keys: string;
}
export type Gate =
  | { mode: 'on'; cadences: FrequencyCode[] }
  | { mode: 'off'; reason: string }
  | { mode: 'pending'; missing: string[] };

/** Keys a template depends on at a site (only keys whose catalogue entry covers that site). */
export function requiredKeys(t: GateTemplate, siteId: string, defs: Map<string, FactDef>): string[] {
  const r = factRules();
  const keys = [
    ...(JSON.parse(t.site_fact_keys || '[]') as string[]),
    ...(r.setting_keys[t.id] ?? []),
    ...(t.frequency_from_site_setting ? [t.frequency_from_site_setting] : []),
  ].map(resolveKey);
  return [...new Set(keys)].filter((k) => defs.get(k)?.sites.includes(siteId));
}

/**
 * Decides for one template at one site: generate (with which cadences), not applicable, or pending configuration.
 * An unanswered fact is never treated as "not applicable".
 */
export function gate(t: GateTemplate, siteId: string, defs: Map<string, FactDef>, values: Map<string, FactValue>): Gate {
  const r = factRules();
  const keys = requiredKeys(t, siteId, defs);
  // An answered fact that switches the task off wins, even if another fact is still open.
  for (const [k, offVals] of Object.entries(r.off_when[t.id] ?? {})) {
    const v = values.get(k);
    if (keys.includes(k) && isAnswered(v) && offVals.includes(optionOf(v!.value!))) return { mode: 'off', reason: `${k} = ${v!.value}` };
  }
  const missing = keys.filter((k) => !isAnswered(values.get(k)));
  if (missing.length) return { mode: 'pending', missing };

  const base = [t.frequency_code, ...(JSON.parse(t.additional_intervals || '[]') as string[])] as FrequencyCode[];
  if (!t.frequency_from_site_setting) return { mode: 'on', cadences: base };
  const key = resolveKey(t.frequency_from_site_setting);
  if (!defs.get(key)?.sites.includes(siteId)) return { mode: 'on', cadences: base };
  const map = r.frequency_maps[key];
  const answer = optionOf(values.get(key)!.value!);
  const list = map?.[answer];
  if (!list) return { mode: 'pending', missing: [key] }; // answer not in the map: needs a mapping, don't guess
  if (!list.length) return { mode: 'off', reason: r.empty_cadence_reason[key] ?? `${key} = ${answer}` };
  for (const c of list) if (!(c in FREQUENCIES)) throw new Error(`frequency_maps.${key} has unknown code ${c}`);
  return { mode: 'on', cadences: list as FrequencyCode[] };
}

// ---------------- screen + API ----------------

export function canSetFacts(ctx: Ctx, siteId: string) {
  return isHSEQ(ctx) || rolesAt(ctx, siteId).has('SITE_FACT_ADMIN');
}

/** Rows for the Site facts screen: every catalogue question that applies to a visible site, with its answer. */
export function listSiteFacts(db: DB, ctx: Ctx, f: { site?: string; unanswered?: boolean } = {}) {
  const defs = loadDefs(db);
  const sites = visibleSites(db, ctx).filter((s) => !f.site || s === f.site);
  const users = new Map((db.prepare('SELECT id, name FROM app_user').all() as any[]).map((u) => [u.id, u.name]));
  const pendingByKey = pendingTasksByKey(db, sites);
  const out: any[] = [];
  for (const s of sites) {
    const values = loadValues(db, s);
    for (const d of defs.values()) {
      if (!d.sites.includes(s)) continue;
      const v = values.get(d.key);
      const answered = isAnswered(v);
      if (f.unanswered && answered) continue;
      out.push({
        site_id: s, key: d.key, kind: d.kind, question: d.question, options: d.options, tasks: d.tasks, notes: d.notes,
        value: v?.value ?? null, source: v?.source ?? null, answered_on: v?.answered_on ?? null,
        answered_by_name: v?.answered_by ? users.get(v.answered_by) ?? null : null,
        needed: !answered, pending_tasks: pendingByKey.get(`${s}|${d.key}`) ?? 0, can_edit: canSetFacts(ctx, s),
      });
    }
  }
  return out;
}

function pendingTasksByKey(db: DB, sites: string[]) {
  const out = new Map<string, number>();
  const defs = loadDefs(db);
  const rows = db.prepare(`SELECT i.site_id, t.* FROM task_instance i JOIN task_template t ON t.id = i.template_id WHERE i.state = 'Pending configuration'`).all() as any[];
  const cache = new Map<string, Map<string, FactValue>>();
  for (const r of rows) {
    if (!sites.includes(r.site_id)) continue;
    if (!cache.has(r.site_id)) cache.set(r.site_id, loadValues(db, r.site_id));
    const g = gate(r, r.site_id, defs, cache.get(r.site_id)!);
    if (g.mode !== 'pending') continue;
    for (const k of g.missing) out.set(`${r.site_id}|${k}`, (out.get(`${r.site_id}|${k}`) ?? 0) + 1);
  }
  return out;
}

/** Count of unanswered (site, fact) pairs, for dashboards. */
export function unansweredCount(db: DB, sites: string[]) {
  const defs = loadDefs(db);
  let n = 0;
  for (const s of sites) {
    const values = loadValues(db, s);
    for (const d of defs.values()) if (d.sites.includes(s) && !isAnswered(values.get(d.key))) n++;
  }
  return n;
}

/**
 * Only the HSEQ Manager or a nominated SITE_FACT_ADMIN can set a site fact, and must record the source.
 * Returns the stored row; the caller regenerates the site so the schedule follows the answer.
 */
export function setSiteFact(db: DB, ctx: Ctx, siteId: string, key: string, value: string | null, source: string) {
  if (!canSetFacts(ctx, siteId)) throw forbid('Only the HSEQ Manager or a nominated site-fact admin can set site facts');
  const def = loadDefs(db).get(key);
  if (!def) throw notFound(`Unknown site fact ${key}`);
  if (!def.sites.includes(siteId)) throw bad(`${key} does not apply to ${siteId}`);
  if (!source?.trim()) throw bad('Record the source of this fact (document, inspection, person and date)');
  const v = value?.trim() || null;
  if (v && def.options.length && !def.options.includes(optionOf(v)) && !def.options.includes(v)) {
    throw bad(`Answer must be one of: ${def.options.join(' | ')} (add detail after a colon, e.g. "${def.options[0]}: …")`);
  }
  return tx(db, () => {
    const prev = db.prepare('SELECT value FROM site_setting WHERE site_id = ? AND key = ?').get(siteId, key) as { value: string | null } | undefined;
    db.prepare(`INSERT INTO site_setting(site_id, key, value, source, answered_on, answered_by) VALUES (?,?,?,?,?,?)
      ON CONFLICT(site_id, key) DO UPDATE SET value = excluded.value, source = excluded.source, answered_on = excluded.answered_on, answered_by = excluded.answered_by`)
      .run(siteId, key, v, source.trim(), new Date().toISOString(), ctx.user.id);
    audit(db, ctx.user.id, 'site_setting', `${siteId}:${key}`, { value: [prev?.value ?? null, v], source: source.trim() });
    return db.prepare('SELECT * FROM site_setting WHERE site_id = ? AND key = ?').get(siteId, key);
  });
}

/** Load the catalogue: site_facts (kind site_fact) and related_settings (kind setting). Idempotent. */
export function seedFactCatalogue(db: DB, catalogue: { site_facts: any[]; related_settings: any[] }, sites: { id: string; site_settings?: Record<string, string> }[]) {
  const r = factRules();
  const insD = db.prepare(`INSERT INTO site_fact_def(key, kind, question, options, sites, tasks, notes) VALUES (?,?,?,?,?,?,?)
    ON CONFLICT(key) DO UPDATE SET kind = excluded.kind, question = excluded.question, options = excluded.options, sites = excluded.sites, tasks = excluded.tasks, notes = excluded.notes`);
  const insV = db.prepare('INSERT OR IGNORE INTO site_setting(site_id, key) VALUES (?, ?)');
  for (const [kind, list] of [['site_fact', catalogue.site_facts], ['setting', catalogue.related_settings]] as const) {
    for (const f of list) {
      const options = f.options?.length ? f.options : r.options[f.key] ?? [];
      insD.run(f.key, kind, f.question, JSON.stringify(options), JSON.stringify(f.sites), JSON.stringify(f.tasks ?? []), f.notes ?? null);
      for (const s of f.sites) insV.run(s, f.key);
    }
  }
  // answers supplied in the pack's sites.json (empty in v0.2) are loaded with that file as the source
  const upd = db.prepare(`UPDATE site_setting SET value = ?, source = 'docs/seed/sites.json', answered_on = ? WHERE site_id = ? AND key = ? AND value IS NULL`);
  for (const s of sites) for (const [k, v] of Object.entries(s.site_settings ?? {})) upd.run(String(v), new Date().toISOString(), s.id, resolveKey(k));
}
