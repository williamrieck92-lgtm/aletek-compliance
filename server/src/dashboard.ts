import type { DB } from './db.js';
import { getSetting } from './db.js';
import { listInstances, type InstanceFilter, type InstanceView } from './schedule.js';
import { listActions, slaDays } from './actions.js';
import { addDays, diffDays, todayISO, addMonths, ymd } from './dates.js';
import { visibleSites, type Ctx } from './access.js';
import { unansweredCount } from './sitefacts.js';

export function thresholds(db: DB) {
  return getSetting(db, 'traffic_lights', { green: 95, amber: 85 });
}
export function light(db: DB, pct: number | null) {
  if (pct === null) return 'grey';
  const t = thresholds(db);
  return pct >= t.green ? 'green' : pct >= t.amber ? 'amber' : 'red';
}

function kpis(db: DB, items: InstanceView[], today: string) {
  // due to date = due before today (a task due today is not late yet); done early counts as on time
  // Pending configuration (site fact unanswered) is excluded until the fact is set or the task is marked N/A
  const due = items.filter((i) => (i.due_date < today || i.state === 'Done') && !['Not applicable', 'Superseded', 'Pending configuration'].includes(i.state));
  const doneOnTime = due.filter((i) => i.state === 'Done' && (i.completed_on ?? '') <= i.due_date).length;
  const overdue = items.filter((i) => i.status === 'Overdue');
  const done = items.filter((i) => i.state === 'Done');
  const evidenceComplete = done.filter((i) => i.evidence_count >= i.evidence_min_files).length;
  const compliance = due.length ? Math.round((doneOnTime / due.length) * 1000) / 10 : null;
  return {
    compliance_pct: compliance,
    light: light(db, compliance),
    tasks_due_to_date: due.length,
    done_on_time: doneOnTime,
    overdue: overdue.length,
    escalated: overdue.filter((i) => i.escalated).length,
    due_next_30: items.filter((i) => i.due_date > today && i.due_date <= addDays(today, 30) && !['Done', 'Not applicable', 'Pending configuration'].includes(i.state)).length,
    pending_configuration: items.filter((i) => i.state === 'Pending configuration').length,
    mean_days_overdue: overdue.length ? Math.round((overdue.reduce((s, i) => s + diffDays(today, i.due_date), 0) / overdue.length) * 10) / 10 : 0,
    evidence_completeness_pct: done.length ? Math.round((evidenceComplete / done.length) * 1000) / 10 : null,
    awaiting_approval: items.filter((i) => i.state === 'Awaiting approval').length,
  };
}

const pick = (items: InstanceView[], ids: string[]) => items.filter((i) => ids.includes(i.template_id));
function statusOf(items: InstanceView[]) {
  return items.map((i) => ({ id: i.id, site: i.site_id, template: i.template_id, due: i.due_date, status: i.status }));
}

