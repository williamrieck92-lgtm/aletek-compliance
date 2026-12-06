import fs from 'node:fs';
import path from 'node:path';
import type { DB } from './db.js';
import { tx } from './db.js';
import { FREQUENCIES } from './recurrence.js';
import { seedFactCatalogue } from './sitefacts.js';

export const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../..');
const readJson = (p: string) => JSON.parse(fs.readFileSync(path.join(ROOT, p), 'utf8'));

interface SeedTask {
  id: string; category: string; title: string; frequency: string; legal_ref: string;
  role: string; evidence: string; sites: string | string[];
  additional_intervals?: string; flag?: '' | 'site_fact_needed' | 'verify'; site_fact_keys?: string;
  frequency_from_site_setting?: string; notes?: string; active?: string | boolean;
}

const csv = (s: string | string[] | undefined) => (Array.isArray(s) ? s : (s ?? '').split(',')).map((x) => x.trim()).filter(Boolean);

export const DEMO_USERS: { name: string; email: string; guest?: boolean; roles: [string, string][] }[] = [
  { name: 'William Rieck', email: 'hseq.manager@example.com', roles: [['*', 'HSEQ_MANAGER']] },
  { name: 'Bundaberg Site Lead', email: 'bdg.lead@example.com', roles: [['BDG', 'SITE_LEAD']] },
  { name: 'Mackay Site Lead', email: 'mky.lead@example.com', roles: [['MKY', 'SITE_LEAD'], ['BDG', 'VIEWER']] },
  { name: 'Rutherford Site Lead', email: 'rut.lead@example.com', roles: [['RUT', 'SITE_LEAD']] },
  { name: 'Perth Site Lead', email: 'per.lead@example.com', roles: [['PER', 'SITE_LEAD']] },
  { name: 'El Paso Production Supervisor', email: 'elp.supervisor@example.com', roles: [['ELP', 'PROD_SUPERVISOR']] },
  { name: 'US Offices Lead', email: 'us.offices@example.com', roles: [['DEN', 'SITE_LEAD'], ['LAX', 'SITE_LEAD'], ['SFO', 'SITE_LEAD']] },
  { name: 'Fire Contractor (guest)', email: 'fire.contractor@example.com', guest: true, roles: [['BDG', 'FIRE_CONTRACTOR'], ['MKY', 'FIRE_CONTRACTOR']] },
  { name: 'Electrician (guest)', email: 'electrician@example.com', guest: true, roles: [['BDG', 'ELECTRICIAN'], ['MKY', 'ELECTRICIAN'], ['RUT', 'ELECTRICIAN'], ['PER', 'ELECTRICIAN']] },
  { name: 'Internal Auditor', email: 'internal.auditor@example.com', roles: [['*', 'INTERNAL_AUDITOR']] },
  { name: 'Bundaberg Chief Warden', email: 'bdg.warden@example.com', roles: [['BDG', 'CHIEF_WARDEN'], ['BDG', 'FIRE_WARDEN'], ['BDG', 'FIRE_SAFETY_ADVISER']] },
  { name: 'Executive Viewer', email: 'exec.viewer@example.com', roles: [['*', 'VIEWER']] },
];


