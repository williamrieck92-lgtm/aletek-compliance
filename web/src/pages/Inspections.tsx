import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api, download, getFile, LOCAL, openFile, post, put, saveFile } from '../api';
import { useApp } from '../main';
import { Prio, Status, qs, useLoad, useRun } from '../ui';
import { PhotoStrip } from '../Photos';

export function Inspections() {
  const { site, sites } = useApp();
  const nav = useNavigate();
  const [rows, , err] = useLoad<any[]>(() => api(`/api/inspections?${qs({ site })}`), [site]);
  const [f, setF] = useState({ site_id: site, template: 'fire_audit', conducted_on: new Date().toISOString().slice(0, 10), personnel: '', location: '' });
  const [run, msg] = useRun();
  return (
    <main>
      <h1>Inspections and audits</h1>
      <div className="card">
        <b>Start a new inspection</b>
        <div className="row">
          <div><label>Site</label><select value={f.site_id} onChange={(e) => setF({ ...f, site_id: e.target.value })}><option value="" />{sites.map((s) => <option key={s.id} value={s.id}>{s.id} – {s.name}</option>)}</select></div>
          <div><label>Checklist</label><select value={f.template} onChange={(e) => setF({ ...f, template: e.target.value })}><option value="fire_audit">Building fire safety audit</option><option value="hse_audit">HSE compliance audit</option></select></div>
          <div><label>Conducted on</label><input type="date" value={f.conducted_on} onChange={(e) => setF({ ...f, conducted_on: e.target.value })} /></div>
          <div className="grow"><label>Personnel</label><input style={{ width: '100%' }} value={f.personnel} onChange={(e) => setF({ ...f, personnel: e.target.value })} /></div>
          <button className="primary" disabled={!f.site_id} onClick={() => run(async () => { const r = await post('/api/inspections', f); nav(`/inspections/${r.id}`); })}>Start</button>
        </div>
        {msg}
      </div>
      {err && <div className="err">{err}</div>}
      <h2>History</h2>
      <div className="wrap"><table className="t">
        <thead><tr><th>Doc no.</th><th>Site</th><th>Checklist</th><th>Date</th><th>Status</th><th>Score</th><th>Actions</th></tr></thead>
        <tbody>{(rows ?? []).map((r) => (
          <tr key={r.id} className="click" onClick={() => nav(`/inspections/${r.id}`)}>
            <td>{r.doc_no}</td><td>{r.site_id}</td><td>{r.template === 'fire_audit' ? 'Fire' : 'HSE'}</td><td>{r.conducted_on}</td><td><Status s={r.status === 'Complete' ? 'Done' : 'In progress'} /></td>
            <td>{r.score_total ? `${r.score_yes}/${r.score_total} (${r.score_pct}%)` : '–'}</td><td>{r.action_count}</td>
          </tr>
        ))}</tbody>
      </table></div>
    </main>
  );
}

export function InspectionRunner() {
  const { id } = useParams();
  const { me } = useApp();
  const [d, reload, err] = useLoad<any>(() => api(`/api/inspections/${id}`), [id]);
  const [run, msg] = useRun();
  const [rep, setRep] = useState('');
  const nav = useNavigate();
  if (err) return <main><div className="err">{err}</div></main>;
  if (!d) return <main>Loading…</main>;
  const locked = d.status === 'Complete';
  const o = d.score.overall;
  const sec = new Map(d.score.sections.map((s: any) => [s.id, s]));
  let last = '';
  return (
    <main style={{ maxWidth: 980 }}>
      <p><Link to="/inspections">← Inspections</Link></p>
      <h1>{d.title}</h1>
      <div className="cards">
        <div className="card kpi"><div className="v">{o.pct === null ? 'N/A' : `${o.pct}%`}</div><div className="l">Score {o.yes} / {o.total} (Yes ÷ Yes+No, N/A excluded)</div></div>
        <div className="card kpi"><div className="v" style={{ color: o.flagged ? 'var(--red)' : undefined }}>{o.flagged}</div><div className="l">Flagged (No)</div></div>
        <div className="card kpi"><div className="v">{d.actions.length}</div><div className="l">Actions</div></div>
        <div className="card kpi"><div className="v" style={{ color: o.yes_with_action ? '#9a6400' : undefined }}>{o.yes_with_action}</div><div className="l">Yes with action</div></div>
        <div className="card kpi"><div className="v">{o.unanswered}</div><div className="l">Unanswered</div></div>
      </div>
      <p className="small muted">{d.doc_no} · {d.site_name} · {d.conducted_on} · prepared by {d.prepared_by_name} · {d.status}</p>
      <div className="row">
        <button onClick={() => run(() => openFile(`/api/inspections/${id}/report.html`))}>View / print report</button>
        <button onClick={() => run(async () => { const f = await getFile(`/api/inspections/${id}/report.html`); await saveFile({ ...f, name: `${d.doc_no}.html` }); })}>Share report file</button>
        {!LOCAL && <button onClick={() => run(() => download(`/api/inspections/${id}/report.pdf`))}>Download PDF</button>}
        {me.hseq && <button className="danger" onClick={() => {
          if (!confirm(`Delete ${d.doc_no} for good?\n\nThis removes the inspection, its answers, the ${d.actions.length} action(s) raised from it and their photos. It can't be undone (except by restoring a backup). Use this for test or mistaken audits only.`)) return;
          run(async () => { await api(`/api/inspections/${id}`, { method: 'DELETE' }); nav('/inspections'); });
        }}>Delete inspection</button>}
      </div>
      {d.consistency.map((c: any) => <div key={c.code} className="warn">{c.code}: {c.message}</div>)}
      {msg}
      {d.questions.map((q: any) => {
        const head = q.section_id !== last;
        last = q.section_id;
        const s: any = sec.get(q.section_id);
        return (
          <div key={q.id}>
            {head && <div className="section-h"><span>{q.section_id}. {q.section_title}</span><span>{s.pct === null ? 'N/A' : `${s.yes}/${s.total} (${s.pct}%)`}</span></div>}
            <Question q={q} locked={locked} actions={d.actions.filter((a: any) => a.question_code === q.code)} onChange={reload} />
          </div>
        );
      })}
      {!locked && (
        <div className="card" style={{ marginTop: 16 }}>
          <b>Sign off</b>
          <label>On-site representative</label><input value={rep} onChange={(e) => setRep(e.target.value)} />
          <p><button className="primary" onClick={() => run(async () => { await post(`/api/inspections/${id}/complete`, { site_rep_name: rep }); reload(); }, 'Inspection completed and signed off')}>Complete and sign off as {me.user.name}</button></p>
        </div>
      )}
    </main>
  );
}

