const env = (): Record<string, string | undefined> => (globalThis as any).process?.env ?? {};
import type { DB } from './db.js';
import { listInstances } from './schedule.js';
import { addDays, diffDays, isoWeek, todayISO } from './dates.js';

// ---------- transports ----------
export interface MailTransport { name: string; send(to: string, subject: string, html: string): Promise<void> }

/**
 * Microsoft Graph sendMail using app-only (client credentials) auth. Needs an Entra app registration with
 * Mail.Send application permission scoped (Application Access Policy) to the sender mailbox.
 */
export function graphTransport(cfg: { tenantId: string; clientId: string; clientSecret: string; sender: string }, fetchImpl: typeof fetch = fetch): MailTransport {
  let token: { value: string; exp: number } | null = null;
  async function getToken() {
    if (token && token.exp > Date.now() + 60_000) return token.value;
    const res = await fetchImpl(`https://login.microsoftonline.com/${cfg.tenantId}/oauth2/v2.0/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ client_id: cfg.clientId, client_secret: cfg.clientSecret, scope: 'https://graph.microsoft.com/.default', grant_type: 'client_credentials' }),
    });
    if (!res.ok) throw new Error(`Graph token failed: ${res.status}`);
    const j = (await res.json()) as { access_token: string; expires_in: number };
    token = { value: j.access_token, exp: Date.now() + j.expires_in * 1000 };
    return token.value;
  }
  return {
    name: 'graph',
    async send(to, subject, html) {
      const res = await fetchImpl(`https://graph.microsoft.com/v1.0/users/${encodeURIComponent(cfg.sender)}/sendMail`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${await getToken()}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: { subject, body: { contentType: 'HTML', content: html }, toRecipients: [{ emailAddress: { address: to } }] }, saveToSentItems: false }),
      });
      if (res.status !== 202 && !res.ok) throw new Error(`Graph sendMail failed: ${res.status}`);
    },
  };
}

/** Dev transport: mail is only written to the outbox table (visible in the app). */
export const outboxOnly: MailTransport = { name: 'outbox', async send() {} };

export function transportFromEnv(): MailTransport {
  const { GRAPH_TENANT_ID, GRAPH_CLIENT_ID, GRAPH_CLIENT_SECRET, GRAPH_SENDER } = env();
  if (GRAPH_TENANT_ID && GRAPH_CLIENT_ID && GRAPH_CLIENT_SECRET && GRAPH_SENDER) {
    return graphTransport({ tenantId: GRAPH_TENANT_ID, clientId: GRAPH_CLIENT_ID, clientSecret: GRAPH_CLIENT_SECRET, sender: GRAPH_SENDER });
  }
  return outboxOnly;
}

// ---------- notification events ----------
function notify(db: DB, n: { user_id: number; kind: string; dedupe: string; subject: string; body: string; task_instance_id?: number; action_id?: number; evidence_id?: number }) {
  const r = db.prepare(`INSERT OR IGNORE INTO notification(user_id, kind, task_instance_id, action_id, evidence_id, dedupe_key, subject, body, created_on)
     VALUES (?,?,?,?,?,?,?,?,?)`).run(n.user_id, n.kind, n.task_instance_id ?? null, n.action_id ?? null, n.evidence_id ?? null, `${n.user_id}:${n.dedupe}`, n.subject, n.body, new Date().toISOString());
  return Number(r.changes);
}

export function notifyHSEQ(db: DB, kind: string, dedupe: string, subject: string, body: string) {
  const ids = db.prepare("SELECT DISTINCT user_id FROM site_role WHERE role_code = 'HSEQ_MANAGER'").all() as { user_id: number }[];
  for (const { user_id } of ids) notify(db, { user_id, kind, dedupe, subject, body });
}

function siteLeads(db: DB, site: string): number[] {
  return (db.prepare("SELECT DISTINCT user_id FROM site_role WHERE site_id = ? AND role_code IN ('SITE_LEAD','PROD_SUPERVISOR')").all(site) as { user_id: number }[]).map((r) => r.user_id);
}

/** Daily scan: window opens, due soon, overdue, escalations, actions due, certificates expiring (60/30 days). */
export function scanNotifications(db: DB, today = todayISO()) {
  let created = 0;
  const hseq = (db.prepare("SELECT DISTINCT user_id FROM site_role WHERE role_code = 'HSEQ_MANAGER'").all() as { user_id: number }[]).map((r) => r.user_id);
  for (const i of listInstances(db, null, { to: addDays(today, 60) }, today)) {
    const who = i.assigned_to;
    const label = `${i.template_id} ${i.title} – ${i.site_id} (due ${i.due_date})`;
    if (who && i.window_open_date <= today && i.window_open_date >= addDays(today, -7) && ['Open', 'Due soon'].includes(i.status))
      created += notify(db, { user_id: who, kind: 'window_open', dedupe: `open:${i.id}`, subject: `Task open: ${label}`, body: i.legal_ref, task_instance_id: i.id });
    if (who && i.status === 'Due soon') created += notify(db, { user_id: who, kind: 'due_soon', dedupe: `soon:${i.id}`, subject: `Due soon: ${label}`, body: i.evidence_required, task_instance_id: i.id });
    if (i.status === 'Overdue') {
      if (who) created += notify(db, { user_id: who, kind: 'overdue', dedupe: `overdue:${i.id}`, subject: `OVERDUE: ${label}`, body: i.legal_ref, task_instance_id: i.id });
      if (i.escalated)
        for (const h of hseq) created += notify(db, { user_id: h, kind: 'escalation', dedupe: `esc:${i.id}`, subject: `Escalation – statutory task ${diffDays(today, i.due_date)} days overdue: ${label}`, body: i.legal_ref, task_instance_id: i.id });
    }
  }
  const actions = db.prepare("SELECT * FROM action WHERE status IN ('To do','In progress') AND due_date <= ?").all(addDays(today, 3)) as any[];
  for (const a of actions) {
    const overdue = a.due_date < today;
    created += notify(db, { user_id: a.assignee, kind: 'action_due', dedupe: `action:${a.id}:${overdue ? 'overdue' : 'soon'}`, subject: `${overdue ? 'Action OVERDUE' : 'Action due'}: ${a.title} (${a.priority}, ${a.site_id}, due ${a.due_date})`, body: a.description ?? '', action_id: a.id });
  }
  const certs = db.prepare(`SELECT e.*, i.site_id, t.title FROM evidence e JOIN task_instance i ON i.id = e.task_instance_id JOIN task_template t ON t.id = i.template_id
     WHERE e.type = 'certificate' AND e.superseded = 0 AND e.expires_on IS NOT NULL AND e.expires_on <= ?`).all(addDays(today, 60)) as any[];
  for (const e of certs) {
    const days = diffDays(e.expires_on, today);
    const band = days < 0 ? 'expired' : days <= 30 ? '30' : '60';
    for (const u of new Set([e.uploaded_by, ...siteLeads(db, e.site_id)]))
      created += notify(db, { user_id: u, kind: 'evidence_expiring', dedupe: `cert:${e.id}:${band}`, subject: `Certificate ${band === 'expired' ? 'EXPIRED' : `expires in ${days} days`}: ${e.file_name} (${e.title}, ${e.site_id})`, body: `Expiry ${e.expires_on}`, evidence_id: e.id });
  }
  return created;
}