export function seedAll(db: DB, opts: { demoUsers?: boolean } = {}) {
  const sites = readJson('docs/seed/sites.json') as any[];
  const onboarding = readJson('config/sites_onboarding.json');
  const rules = readJson('config/template_rules.json');
  const fire = readJson('docs/seed/fire_tasks.json') as SeedTask[];
  const hse = readJson('docs/seed/hse_tasks.json') as SeedTask[];
  const facts = readJson('docs/seed/site_facts.json');
  const serviceRe = new RegExp(rules.service_anchor_pattern);
  const statutoryRe = new RegExp(rules.statutory_pattern);

  return tx(db, () => {
    for (const [code, f] of Object.entries(FREQUENCIES)) {
      db.prepare('INSERT OR IGNORE INTO frequency(code, label, months, days) VALUES (?, ?, ?, ?)').run(code, f.label, f.months ?? null, f.days ?? null);
    }
    const insSite = db.prepare(`INSERT OR IGNORE INTO site(id, name, country, jurisdiction, type, address, building_class, timezone,
      compliance_year_start_month, asset_flags, onboarding_complete) VALUES (?,?,?,?,?,?,?,?,?,?,?)`);
    for (const s of sites) {
      const o = onboarding[s.id] ?? {};
      insSite.run(s.id, s.name, s.country, s.jurisdiction, s.type ?? null, s.address ?? 'TBC', o.building_class ?? null,
        o.timezone ?? 'UTC', o.compliance_year_start_month ?? 1, JSON.stringify({ ...(s.asset_flags ?? {}), ...(o.asset_flags ?? {}) }),
        o.onboarding_complete ? 1 : 0);
    }
    seedFactCatalogue(db, facts, sites);

    const insT = db.prepare(`INSERT OR IGNORE INTO task_template(id, module, category, title, frequency_code, legal_ref, role_code,
      evidence_required, evidence_min_files, certificate_required, sites, asset_condition, anchor, fixed_month, fixed_day, fixed_window_days,
      statutory, requires_approval, verify_flag, verify_note, version, last_reviewed_on,
      additional_intervals, frequency_from_site_setting, flag, site_fact_keys, notes, active)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,1,?,?,?,?,?,?,?)`);
    let count = 0;
    for (const [module, list] of [['fire', fire], ['hse', hse]] as const) {
      for (const t of list) {
        const fixed = rules.fixed_due[t.id];
        const anchor = fixed ? 'fixed' : serviceRe.test(t.legal_ref + ' ' + t.title) ? 'service' : 'calendar';
        for (const c of [t.frequency, ...csv(t.additional_intervals)]) if (!(c in FREQUENCIES)) throw new Error(`${t.id}: unknown frequency ${c}`);
        const flag = t.flag ?? '';
        const r = insT.run(t.id, module, t.category, t.title, t.frequency, t.legal_ref, t.role, t.evidence,
          t.frequency === 'EVENT' ? 0 : 1, rules.certificate_required.includes(t.id) ? 1 : 0, JSON.stringify(csv(t.sites)),
          rules.asset_conditions[t.id] ?? null, anchor, fixed?.month ?? null, fixed?.day ?? null, fixed?.window_days ?? null,
          statutoryRe.test(t.legal_ref) ? 1 : 0, rules.requires_approval.includes(t.id) ? 1 : 0, flag === 'verify' ? 1 : 0,
          flag === 'verify' ? t.notes || 'Verify' : null, '2026-12-06',
          JSON.stringify(csv(t.additional_intervals)), t.frequency_from_site_setting || null, flag, JSON.stringify(csv(t.site_fact_keys)),
          t.notes || null, String(t.active ?? 'true') === 'false' ? 0 : 1);
        count += Number(r.changes);
      }
    }

    if (opts.demoUsers !== false) {
      const insU = db.prepare('INSERT OR IGNORE INTO app_user(name, email, is_guest) VALUES (?, ?, ?)');
      const insR = db.prepare('INSERT OR IGNORE INTO site_role(user_id, site_id, role_code) VALUES (?, ?, ?)');
      for (const u of DEMO_USERS) {
        insU.run(u.name, u.email, u.guest ? 1 : 0);
        const { id } = db.prepare('SELECT id FROM app_user WHERE email = ?').get(u.email) as { id: number };
        for (const [site, role] of u.roles) insR.run(id, site, role);
      }
    }
    return { templatesInserted: count };
  });
}

export function loadChecklist(template: 'fire_audit' | 'hse_audit') {
  return readJson(template === 'fire_audit' ? 'docs/seed/fire_checklist.json' : 'docs/seed/hse_checklist.json');
}
