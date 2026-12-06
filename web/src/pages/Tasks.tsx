import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api, openFile, post, upload } from '../api';
import { useApp } from '../main';
import { preparePhoto } from '../photo';
import { Drawer, FLAG_FREQS, FactBadge, Juris, SHOW_SITE_FACTS, Prio, Status, Verify, freqText, qs, today, useLoad, useRun } from '../ui';

const STATUSES = ['Pending configuration', 'Overdue', 'Due soon', 'Open', 'In progress', 'Awaiting evidence', 'Awaiting approval', 'Not started', 'Done', 'Not applicable'];

export function Tasks() {
  const { site, module } = useApp();
  const [params, setParams] = useSearchParams();
  const [status, setStatus] = useState(params.get('status') ?? '');
  const [freq, setFreq] = useState('');
  const [q, setQ] = useState('');
  const [mine, setMine] = useState(false);
  const [range, setRange] = useState('90');
  const to = range ? new Date(Date.now() + Number(range) * 86400000).toISOString().slice(0, 10) : '';
  const [rows, reload, err] = useLoad<any[]>(() => api(`/api/tasks?${qs({ site, module, status, frequency: freq, q, to, mine: mine ? 1 : '' })}`), [site, module, status, freq, q, to, mine]);
  const open = params.get('id');
  return (
    <main>
      <h1>Tasks</h1>
      <div className="row">
        <div><label>Status</label><select value={status} onChange={(e) => setStatus(e.target.value)}><option value="">Any</option>{STATUSES.map((s) => <option key={s}>{s}</option>)}</select></div>
        <div><label>Frequency</label><select value={freq} onChange={(e) => setFreq(e.target.value)}><option value="">Any</option>{[...FLAG_FREQS, 'EVENT'].map((f) => <option key={f}>{f}</option>)}</select></div>
        <div><label>Due within</label><select value={range} onChange={(e) => setRange(e.target.value)}><option value="30">30 days</option><option value="90">90 days</option><option value="365">12 months</option><option value="">Any time</option></select></div>
        <div className="grow"><label>Search</label><input style={{ width: '100%' }} placeholder="Task ID or title" value={q} onChange={(e) => setQ(e.target.value)} /></div>
        <label style={{ display: 'flex', gap: 6, alignItems: 'center' }}><input type="checkbox" checked={mine} onChange={(e) => setMine(e.target.checked)} /> Assigned to me</label>
        <RaiseEvent onDone={reload} />
      </div>
      {err && <div className="err">{err}</div>}
      <p className="muted small">{rows ? `${rows.length} task(s)` : 'Loading…'}</p>
      <div className="wrap"><table className="t">
        <thead><tr><th>Due</th><th>Site</th><th>Task</th><th className="hide-sm">Freq</th><th className="hide-sm">Assigned</th><th>Status</th></tr></thead>
        <tbody>{(rows ?? []).slice(0, 500).map((r) => (
          <tr key={r.id} className="click" onClick={() => setParams({ id: String(r.id) })}>
            <td style={{ whiteSpace: 'nowrap' }}>{r.due_date}</td>
            <td>{r.site_id}</td>
            <td><span className="muted small">{r.template_id}</span> {r.title} {r.verify_flag ? <Verify note={r.verify_note} /> : null} {r.missing_facts?.length ? <FactBadge keys={r.missing_facts} site={r.site_id} /> : null} {r.statutory ? <span className="badge statutory" title="Statutory: due date locked">Statutory</span> : null}</td>
            <td className="hide-sm">{r.frequency_code}</td>
            <td className="hide-sm small">{r.assignee_name}</td>
            <td><Status s={r.status} />{r.escalated && <span className="badge p-Critical" style={{ marginLeft: 4 }}>Escalated</span>}</td>
          </tr>
        ))}</tbody>
      </table></div>
      {rows && rows.length > 500 && <p className="muted small">Showing first 500 – narrow the filters.</p>}
      {open && <TaskDrawer id={Number(open)} onClose={() => { setParams({}); reload(); }} />}
    </main>
  );
}