// ---------- delivery: daily digest per user, weekly summary to HSEQ, quiet hours by site time zone ----------
export function localHour(tz: string, now: Date) {
  return Number(new Intl.DateTimeFormat('en-GB', { hour: '2-digit', hour12: false, timeZone: tz }).format(now));
}
function localDate(tz: string, now: Date) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: tz }).format(now);
}

function userTz(db: DB, userId: number) {
  const r = db.prepare("SELECT s.timezone FROM site_role r JOIN site s ON s.id = r.site_id WHERE r.user_id = ? ORDER BY r.site_id LIMIT 1").get(userId) as { timezone: string } | undefined;
  return r?.timezone ?? env().DEFAULT_TZ ?? 'Australia/Brisbane';
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

export async function sendDigests(db: DB, transport: MailTransport, opts: { now?: Date; force?: boolean; digestHour?: number } = {}) {
  const now = opts.now ?? new Date();
  const hour = opts.digestHour ?? 7;
  const users = db.prepare('SELECT DISTINCT u.id, u.email, u.name FROM notification n JOIN app_user u ON u.id = n.user_id WHERE n.sent_on IS NULL').all() as any[];
  let sent = 0;
  for (const u of users) {
    const tz = userTz(db, u.id);
    if (!opts.force && localHour(tz, now) !== hour) continue; // quiet hours: one digest at 07:00 local
    const items = db.prepare('SELECT * FROM notification WHERE user_id = ? AND sent_on IS NULL ORDER BY kind, id').all(u.id) as any[];
    const order = ['escalation', 'overdue', 'action_due', 'evidence_expiring', 'due_soon', 'window_open', 'verify_flag', 'weekly_summary'];
    items.sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind));
    const html = `<p>Hi ${esc(u.name)}, here is your compliance digest for ${localDate(tz, now)}.</p><ul>${items.map((i) => `<li><b>${esc(i.kind.replace('_', ' '))}</b>: ${esc(i.subject)}</li>`).join('')}</ul><p>Open the Aletek Compliance app to action these.</p>`;
    const subject = `Aletek compliance digest – ${items.length} item(s)`;
    let status = 'sent';
    let error: string | null = null;
    try { await transport.send(u.email, subject, html); } catch (e: any) { status = 'failed'; error = String(e?.message ?? e); }
    db.prepare('INSERT INTO outbox(to_email, subject, html, transport, status, error, created_on) VALUES (?,?,?,?,?,?,?)').run(u.email, subject, html, transport.name, status, error, now.toISOString());
    if (status === 'sent') {
      db.prepare(`UPDATE notification SET sent_on = ?, channel = ? WHERE user_id = ? AND sent_on IS NULL`).run(now.toISOString(), transport.name === 'graph' ? 'email' : 'in_app+outbox', u.id);
      sent++;
    }
  }
  return sent;
}

export function weeklySummary(db: DB, today = todayISO()) {
  const all = listInstances(db, null, {}, today);
  const overdue = all.filter((i) => i.status === 'Overdue');
  const verify = (db.prepare('SELECT COUNT(*) AS n FROM task_template WHERE verify_flag = 1').get() as { n: number }).n;
  const facts = (db.prepare("SELECT COUNT(*) AS n FROM site_setting WHERE value IS NULL OR TRIM(value) = ''").get() as { n: number }).n;
  const pending = all.filter((i) => i.state === 'Pending configuration').length;
  const openActions = (db.prepare("SELECT COUNT(*) AS n FROM action WHERE status <> 'Verified'").get() as { n: number }).n;
  const bySite = new Map<string, number>();
  for (const i of overdue) bySite.set(i.site_id, (bySite.get(i.site_id) ?? 0) + 1);
  const body = `Overdue tasks: ${overdue.length} (${[...bySite].map(([s, n]) => `${s} ${n}`).join(', ') || 'none'}); open actions: ${openActions}; unverified legal references: ${verify}; site facts unanswered: ${facts} (${pending} tasks pending configuration).`;
  notifyHSEQ(db, 'weekly_summary', `weekly:${isoWeek(today)}`, `Weekly compliance summary ${isoWeek(today)}`, body);
  return body;
}