export function dashboard(db: DB, ctx: Ctx, f: { site?: string; module?: string } = {}, today = todayISO()) {
  const items = listInstances(db, ctx, { site: f.site, module: f.module, to: addDays(today, 365) }, today);
  const actions = listActions(db, ctx, { site: f.site });
  const sites = visibleSites(db, ctx).filter((s) => !f.site || s === f.site);
  const siteRows = db.prepare('SELECT id, name, jurisdiction FROM site').all() as any[];
  const bySite = sites.map((s) => ({ site: s, name: siteRows.find((r) => r.id === s)?.name, jurisdiction: siteRows.find((r) => r.id === s)?.jurisdiction, ...kpis(db, items.filter((i) => i.site_id === s), today) }));
  const juris = [...new Set(bySite.map((s) => s.jurisdiction))].map((j) => ({ jurisdiction: j, ...kpis(db, items.filter((i) => i.jurisdiction === j), today) }));
  const openActions = actions.filter((a) => a.status !== 'Verified');
  const sla = slaDays(db);
  const closed = actions.filter((a) => a.status === 'Verified' || a.status === 'Done');
  const closedInSla = closed.filter((a) => a.done_on && a.done_on <= a.due_date).length;
  const inspections = db.prepare(`SELECT id, site_id, template, doc_no, conducted_on, score_yes, score_total, score_pct FROM inspection WHERE status = 'Complete' ${f.site ? 'AND site_id = ?' : ''} ORDER BY conducted_on`).all(...(f.site ? [f.site] : [])) as any[];
  const verifyCount = (db.prepare(`SELECT COUNT(*) AS n FROM task_template WHERE verify_flag = 1 AND active = 1 ${f.module ? 'AND module = ?' : ''}`).get(...(f.module ? [f.module] : [])) as { n: number }).n;
  const drills = items.filter((i) => ['FS-003', 'FS-065', 'HS-034'].includes(i.template_id) && i.due_date <= addDays(today, 365));
  const ageBands = { '0-30': 0, '31-60': 0, '61-90': 0, '90+': 0 } as Record<string, number>;
  for (const a of openActions) {
    const age = diffDays(today, a.created_on);
    ageBands[age <= 30 ? '0-30' : age <= 60 ? '31-60' : age <= 90 ? '61-90' : '90+']++;
  }
  return {
    today,
    thresholds: thresholds(db),
    global: kpis(db, items, today),
    by_site: bySite,
    by_jurisdiction: juris,
    verify_count: verifyCount,
    site_facts_needed: unansweredCount(db, sites),
    site_fact_tasks: (db.prepare(`SELECT COUNT(*) AS n FROM task_template WHERE flag = 'site_fact_needed' AND active = 1 ${f.module ? 'AND module = ?' : ''}`).get(...(f.module ? [f.module] : [])) as { n: number }).n,
    actions: {
      open_by_priority: Object.fromEntries(['Critical', 'High', 'Medium', 'Low'].map((p) => [p, openActions.filter((a) => a.priority === p).length])),
      open_overdue: openActions.filter((a) => a.due_date < today).length,
      repeat_findings: actions.filter((a) => a.repeat_of_action_id).length,
      closed_within_sla_pct: closed.length ? Math.round((closedInSla / closed.length) * 1000) / 10 : null,
      awaiting_verification: actions.filter((a) => a.status === 'Done').length,
      aging: ageBands,
      sla_days: sla,
    },
    audits: inspections,
    drills: { planned: drills.length, done: drills.filter((d) => d.state === 'Done').length, items: statusOf(drills) },
    fire: {
      extinguishers: { due: pick(items, ['FS-025', 'FS-060']).filter((i) => i.due_date <= today).length, done: pick(items, ['FS-025', 'FS-060']).filter((i) => i.state === 'Done').length },
      statements: statusOf(pick(items, ['FS-001', 'FS-017', 'FS-018'])),
      critical_defects_open: pick(items, ['FS-011']).filter((i) => !['Done', 'Not applicable'].includes(i.state)).length,
      fdas_unwanted_alarm_reviews: statusOf(pick(items, ['FS-014'])),
    },
    hse: {
      osha_300a: statusOf(pick(items, ['HS-084', 'HS-085'])),
      chemical_register: statusOf(pick(items, ['HS-062', 'HS-063'])),
      electrical_test_tag: statusOf(pick(items, ['HS-057', 'HS-058'])),
      training_expiry: statusOf(pick(items, ['HS-018', 'HS-074'])),
      notifiable_incidents: pick(items, ['HS-020']).length,
    },
  };
}

const RANK: Record<string, number> = { Overdue: 7, 'Pending configuration': 6.5, 'Awaiting evidence': 6, 'Due soon': 5, 'Awaiting approval': 4, 'In progress': 3, Open: 2, 'Not started': 1, Done: 0, 'Not applicable': -1 };

/** Year grid: rows = templates (grouped by category), columns = 12 months, cell = worst status in that month. */
export function yearGrid(db: DB, ctx: Ctx, f: InstanceFilter & { startYear?: number; startMonth?: number }, today = todayISO()) {
  const startMonth = f.startMonth ?? 1;
  const startYear = f.startYear ?? Number(today.slice(0, 4));
  const from = ymd(startYear, startMonth, 1);
  const to = addDays(addMonths(from, 12), -1);
  const items = listInstances(db, ctx, { ...f, from, to }, today);
  const months = Array.from({ length: 12 }, (_, k) => addMonths(from, k).slice(0, 7));
  const rows = new Map<string, any>();
  for (const i of items) {
    if (!rows.has(i.template_id)) rows.set(i.template_id, { template_id: i.template_id, title: i.title, category: i.category, module: i.module, frequency: [i.base_frequency, ...JSON.parse(i.additional_intervals || '[]')].join(' +'), from_setting: i.frequency_from_site_setting, flag: i.flag, site_fact_keys: JSON.parse(i.site_fact_keys || '[]'), role: i.role_code, statutory: i.statutory, verify: i.verify_flag, cells: {} as Record<string, any> });
    const row = rows.get(i.template_id);
    const m = i.due_date.slice(0, 7);
    const cell = (row.cells[m] ??= { count: 0, status: 'Done', done: 0, ids: [] as number[], sites: [] as string[] });
    cell.count++;
    if (i.state === 'Done') cell.done++;
    if ((RANK[i.status] ?? 0) > (RANK[cell.status] ?? 0)) cell.status = i.status;
    if (cell.ids.length < 50) cell.ids.push(i.id);
    if (!cell.sites.includes(i.site_id)) cell.sites.push(i.site_id);
  }
  return { from, to, today, months, instance_count: items.length, rows: [...rows.values()].sort((a, b) => a.category.localeCompare(b.category) || a.template_id.localeCompare(b.template_id)) };
}
