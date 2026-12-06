import { useState } from 'react';
import { api, openFile, patch, post, upload } from '../api';
import { useApp } from '../main';
import { Drawer, Prio, Status, qs, useLoad, useRun } from '../ui';

export function Actions() {
  const { site, sites } = useApp();
  const [status, setStatus] = useState('');
  const [prio, setPrio] = useState('');
  const [openOnly, setOpenOnly] = useState(true);
  const [rows, reload, err] = useLoad<any[]>(() => api(`/api/actions?${qs({ site, status, priority: prio, open: openOnly ? 1 : '' })}`), [site, status, prio, openOnly]);
  const [sel, setSel] = useState<number | null>(null);
  const [newA, setNewA] = useState(false);
  const today = new Date().toISOString().slice(0, 10);
  return (
    <main>
      <h1>Action register</h1>
      <div className="row">
        <div><label>Status</label><select value={status} onChange={(e) => setStatus(e.target.value)}><option value="">Any</option>{['To do', 'In progress', 'Done', 'Verified'].map((s) => <option key={s}>{s}</option>)}</select></div>
        <div><label>Priority</label><select value={prio} onChange={(e) => setPrio(e.target.value)}><option value="">Any</option>{['Critical', 'High', 'Medium', 'Low'].map((s) => <option key={s}>{s}</option>)}</select></div>
        <label style={{ display: 'flex', gap: 6, alignItems: 'center' }}><input type="checkbox" checked={openOnly} onChange={(e) => setOpenOnly(e.target.checked)} /> Open only (not verified)</label>
        <button onClick={() => setNewA(true)}>Raise action</button>
      </div>
      {err && <div className="err">{err}</div>}
      <div className="wrap" style={{ marginTop: 10 }}><table className="t">
        <thead><tr><th>#</th><th>Site</th><th>Action</th><th>Priority</th><th>Status</th><th className="hide-sm">Owner</th><th>Due</th><th className="hide-sm">Source</th></tr></thead>
        <tbody>{(rows ?? []).map((a) => (
          <tr key={a.id} className="click" onClick={() => setSel(a.id)}>
            <td>{a.id}</td><td>{a.site_id}</td><td>{a.title} {a.repeat_of_action_id ? <span className="badge repeat">Repeat</span> : null}</td><td><Prio p={a.priority} /></td><td><Status s={a.status} /></td>
            <td className="hide-sm small">{a.assignee_name}</td><td style={{ color: a.due_date < today && a.status !== 'Verified' ? 'var(--red)' : undefined, whiteSpace: 'nowrap' }}>{a.due_date}</td>
            <td className="hide-sm small muted">{a.source} {a.source_ref}</td>
          </tr>
        ))}</tbody>
      </table></div>
      {sel && <ActionDrawer id={sel} onClose={() => { setSel(null); reload(); }} />}
      {newA && <NewAction sites={sites} onClose={() => { setNewA(false); reload(); }} />}
    </main>
  );
}

function NewAction({ sites, onClose }: { sites: any[]; onClose: () => void }) {
  const [users] = useLoad<any[]>(() => api('/api/users'), []);
  const [f, setF] = useState<any>({ site_id: '', title: '', description: '', priority: 'Medium', assignee: '', due_date: '', source: 'incident', source_ref: '' });
  const [run, msg] = useRun();
  return (
    <Drawer onClose={onClose}>
      <h2>Raise action</h2>
      <label>Site</label><select value={f.site_id} onChange={(e) => setF({ ...f, site_id: e.target.value })}><option value="" />{sites.map((s) => <option key={s.id}>{s.id}</option>)}</select>
      <label>Title</label><input style={{ width: '100%' }} value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} />
      <label>Description</label><textarea value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} />
      <div className="row">
        <div><label>Priority</label><select value={f.priority} onChange={(e) => setF({ ...f, priority: e.target.value })}>{['Low', 'Medium', 'High', 'Critical'].map((p) => <option key={p}>{p}</option>)}</select></div>
        <div><label>Owner</label><select value={f.assignee} onChange={(e) => setF({ ...f, assignee: Number(e.target.value) })}><option value="" />{(users ?? []).map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</select></div>
        <div><label>Due (blank = SLA)</label><input type="date" value={f.due_date} onChange={(e) => setF({ ...f, due_date: e.target.value })} /></div>
      </div>
      <label>Source reference (incident no.)</label><input value={f.source_ref} onChange={(e) => setF({ ...f, source_ref: e.target.value })} />
      {msg}
      <p><button className="primary" onClick={() => run(async () => { await post('/api/actions', f); onClose(); })}>Create</button></p>
    </Drawer>
  );
}