function Question({ q, locked, actions, onChange }: { q: any; locked: boolean; actions: any[]; onChange: () => void }) {
  const [run, msg] = useRun();
  const [comment, setComment] = useState(q.comment ?? '');
  const [addAct, setAddAct] = useState(false);
  const [a, setA] = useState({ title: '', priority: 'Medium', due_date: '' });
  const answer = (ans: string | null) => run(async () => { await put(`/api/questions/${q.id}`, { answer: ans, comment }); onChange(); });
  return (
    <div className="q">
      <div><b>{q.code}</b> {q.text} {!q.scored && <span className="muted small">(not scored)</span>}
        {q.answer === 'Yes' && actions.length > 0 && <span className="badge verify" style={{ marginLeft: 6 }}>Yes with action</span>}</div>
      {q.kind === 'question' ? (
        <div className="ans">
          {['Yes', 'No', 'N/A'].map((x) => <button key={x} disabled={locked} className={q.answer === x ? `sel-${x.replace('/', '')}` : ''} onClick={() => answer(x)}>{x}</button>)}
          {!locked && <input className="grow" placeholder="Comment" value={comment} onChange={(e) => setComment(e.target.value)} onBlur={() => comment !== (q.comment ?? '') && run(async () => { await put(`/api/questions/${q.id}`, { answer: q.answer, comment }); onChange(); })} />}
          {!locked && <button onClick={() => setAddAct(!addAct)}>+ Action</button>}
        </div>
      ) : <div className="small muted">{q.comment ?? 'Information'}</div>}
      {q.kind === 'question' && (q.photos.length > 0 || !locked) && <PhotoStrip photos={q.photos} uploadPath={`/api/questions/${q.id}/photos`} locked={locked} onChange={onChange} />}
      {!locked && q.answer === 'No' && q.photos.length === 0 && <div className="small" style={{ color: 'var(--amber)' }}>Add a photo of what was found.</div>}
      {locked && q.comment && <div className="small muted">{q.comment}</div>}
      {actions.map((x) => <div key={x.id} className="small" style={{ marginLeft: 12 }}><Prio p={x.priority} /> <Status s={x.status} /> {x.title} · due {x.due_date} · {x.assignee_name}{x.repeat_of_action_id ? <span className="badge repeat" style={{ marginLeft: 4 }}>Repeat finding</span> : null}</div>)}
      {addAct && (
        <div className="row" style={{ marginLeft: 12 }}>
          <input className="grow" placeholder="What needs doing" value={a.title} onChange={(e) => setA({ ...a, title: e.target.value })} />
          <select value={a.priority} onChange={(e) => setA({ ...a, priority: e.target.value })}>{['Low', 'Medium', 'High', 'Critical'].map((p) => <option key={p}>{p}</option>)}</select>
          <input type="date" value={a.due_date} onChange={(e) => setA({ ...a, due_date: e.target.value })} title="Leave blank for the priority SLA" />
          <button className="primary" onClick={() => run(async () => { await post(`/api/questions/${q.id}/actions`, a); setAddAct(false); onChange(); })}>Raise</button>
        </div>
      )}
      {msg}
    </div>
  );
}
