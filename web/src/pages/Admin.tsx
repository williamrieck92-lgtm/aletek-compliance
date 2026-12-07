import { useState } from 'react';
import { api, download, LOCAL, post } from '../api';
import { useApp } from '../main';
import { qs, useLoad, useRun } from '../ui';

export function Admin() {
  const { me, site, module } = useApp();
  const [tab, setTab] = useState(me.hseq ? 'exports' : 'audit');
  return (
    <main>
      <h1>Admin</h1>
      <div className="row" style={{ marginBottom: 12 }}>
        {me.hseq && (LOCAL ? ['exports', 'notifications', 'clean up'] : ['exports', 'notifications', 'users', 'clean up']).map((t) => <button key={t} className={tab === t ? 'primary' : ''} onClick={() => setTab(t)}>{t[0].toUpperCase() + t.slice(1)}</button>)}
        <button className={tab === 'audit' ? 'primary' : ''} onClick={() => setTab('audit')}>Audit log</button>
      </div>
      {tab === 'exports' && <Exports site={site} module={module} />}
      {tab === 'notifications' && <Notifications />}
      {tab === 'users' && <Users />}
      {tab === 'audit' && <AuditLog />}
      {tab === 'clean up' && <CleanUp />}
    </main>
  );
}

function Exports({ site, module }: { site: string; module: string }) {
  const [run, msg] = useRun();
  const [year, setYear] = useState(new Date().getFullYear());
  return (
    <div className="card">
      <b>Excel workbook</b>
      <p className="muted small">Task library, task instances, action register, annual schedule grid and evidence index – filtered by the site/module selected at the top ({site || 'all sites'}, {module || 'Fire + HSE'}).</p>
      <div className="row"><div><label>Grid year</label><input type="number" value={year} onChange={(e) => setYear(Number(e.target.value))} /></div>
        <button className="primary" onClick={() => run(() => download(`/api/export.xlsx?${qs({ site, module, year })}`), 'Downloaded')}>Download .xlsx</button></div>
      <p className="muted small">{LOCAL ? 'Inspection reports are on each inspection (View / print report, then Print → Save to PDF or share).' : 'PDF reports are on each inspection. SharePoint export (Compliance Records folder via Graph) is not enabled in this build.'}</p>
      {msg}
    </div>
  );
}

function Notifications() {
  const [run, msg] = useRun();
  const [out, reload] = useLoad<any[]>(() => (LOCAL ? Promise.resolve([]) : api('/api/outbox')), []);
  const [mine, reloadMine] = useLoad<any[]>(() => api('/api/notifications'), []);
  return (
    <>
      <div className="card">
        <b>Run notification jobs now</b>
        <p className="muted small">{LOCAL ? 'Runs each day when you open the app. Reminders stay in the app on this device (no email).' : 'Normally nightly (scan) and hourly (digest at 07:00 local time per user). Running here forces digests out immediately.'}</p>
        <button className="primary" onClick={() => run(async () => { const r = await post('/api/jobs/run', { weekly: true }); reload(); reloadMine(); return r; }, 'Jobs run')}>Scan + send digests</button>
        {msg}
      </div>
      <h2>My notifications</h2>
      <div className="wrap"><table className="t"><tbody>{(mine ?? []).slice(0, 50).map((n) => <tr key={n.id}><td className="small">{n.created_on.slice(0, 10)}</td><td><span className="badge s-Open">{n.kind}</span></td><td className="small">{n.subject}</td><td className="small muted">{n.sent_on ? 'sent' : 'pending'}</td></tr>)}</tbody></table></div>
      {!LOCAL && <h2>Email outbox</h2>}
      {!LOCAL && <div className="wrap"><table className="t"><thead><tr><th>When</th><th>To</th><th>Subject</th><th>Transport</th><th>Status</th></tr></thead>
        <tbody>{(out ?? []).map((o) => <tr key={o.id}><td className="small">{o.created_on.slice(0, 16)}</td><td className="small">{o.to_email}</td><td className="small">{o.subject}</td><td>{o.transport}</td><td>{o.status}{o.error ? `: ${o.error}` : ''}</td></tr>)}</tbody></table></div>}
    </>
  );
}