function ActionDrawer({ id, onClose }: { id: number; onClose: () => void }) {
  const { me } = useApp();
  const [a, reload] = useLoad<any>(() => api(`/api/actions/${id}`), [id]);
  const [run, msg] = useRun();
  const [closure, setClosure] = useState('');
  const [rc, setRc] = useState('');
  if (!a) return <Drawer onClose={onClose}>Loading…</Drawer>;
  const set = (p: any, ok?: string) => run(async () => { await patch(`/api/actions/${id}`, p); reload(); }, ok);
  return (
    <Drawer onClose={onClose}>
      <p className="muted small">Action #{a.id} · {a.site_id} · {a.source} {a.source_ref}</p>
      <h2 style={{ marginTop: 0 }}>{a.title}</h2>
      <p><Prio p={a.priority} /> <Status s={a.status} /> {a.repeat_of_action_id ? <span className="badge repeat">Repeat of #{a.repeat_of_action_id}</span> : null}</p>
      <dl className="kv">
        <dt>Owner</dt><dd>{a.assignee_name}</dd><dt>Due</dt><dd>{a.due_date}</dd><dt>Raised</dt><dd>{a.created_on} by {a.created_by_name}</dd>
        {a.description && <><dt>Description</dt><dd>{a.description}</dd></>}
        <dt>Root cause</dt><dd>{a.root_cause ?? <span className="muted">not recorded</span>}</dd>
        <dt>Closure evidence</dt><dd>{a.closure_evidence ?? <span className="muted">none</span>}</dd>
        {a.verified_by_name && <><dt>Verified</dt><dd>{a.verified_by_name} {a.verified_on?.slice(0, 10)}</dd></>}
      </dl>
      {a.evidence.map((e: any) => <div key={e.id} className="small"><a href="#" onClick={(ev) => { ev.preventDefault(); openFile(`/api/evidence/${e.id}/file`); }}>{e.file_name}</a> · {e.uploaded_by_name}</div>)}
      {msg}
      {a.status !== 'Verified' && (
        <>
          <label>Root cause</label><textarea defaultValue={a.root_cause ?? ''} onChange={(e) => setRc(e.target.value)} />
          <label>Closure evidence (what was done)</label><textarea defaultValue={a.closure_evidence ?? ''} onChange={(e) => setClosure(e.target.value)} />
          <label>Attach photo / document</label>
          <input type="file" onChange={(e) => e.target.files?.[0] && run(async () => { await upload(`/api/actions/${id}/evidence`, e.target.files![0], { type: 'photo' }); reload(); })} />
          <div className="row" style={{ marginTop: 10 }}>
            {a.status === 'To do' && <button onClick={() => set({ status: 'In progress' })}>Start</button>}
            {['To do', 'In progress'].includes(a.status) && <button className="primary" onClick={() => set({ status: 'Done', closure_evidence: closure || a.closure_evidence, root_cause: rc || a.root_cause }, 'Marked done – awaiting independent verification')}>Mark done</button>}
            {a.status === 'Done' && <button className="primary" disabled={a.assignee === me.user.id} title={a.assignee === me.user.id ? 'Must be verified by someone other than the owner' : ''} onClick={() => set({ status: 'Verified' }, 'Verified and closed')}>Verify and close</button>}
            <button onClick={() => set({ root_cause: rc || a.root_cause, closure_evidence: closure || a.closure_evidence }, 'Saved')}>Save notes</button>
          </div>
        </>
      )}
    </Drawer>
  );
}