function RaiseEvent({ onDone }: { onDone: () => void }) {
  const { sites } = useApp();
  const [show, setShow] = useState(false);
  const [templates] = useLoad<any[]>(() => (show ? api('/api/templates').then((t) => t.filter((x: any) => x.frequency_code === 'EVENT')) : Promise.resolve([])), [show]);
  const [f, setF] = useState({ template_id: '', site_id: '', due_date: '', event_ref: '', notes: '' });
  const [run, msg] = useRun();
  if (!show) return <button onClick={() => setShow(true)}>Raise event task</button>;
  return (
    <Drawer onClose={() => setShow(false)}>
      <h2>Raise event-driven task</h2>
      <p className="muted small">Critical defect notice, hot work permit, notifiable incident, supplementary statement…</p>
      <label>Task</label><select value={f.template_id} onChange={(e) => setF({ ...f, template_id: e.target.value })}><option value="" />{(templates ?? []).map((t) => <option key={t.id} value={t.id}>{t.id} {t.title}</option>)}</select>
      <label>Site</label><select value={f.site_id} onChange={(e) => setF({ ...f, site_id: e.target.value })}><option value="" />{sites.map((s) => <option key={s.id}>{s.id}</option>)}</select>
      <label>Due date</label><input type="date" value={f.due_date} onChange={(e) => setF({ ...f, due_date: e.target.value })} />
      <label>Reference (notice no., permit no.)</label><input value={f.event_ref} onChange={(e) => setF({ ...f, event_ref: e.target.value })} />
      <label>Notes</label><textarea value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} />
      {msg}
      <p><button className="primary" onClick={() => run(async () => { await post('/api/events', f); setShow(false); onDone(); })}>Create</button></p>
    </Drawer>
  );
}