function Users() {
  const [users, reload] = useLoad<any[]>(() => api('/api/users'), []);
  const [f, setF] = useState({ name: '', email: '', site_id: '', role_code: 'SITE_LEAD', is_guest: false });
  const [run, msg] = useRun();
  return (
    <>
      <div className="card">
        <b>Add user</b>
        <div className="row">
          <input placeholder="Name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
          <input placeholder="Email (Entra UPN)" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} />
          <input placeholder="Site ID or *" size={5} value={f.site_id} onChange={(e) => setF({ ...f, site_id: e.target.value.toUpperCase() })} />
          <input placeholder="Role" value={f.role_code} onChange={(e) => setF({ ...f, role_code: e.target.value.toUpperCase() })} />
          <label style={{ display: 'flex', gap: 4, alignItems: 'center', margin: 0 }}><input type="checkbox" checked={f.is_guest} onChange={(e) => setF({ ...f, is_guest: e.target.checked })} /> guest</label>
          <button className="primary" onClick={() => run(async () => { await post('/api/users', { name: f.name, email: f.email, is_guest: f.is_guest, roles: f.site_id ? [{ site_id: f.site_id, role_code: f.role_code }] : [] }); reload(); }, 'Added')}>Add</button>
        </div>
        {msg}
      </div>
      <div className="wrap" style={{ marginTop: 10 }}><table className="t"><thead><tr><th>Name</th><th>Email</th><th>Roles (per site)</th></tr></thead>
        <tbody>{(users ?? []).map((u) => <tr key={u.id}><td>{u.name}{u.is_guest ? ' (guest)' : ''}</td><td className="small">{u.email}</td><td className="small">{u.roles.map((r: any) => `${r.role_code}@${r.site_id}`).join(', ')}</td></tr>)}</tbody></table></div>
    </>
  );
}

function AuditLog() {
  const [entity, setEntity] = useState('');
  const [rows, , err] = useLoad<any[]>(() => api(`/api/audit-log?${qs({ entity })}`), [entity]);
  return (
    <>
      <div className="row"><div><label>Entity</label><select value={entity} onChange={(e) => setEntity(e.target.value)}><option value="">All</option>{['task_instance', 'task_template', 'action', 'evidence', 'inspection', 'inspection_question', 'site', 'site_role', 'user', 'task_baseline'].map((e) => <option key={e}>{e}</option>)}</select></div></div>
      {err && <div className="err">{err}</div>}
      <p className="muted small">Append-only – the database rejects edits and deletes. Latest 500 shown.</p>
      <div className="wrap"><table className="t"><thead><tr><th>When (UTC)</th><th>User</th><th>Entity</th><th>Change</th></tr></thead>
        <tbody>{(rows ?? []).map((r) => <tr key={r.id}><td className="small" style={{ whiteSpace: 'nowrap' }}>{r.timestamp.slice(0, 19).replace('T', ' ')}</td><td className="small">{r.user_name ?? 'system'}</td><td className="small">{r.entity} {r.entity_id}</td><td className="small" style={{ wordBreak: 'break-word' }}>{r.change}</td></tr>)}</tbody></table></div>
    </>
  );
}

function CleanUp() {
  const [run, msg] = useRun();
  const [word, setWord] = useState('');
  const [done, setDone] = useState('');
  return (
    <div className="card">
      <b>Clear the task list</b>
      <p className="muted small">Deletes every task (done, in progress and planned), the photos and files attached to them, and their reminders, then builds a fresh 12 months from today. Sites, the task library, site details, inspections and actions are kept. Use this to wipe test entries before you start for real.</p>
      <p className="muted small"><b>Make a backup first</b> (Backup page). With cloud sync on, the change goes to your other devices too.</p>
      <div className="row">
        <div><label>Type CLEAR to confirm</label><input value={word} onChange={(e) => setWord(e.target.value)} autoCapitalize="characters" /></div>
        <button className="danger" disabled={word.trim().toUpperCase() !== 'CLEAR'} onClick={() => run(async () => {
          const r = await post<{ tasks: number; files: number; created: number }>('/api/tasks/clear');
          setWord('');
          setDone(`Cleared ${r.tasks} tasks and ${r.files} files. ${r.created} new tasks scheduled from today.`);
        })}>Clear task list</button>
      </div>
      {msg}
      {done && <div className="ok">{done}</div>}
      <p className="muted small" style={{ marginTop: 12 }}>To delete a test inspection, open it (Inspections → History) and press <b>Delete inspection</b>.</p>
    </div>
  );
}