export function TaskDrawer({ id, onClose }: { id: number; onClose: () => void }) {
  const { me } = useApp();
  const [t, reload, err] = useLoad<any>(() => api(`/api/tasks/${id}`), [id]);
  const [run, msg] = useRun();
  const [evType, setEvType] = useState('photo');
  const [expires, setExpires] = useState('');
  const [serial, setSerial] = useState('');
  const [over, setOver] = useState(false);
  const [result, setResult] = useState('Pass');
  const [notes, setNotes] = useState('');
  const [completedOn, setCompletedOn] = useState(today());
  const [newDue, setNewDue] = useState('');
  const [reason, setReason] = useState('');
  if (err) return <Drawer onClose={onClose}><div className="err">{err}</div></Drawer>;
  if (!t) return <Drawer onClose={onClose}>Loading…</Drawer>;
  const closed = ['Done', 'Not applicable', 'Superseded'].includes(t.state);
  const pending = t.state === 'Pending configuration';
  const send = (files: FileList | null) => files && run(async () => {
    for (const f of Array.from(files)) await upload(`/api/tasks/${id}/evidence`, evType === 'photo' ? await preparePhoto(f) : f, { type: evType, expires_on: expires, serial_or_asset_ref: serial });
    reload();
  }, 'Uploaded');
  return (
    <Drawer onClose={onClose}>
      <p className="muted small">{t.template_id} · {t.category}</p>
      <h2 style={{ marginTop: 0 }}>{t.title}</h2>
      <p><Status s={t.status} /> <Juris j={t.jurisdiction} /> {t.verify_flag ? <Verify note={t.verify_note} /> : null} {t.statutory ? <span className="badge statutory">Statutory – due date locked</span> : null}</p>
      {t.verify_flag ? <div className="warn">Legal reference not yet verified: {t.verify_note}</div> : null}
      {pending && <div className="warn"><b>Pending configuration.</b> {SHOW_SITE_FACTS ? <>This task waits on site facts: <FactBadge keys={t.missing_facts} site={t.site_id} />. It doesn't count in compliance % until the HSEQ Manager answers them on the Site facts screen, or marks the task N/A.</> : <>This task depends on site details that haven't been set. It doesn't count in compliance %. Mark it N/A if it doesn't apply to this site.</>}</div>}
      {t.guidance && <div className="small muted" style={{ margin: '6px 0' }}><b>Compliance note:</b> {t.guidance}</div>}
      <dl className="kv">
        <dt>Site</dt><dd>{t.site_id} – {t.site_name}</dd>
        <dt>Period</dt><dd>{t.period_label}</dd>
        <dt>Window opens</dt><dd>{t.window_open_date}</dd>
        <dt>Due</dt><dd><b>{t.due_date}</b>{t.due_changed_reason && <span className="muted small"> (moved: {t.due_changed_reason})</span>}</dd>
        <dt>Frequency</dt><dd>{t.frequency_code}{t.frequency_code !== t.base_frequency || JSON.parse(t.additional_intervals || '[]').length || t.frequency_from_site_setting ? <span className="muted small"> (this series; task runs {freqText(t)})</span> : null} {t.anchor === 'service' ? '(rolls from last service)' : t.anchor === 'fixed' ? '(fixed statutory date)' : ''}</dd>
        <dt>Legal / standard</dt><dd>{t.legal_ref}</dd>
        <dt>Role</dt><dd>{t.role_code} · {t.assignee_name ?? 'unassigned'}</dd>
        <dt>Evidence needed</dt><dd>{t.evidence_required} (min {t.evidence_min_files}{t.certificate_required ? ', certificate with expiry' : ''})</dd>
        {t.event_ref && <><dt>Event ref</dt><dd>{t.event_ref}</dd></>}
        {t.completed_on && <><dt>Completed</dt><dd>{t.completed_on} · {t.result}</dd></>}
        {t.na_reason && <><dt>N/A reason</dt><dd>{t.na_reason}</dd></>}
        {t.notes && <><dt>Notes</dt><dd style={{ whiteSpace: 'pre-wrap' }}>{t.notes}</dd></>}
      </dl>
      {msg}

      <h2>Evidence</h2>
      {t.evidence.filter((e: any) => !e.superseded).map((e: any) => (
        <div key={e.id} className="row small" style={{ padding: '4px 0', borderBottom: '1px solid var(--line)' }}>
          <a href="#" onClick={(ev) => { ev.preventDefault(); openFile(`/api/evidence/${e.id}/file`); }}>{e.file_name}</a>
          <span className="badge s-Open">{e.type}</span>{e.expires_on && <span>expires {e.expires_on}</span>}{e.serial_or_asset_ref && <span>#{e.serial_or_asset_ref}</span>}
          <span className="muted">{e.uploaded_by_name} · {e.uploaded_on.slice(0, 10)}{e.locked ? ' · 🔒' : ''}</span>
          {!e.locked && <button onClick={() => run(async () => { await api(`/api/evidence/${e.id}`, { method: 'DELETE' }); reload(); })}>Withdraw</button>}
        </div>
      ))}
      {!t.evidence.length && <p className="muted small">No evidence yet.</p>}
      {t.evidence_problems.length > 0 && !closed && !pending && <div className="warn">{t.evidence_problems.join(' · ')}</div>}
      {!closed && !pending && t.state !== 'Awaiting approval' && (
        <>
          <div className="row">
            <div><label>Type</label><select value={evType} onChange={(e) => setEvType(e.target.value)}>{['photo', 'report', 'certificate', 'record'].map((x) => <option key={x}>{x}</option>)}</select></div>
            {evType === 'certificate' && <div><label>Expires on *</label><input type="date" value={expires} onChange={(e) => setExpires(e.target.value)} /></div>}
            <div><label>Asset / serial</label><input value={serial} onChange={(e) => setSerial(e.target.value)} size={10} /></div>
          </div>
          <div className={`drop ${over ? 'over' : ''}`} style={{ marginTop: 8 }} onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={(e) => { e.preventDefault(); setOver(false); send(e.dataTransfer.files); }}>
            Drop files here (max 50 MB) or{' '}
            <label style={{ display: 'inline', color: 'var(--navy)', cursor: 'pointer', textDecoration: 'underline' }}>browse<input type="file" multiple hidden onChange={(e) => send(e.target.files)} /></label>{' · '}
            <label style={{ display: 'inline', color: 'var(--navy)', cursor: 'pointer', textDecoration: 'underline' }}>take photo<input type="file" accept="image/*" capture="environment" hidden onChange={(e) => send(e.target.files)} /></label>
          </div>
        </>
      )}

      {!closed && !pending && t.state !== 'Awaiting approval' && (
        <>
          <h2>Complete</h2>
          <div className="row">
            <div><label>Result</label><select value={result} onChange={(e) => setResult(e.target.value)}><option>Pass</option><option>Fail</option><option>N/A</option></select></div>
            <div><label>Completed on</label><input type="date" value={completedOn} max={today()} onChange={(e) => setCompletedOn(e.target.value)} /></div>
          </div>
          <label>Notes {result === 'Fail' && '(becomes the action description)'}</label><textarea value={notes} onChange={(e) => setNotes(e.target.value)} />
          {result === 'Fail' && <p className="small muted">A failed result raises an Action automatically.</p>}
          <div className="row" style={{ marginTop: 8 }}>
            {t.state === 'Planned' && <button onClick={() => run(async () => { await post(`/api/tasks/${id}/start`); reload(); })}>Start</button>}
            <button className="primary" onClick={() => run(async () => { const r = await post(`/api/tasks/${id}/complete`, { result, notes, completed_on: completedOn }); reload(); if (r.actionId) alert(`Action #${r.actionId} raised`); }, t.requires_approval ? 'Submitted for HSEQ approval' : 'Done')}>
              {t.requires_approval ? 'Submit for approval' : 'Mark done'}
            </button>
          </div>
        </>
      )}
      {t.state === 'Awaiting approval' && me.hseq && (
        <div className="row" style={{ marginTop: 10 }}>
          <button className="primary" onClick={() => run(async () => { await post(`/api/tasks/${id}/approve`); reload(); }, 'Approved')}>Approve (HSEQ)</button>
          <button onClick={() => { const r = prompt('Reason for returning'); if (r) run(async () => { await post(`/api/tasks/${id}/reject`, { reason: r }); reload(); }); }}>Return</button>
        </div>
      )}

      {!closed && (
        <>
          <h2>Due date</h2>
          <div className="row">
            <div><label>New due date</label><input type="date" value={newDue} onChange={(e) => setNewDue(e.target.value)} /></div>
            <div className="grow"><label>Reason {t.statutory ? '(required – statutory)' : '(optional)'}</label><input style={{ width: '100%' }} value={reason} onChange={(e) => setReason(e.target.value)} /></div>
            <button disabled={!newDue} onClick={() => run(async () => { await post(`/api/tasks/${id}/due-date`, { due_date: newDue, reason }); reload(); }, 'Due date changed')}>Move</button>
          </div>
          {me.hseq && <p><button className="danger" onClick={() => { const r = prompt('Reason this task is not applicable'); if (r) run(async () => { await post(`/api/tasks/${id}/not-applicable`, { reason: r }); reload(); }); }}>Mark not applicable (HSEQ)</button></p>}
        </>
      )}

      {t.actions.length > 0 && <><h2>Actions</h2>{t.actions.map((a: any) => <p key={a.id}><Prio p={a.priority} /> #{a.id} {a.title} – <Status s={a.status} /></p>)}</>}
      <h2>History</h2>
      {t.audit.map((a: any) => <div key={a.id} className="small muted">{a.timestamp.slice(0, 16).replace('T', ' ')} · {a.user_name ?? 'system'} · {a.change}</div>)}
    </Drawer>
  );
}
