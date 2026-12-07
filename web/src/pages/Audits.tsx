// IMS internal audits to ALK-FRM-116 V3: list, new audit, and the audit itself (Parts A–H).
import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api, getFile, openFile, post, put, saveFile } from '../api';
import { useApp } from '../main';
import { today, useLoad, useRun } from '../ui';

const STANDARDS: [string, string][] = [['ISO 9001', 'ISO 9001:2026'], ['ISO 14001', 'ISO 14001:2026'], ['ISO 45001', 'ISO 45001:2018'], ['Legal', 'Legal and other requirements']];
const RATINGS = ['Conforms', 'OFI', 'Minor NC', 'Major NC'];
const STATUS_BADGE: Record<string, string> = { Planned: 'Not started', 'In progress': 'In progress', Reported: 'Awaiting approval', Closed: 'Done' };
const AuditStatus = ({ s }: { s: string }) => <span className={`badge s-${(STATUS_BADGE[s] ?? s).replace(/ /g, '-')}`}>{s}</span>;
const toggle = (list: string[], v: string) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);

export function Audits() {
  const { sites, me } = useApp();
  const nav = useNavigate();
  const [rows] = useLoad<any[]>(() => api('/api/ims-audits'), []);
  const [run, msg] = useRun();
  const [f, setF] = useState({ title: '', audit_no: '', sites: [] as string[], standards: ['ISO 9001', 'ISO 14001', 'ISO 45001', 'Legal'], start_date: today(), end_date: today() });
  const canAudit = me.hseq || me.roles.some((r) => r.role_code === 'INTERNAL_AUDITOR');
  return (
    <main>
      <h1>Internal audits (IMS)</h1>
      <p className="muted small">Integrated ISO 9001, ISO 14001, ISO 45001 and legal-requirements audits on ALK-FRM-116 (used with ALK-STD-017). Nonconformities are raised as NCRs on ALK-FRM-052 in the NCR tool; this record holds the NCR numbers.</p>
      {canAudit && (
        <div className="card">
          <b>Plan a new internal audit</b>
          <label>Site(s)</label>
          <div className="row">{sites.map((s) => <label key={s.id} className="chk"><input type="checkbox" checked={f.sites.includes(s.id)} onChange={() => setF({ ...f, sites: toggle(f.sites, s.id) })} /> {s.name}</label>)}</div>
          <label>Standards and requirements in scope</label>
          <div className="row">{STANDARDS.map(([k, l]) => <label key={k} className="chk"><input type="checkbox" checked={f.standards.includes(k)} onChange={() => setF({ ...f, standards: toggle(f.standards, k) })} /> {l}</label>)}</div>
          <div className="row">
            <div className="grow"><label>Title (optional)</label><input style={{ width: '100%' }} value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} placeholder="e.g. Bundaberg fabrication – full IMS audit" /></div>
            <div><label>Audit ID (ALK-REG-011)</label><input value={f.audit_no} onChange={(e) => setF({ ...f, audit_no: e.target.value })} placeholder="Auto: IA-YYYY-NNN" /></div>
            <div><label>Start</label><input type="date" value={f.start_date} onChange={(e) => setF({ ...f, start_date: e.target.value })} /></div>
            <div><label>End</label><input type="date" value={f.end_date} onChange={(e) => setF({ ...f, end_date: e.target.value })} /></div>
            <button className="primary" disabled={!f.sites.length || !f.standards.length} onClick={() => run(async () => { const r = await post('/api/ims-audits', f); nav(`/audits/${r.id}`); })}>Create audit</button>
          </div>
          {msg}
        </div>
      )}
      <h2>Audits</h2>
      <div className="wrap">
        <table className="t">
          <thead><tr><th>Audit ID</th><th>Title</th><th>Sites</th><th>Dates</th><th>Status</th><th>Major NC</th><th>Minor NC</th><th>OFI</th></tr></thead>
          <tbody>
            {(rows ?? []).map((r) => (
              <tr key={r.id} className="click" onClick={() => nav(`/audits/${r.id}`)}>
                <td><b>{r.audit_no}</b></td><td>{r.title}</td><td>{r.sites.join(', ')}</td>
                <td className="small">{r.start_date}{r.end_date && r.end_date !== r.start_date ? ` – ${r.end_date}` : ''}</td>
                <td><AuditStatus s={r.status} /></td><td>{r.major || ''}</td><td>{r.minor || ''}</td><td>{r.ofi || ''}</td>
              </tr>
            ))}
            {rows && !rows.length && <tr><td colSpan={8} className="muted">No internal audits yet.</td></tr>}
          </tbody>
        </table>
      </div>
    </main>
  );
}

const TABS: [string, string][] = [['A', 'A Plan'], ['B', 'B Independence'], ['C', 'C Opening'], ['D', 'D Checklist'], ['E', 'E Findings'], ['F', 'F Report'], ['G', 'G Closing'], ['H', 'H Follow-up']];

export function AuditRunner() {
  const { id } = useParams();
  const { me } = useApp();
  const nav = useNavigate();
  const [a, reload, err] = useLoad<any>(() => api(`/api/ims-audits/${id}`), [id]);
  const [tab, setTab] = useState(localStorage.getItem('auditTab') ?? 'A');
  const [run, msg] = useRun();
  useEffect(() => { localStorage.setItem('auditTab', tab); }, [tab]);
  if (err) return <main><div className="err">{err}</div></main>;
  if (!a) return <main>Loading…</main>;
  const ro = !a.editable;
  const step = a.status === 'Planned' ? ['start', 'Start audit'] : a.status === 'In progress' ? ['issue', 'Issue report'] : a.status === 'Reported' ? ['close', 'Close audit'] : null;
  const savePart = (part: string, value: unknown, ok = 'Saved') => run(async () => { await put(`/api/ims-audits/${id}`, { parts: { [part]: value } }); reload(); }, ok);
  const c = a.counts;
  return (
    <main style={{ maxWidth: 1180 }}>
      <p><Link to="/audits">← Internal audits</Link></p>
      <h1>{a.title} <AuditStatus s={a.status} /></h1>
      <p className="small muted">{a.audit_no} · {a.site_list.map((s: any) => s.name).join(', ')} · {a.start_date}{a.end_date && a.end_date !== a.start_date ? ` – ${a.end_date}` : ''}{a.report_issued_on ? ` · report issued ${a.report_issued_on}` : ''}{a.closed_on ? ` · closed ${a.closed_on}` : ''}</p>
      <div className="cards">
        <div className="card kpi"><div className="v">{c.done}/{c.in_scope}</div><div className="l">Checklist rows done</div></div>
        <div className="card kpi"><div className="v" style={{ color: c.major ? 'var(--red)' : undefined }}>{c.major}</div><div className="l">Major NC</div></div>
        <div className="card kpi"><div className="v" style={{ color: c.minor ? 'var(--amber)' : undefined }}>{c.minor}</div><div className="l">Minor NC</div></div>
        <div className="card kpi"><div className="v">{c.ofi}</div><div className="l">OFI</div></div>
        <div className="card kpi"><div className="v">{c.conforms}</div><div className="l">Rows rated Conforms</div></div>
      </div>
      <div className="row" style={{ margin: '12px 0' }}>
        <button onClick={() => run(() => openFile(`/api/ims-audits/${id}/report.html`))}>View / print report</button>
        <button onClick={() => run(async () => { const f = await getFile(`/api/ims-audits/${id}/report.html`); await saveFile({ ...f, name: `${a.audit_no}.html` }); })}>Share report file</button>
        {step && a.editable && <button className="primary" onClick={() => run(async () => { await post(`/api/ims-audits/${id}/status`, { action: step[0] }); reload(); }, step[1] === 'Start audit' ? 'Audit started' : step[1] === 'Issue report' ? 'Report issued' : 'Audit closed')}>{step[1]}</button>}
        {me.hseq && a.status !== 'Planned' && <button onClick={() => { if (confirm(`Step ${a.audit_no} back from ${a.status}?`)) run(async () => { await post(`/api/ims-audits/${id}/status`, { action: 'reopen' }); reload(); }, 'Reopened'); }}>Reopen</button>}
        {me.hseq && <button className="danger" onClick={() => { if (confirm(`Delete ${a.audit_no} for good? This can't be undone except by restoring a backup.`)) run(async () => { await api(`/api/ims-audits/${id}`, { method: 'DELETE' }); nav('/audits'); }); }}>Delete audit</button>}
      </div>
      {msg}
      <div className="tabs">{TABS.map(([k, l]) => <button key={k} className={tab === k ? 'primary' : ''} onClick={() => setTab(k)}>{l}</button>)}</div>
      {tab === 'A' && <PartA a={a} ro={ro} reload={reload} />}
      {tab === 'B' && <PartB a={a} ro={ro} save={savePart} />}
      {tab === 'C' && <PartC a={a} ro={ro} save={savePart} />}
      {tab === 'D' && <PartD a={a} ro={ro || a.status === 'Reported'} reload={reload} save={savePart} />}
      {tab === 'E' && <PartE a={a} reload={reload} />}
      {tab === 'F' && <PartF a={a} ro={ro} save={savePart} />}
      {tab === 'G' && <PartG a={a} ro={ro} save={savePart} />}
      {tab === 'H' && <PartH a={a} reload={reload} save={savePart} />}
    </main>
  );
}

type Save = (part: string, value: unknown, ok?: string) => Promise<void>;

function Field({ label, value, onChange, ro, area, type, wide }: { label: string; value: any; onChange: (v: string) => void; ro?: boolean; area?: boolean; type?: string; wide?: boolean }) {
  return (
    <div className={wide || area ? 'grow' : ''} style={area ? { flexBasis: '100%' } : undefined}>
      <label>{label}</label>
      {area ? <textarea disabled={ro} value={value ?? ''} onChange={(e) => onChange(e.target.value)} />
        : <input disabled={ro} type={type ?? 'text'} style={wide ? { width: '100%' } : undefined} value={value ?? ''} onChange={(e) => onChange(e.target.value)} />}
    </div>
  );
}
function Choice({ label, options, value, onChange, ro, multi }: { label: string; options: string[]; value: any; onChange: (v: any) => void; ro?: boolean; multi?: boolean }) {
  const list: string[] = multi ? (value ?? []) : [];
  return (
    <div style={{ flexBasis: '100%' }}>
      <label>{label}</label>
      <div className="row">{options.map((o) => (
        <label key={o} className="chk"><input disabled={ro} type={multi ? 'checkbox' : 'radio'} checked={multi ? list.includes(o) : value === o} onChange={() => onChange(multi ? toggle(list, o) : o)} /> {o}</label>
      ))}</div>
    </div>
  );
}
const SaveBar = ({ ro, onSave, dirty }: { ro: boolean; onSave: () => void; dirty: boolean }) => (ro ? null : <p><button className="primary" disabled={!dirty} onClick={onSave}>Save</button>{dirty && <span className="small muted" style={{ marginLeft: 8 }}>Unsaved changes</span>}</p>);
function usePart<T>(initial: T): [T, (v: T) => void, boolean] {
  const [v, setV] = useState<T>(initial);
  const [base, setBase] = useState(JSON.stringify(initial));
  useEffect(() => { setV(initial); setBase(JSON.stringify(initial)); }, [JSON.stringify(initial)]); // eslint-disable-line react-hooks/exhaustive-deps
  return [v, setV, JSON.stringify(v) !== base];
}

function PartA({ a, ro, reload }: { a: any; ro: boolean; reload: () => void }) {
  const { sites } = useApp();
  const [run, msg] = useRun();
  const [h, setH, dirtyH] = usePart({ title: a.title, audit_no: a.audit_no, sites: a.sites as string[], standards: a.standards as string[], start_date: a.start_date ?? '', end_date: a.end_date ?? '' });
  const [p, setP, dirtyP] = usePart<any>(a.parts.A ?? {});
  const [team, setTeam, dirtyT] = usePart<any[]>(a.parts.team ?? []);
  const [ap, setAp, dirtyAp] = usePart<any>(a.parts.approval ?? {});
  const set = (k: string) => (v: any) => setP({ ...p, [k]: v });
  const dirty = dirtyH || dirtyP || dirtyT || dirtyAp;
  return (
    <div className="card">
      <b>Part A – Audit plan</b>
      <div className="row">
        <Field label="Title" value={h.title} onChange={(v) => setH({ ...h, title: v })} ro={ro} wide />
        <Field label="Audit ID (from ALK-REG-011)" value={h.audit_no} onChange={(v) => setH({ ...h, audit_no: v })} ro={ro} />
        <Field label="Start" type="date" value={h.start_date} onChange={(v) => setH({ ...h, start_date: v })} ro={ro} />
        <Field label="End" type="date" value={h.end_date} onChange={(v) => setH({ ...h, end_date: v })} ro={ro} />
      </div>
      <div className="row">
        <Choice label="Site(s)" multi options={sites.map((s) => s.id)} value={h.sites} onChange={(v) => setH({ ...h, sites: v })} ro={ro} />
      </div>
      <p className="small muted" style={{ margin: 0 }}>{sites.map((s) => `${s.id} ${s.name}`).join(' · ')}</p>
      <div className="row">
        <Field label="Other site (state)" value={p.other_site} onChange={set('other_site')} ro={ro} />
        <Field label="Processes / departments / programme modules" value={p.processes} onChange={set('processes')} ro={ro} wide />
      </div>
      <Choice label="Standards and requirements in scope (changing these re-scopes checklist rows not yet worked on)" multi options={STANDARDS.map((s) => s[0])} value={h.standards} onChange={(v) => setH({ ...h, standards: v })} ro={ro} />
      <div className="row">
        <Choice label="Audit type" options={['Full (Audit A)', 'Follow-up (Audit B)', 'Out-of-cycle', 'Audit of Quality & CI process (ALK-STD-017 section 5.2 c))']} value={p.audit_type} onChange={set('audit_type')} ro={ro} />
        <Choice label="Method" options={['On-site', 'Remote', 'Hybrid']} value={p.method} onChange={set('method')} ro={ro} />
        {p.method && p.method !== 'On-site' && <Field label="Technology and record-sharing arrangements" value={p.method_notes} onChange={set('method_notes')} ro={ro} wide />}
        <Choice label="Programme risk rating of cell(s)" options={['Very High', 'High', 'Medium', 'Low']} value={p.risk} onChange={set('risk')} ro={ro} />
        <Choice label="Audit objectives" multi options={['Determine conformity of the AIMS with the audit criteria', 'Determine whether the AIMS is effectively implemented and maintained', 'Evaluate compliance with the legal and other requirements in scope', 'Verify closure and effectiveness of previous findings']} value={p.objectives} onChange={set('objectives')} ro={ro} />
        <Field label="Other objective (state)" value={p.objectives_other} onChange={set('objectives_other')} ro={ro} wide />
        <Field area label="Audit criteria (clauses, AIMS documents, legal instruments, customer requirements)" value={p.criteria} onChange={set('criteria')} ro={ro} />
        <Field area label="Audit scope (sites, activities, shifts, period of records sampled)" value={p.scope} onChange={set('scope')} ro={ro} />
        <Field area label="Sampling plan and people to interview (including workers and workers' representatives)" value={p.sampling} onChange={set('sampling')} ro={ro} />
        <Field area label="Previous findings / NCR numbers to verify" value={p.previous_findings} onChange={set('previous_findings')} ro={ro} />
        <Field area label="Safety induction and PPE requirements" value={p.safety_ppe} onChange={set('safety_ppe')} ro={ro} />
        <Field label="Process owner / auditee manager" value={p.process_owner} onChange={set('process_owner')} ro={ro} wide />
        <Field label="Auditee representative(s)" value={p.auditee_reps} onChange={set('auditee_reps')} ro={ro} wide />
        <Field label="Plan sent to process owner" type="date" value={p.plan_sent_on} onChange={set('plan_sent_on')} ro={ro} />
      </div>
      <h3>Audit team</h3>
      <Rows ro={ro} rows={team} setRows={setTeam} blank={{ role: 'Lead auditor', name: '', position: '', competence: false, coi: false }}
        cols={[['role', 'Role', 'select:Lead auditor|Auditor|Technical expert|Observer|Auditor in training'], ['name', 'Name'], ['position', 'Position / organisation'], ['competence', 'Competence confirmed (ALK-REG-011)', 'check'], ['coi', 'COI declaration signed (Part B)', 'check']]} />
      <div className="row">
        <Field label="Plan approved by (GHQCI, or COO / delegate outside Quality & CI for 5.2 c) audits)" value={ap.name} onChange={(v) => setAp({ ...ap, name: v })} ro={ro} wide />
        <Field label="Date" type="date" value={ap.date} onChange={(v) => setAp({ ...ap, date: v })} ro={ro} />
      </div>
      <SaveBar ro={ro} dirty={dirty} onSave={() => run(async () => { await put(`/api/ims-audits/${a.id}`, { ...h, parts: { A: p, team, approval: ap } }); reload(); }, 'Plan saved')} />
      {msg}
    </div>
  );
}

/** Small table editor for repeating rows (team, declarations, attendees, previous findings, distribution). */
function Rows({ rows, setRows, cols, blank, ro, fixed }: { rows: any[]; setRows: (r: any[]) => void; cols: [string, string, string?][]; blank?: any; ro: boolean; fixed?: boolean }) {
  const upd = (i: number, k: string, v: any) => setRows(rows.map((r, j) => (j === i ? { ...r, [k]: v } : r)));
  return (
    <div className="wrap" style={{ marginBottom: 8 }}>
      <table className="t">
        <thead><tr>{cols.map(([, l]) => <th key={l}>{l}</th>)}{!ro && !fixed && <th />}</tr></thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i}>
              {cols.map(([k, , kind]) => (
                <td key={k}>
                  {kind === 'check' ? <input type="checkbox" disabled={ro} checked={!!r[k]} onChange={(e) => upd(i, k, e.target.checked)} />
                    : kind === 'text' ? <span className="small">{r[k]}</span>
                      : kind?.startsWith('select:') ? <select disabled={ro} value={r[k] ?? ''} onChange={(e) => upd(i, k, e.target.value)}><option value="" />{kind.slice(7).split('|').map((o) => <option key={o}>{o}</option>)}</select>
                        : <input disabled={ro} type={kind === 'date' ? 'date' : 'text'} style={{ width: '100%' }} value={r[k] ?? ''} onChange={(e) => upd(i, k, e.target.value)} />}
                </td>
              ))}
              {!ro && !fixed && <td><button onClick={() => setRows(rows.filter((_, j) => j !== i))} aria-label="Remove row">✕</button></td>}
            </tr>
          ))}
          {!rows.length && <tr><td colSpan={cols.length + 1} className="muted small">None yet</td></tr>}
        </tbody>
      </table>
      {!ro && !fixed && blank && <button style={{ margin: 6 }} onClick={() => setRows([...rows, { ...blank }])}>+ Add row</button>}
    </div>
  );
}

function PartB({ a, ro, save }: { a: any; ro: boolean; save: Save }) {
  const team: any[] = a.parts.team ?? [];
  const [rows, setRows, dirty] = usePart<any[]>(a.parts.B ?? team.map((t) => ({ name: t.name, role: t.role, conflict: false, details: '', date: '' })));
  const [rev, setRev, dirtyR] = usePart<any>(a.parts.B_review ?? {});
  const anyConflict = rows.some((r) => r.conflict);
  return (
    <div className="card">
      <b>Part B – Auditor conflict-of-interest and impartiality declaration</b>
      <p className="small muted">Each team member declares any interest in the process, site or people audited. Ticking "Conflict" means the reviewer must decide below.</p>
      <Rows ro={ro} rows={rows} setRows={setRows} blank={{ name: '', role: '', conflict: false, details: '', date: today() }}
        cols={[['name', 'Name'], ['role', 'Audit role'], ['conflict', 'Conflict to declare?', 'check'], ['details', 'Details of any interest declared'], ['date', 'Declared (date)', 'date']]} />
      {(anyConflict || rev.decision) && (
        <div className="row">
          <Choice label="Declared interest reviewed by (GHQCI or COO / delegate) – decision" options={['No conflict', 'Auditor reassigned', 'Interest does not affect impartiality']} value={rev.decision} onChange={(v) => setRev({ ...rev, decision: v })} ro={ro} />
          {rev.decision === 'Interest does not affect impartiality' && <Field label="Reason" value={rev.reason} onChange={(v) => setRev({ ...rev, reason: v })} ro={ro} wide />}
          <Field label="Reviewer name" value={rev.name} onChange={(v) => setRev({ ...rev, name: v })} ro={ro} wide />
          <Field label="Date" type="date" value={rev.date} onChange={(v) => setRev({ ...rev, date: v })} ro={ro} />
        </div>
      )}
      <SaveBar ro={ro} dirty={dirty || dirtyR} onSave={async () => { await save('B', rows); await save('B_review', rev, 'Declarations saved'); }} />
    </div>
  );
}

const OPENING = ['Plan, scope, criteria and timetable', 'Method and sampling', 'Grading definitions', 'Confidentiality', 'Safety arrangements and escorts', 'Communication during the audit', 'Closing meeting time', 'How disagreements are resolved', 'Workers may be interviewed without their supervisor present'];
function PartC({ a, ro, save }: { a: any; ro: boolean; save: Save }) {
  const [p, setP, dirty] = usePart<any>(a.parts.C ?? { attendees: [] });
  return (
    <div className="card">
      <b>Part C – Opening meeting</b>
      <div className="row">
        <Field label="Date, time and location / platform" value={p.when} onChange={(v) => setP({ ...p, when: v })} ro={ro} wide />
        <Choice label="Confirmed at the meeting" multi options={OPENING} value={p.confirmed} onChange={(v) => setP({ ...p, confirmed: v })} ro={ro} />
      </div>
      <label>Attendees</label>
      <Rows ro={ro} rows={p.attendees ?? []} setRows={(r) => setP({ ...p, attendees: r })} blank={{ name: '', position: '' }} cols={[['name', 'Attendee name'], ['position', 'Position']]} />
      <SaveBar ro={ro} dirty={dirty} onSave={() => save('C', p, 'Opening meeting saved')} />
    </div>
  );
}

function PartD({ a, ro, reload, save }: { a: any; ro: boolean; reload: () => void; save: Save }) {
  const [showOut, setShowOut] = useState(false);
  const [legal, setLegal, dirtyL] = usePart<string>(a.parts.legal_missing ?? '');
  const [d5, setD5, dirty5] = usePart<any[]>(a.parts.D5 ?? []);
  const [adding, setAdding] = useState<string | null>(null);
  const [nr, setNr] = useState({ clause: '', criteria: '', look_for: '' });
  const [run, msg] = useRun();
  const ratingHelp = new Map(a.ratings.map((r: any) => [r.rating, r.definition]));
  return (
    <div>
      <div className="card" style={{ marginBottom: 10 }}>
        <b>Part D – Audit checklist</b>
        <p className="small muted" style={{ margin: '4px 0' }}>Record the objective evidence for every row audited (record numbers and dates, locations and activities observed, roles interviewed) and pick one rating. Rows not audited: write "Not audited" in the evidence. An OFI or NC opens a finding in Part E.</p>
        <label className="chk"><input type="checkbox" checked={showOut} onChange={(e) => setShowOut(e.target.checked)} /> Show rows outside the scope ({a.items.filter((i: any) => !i.in_scope).length})</label>
      </div>
      {a.sections.map((s: any) => {
        const rows = a.items.filter((i: any) => i.section_id === s.id && (showOut || i.in_scope));
        if (!rows.length && !showOut) return null;
        return (
          <div key={s.id}>
            <div className="section-h"><span>{s.id} {s.title}</span><span>{rows.filter((i: any) => i.in_scope && (i.rating || /^not audited/i.test(i.evidence ?? ''))).length}/{rows.filter((i: any) => i.in_scope).length}</span></div>
            {rows.map((i: any) => <AuditRow key={i.id} i={i} ro={ro} reload={reload} finding={a.findings.find((f: any) => f.item_id === i.id)} help={ratingHelp} />)}
            {!ro && (adding === s.id ? (
              <div className="row q">
                <input placeholder="Clause" value={nr.clause} onChange={(e) => setNr({ ...nr, clause: e.target.value })} />
                <input className="grow" placeholder="Audit criteria (requirement and AIMS document)" value={nr.criteria} onChange={(e) => setNr({ ...nr, criteria: e.target.value })} />
                <input className="grow" placeholder="What to look for" value={nr.look_for} onChange={(e) => setNr({ ...nr, look_for: e.target.value })} />
                <button className="primary" onClick={() => run(async () => { await post(`/api/ims-audits/${a.id}/items`, { section_id: s.id, ...nr }); setAdding(null); setNr({ clause: '', criteria: '', look_for: '' }); reload(); })}>Add</button>
                <button onClick={() => setAdding(null)}>Cancel</button>
              </div>
            ) : <p><button onClick={() => setAdding(s.id)}>+ Add a process-specific row to {s.id}</button></p>)}
            {s.id === 'D4' && a.standards.includes('Legal') && (
              <div className="card" style={{ margin: '6px 0 12px' }}>
                <Field area label="Obligations found that are missing from ALK-REG-010 (send to the legal register owner with the report)" value={legal} onChange={setLegal} ro={ro} />
                <SaveBar ro={ro} dirty={dirtyL} onSave={() => save('legal_missing', legal)} />
              </div>
            )}
          </div>
        );
      })}
      {msg}
      <div className="section-h"><span>D5 Verification of previous findings</span><span /></div>
      <Rows ro={ro} rows={d5} setRows={setD5} blank={{ ref: '', ncr: '', action: '', implemented: '', effective: '', evidence: '' }}
        cols={[['ref', 'Previous audit ID / finding No.'], ['ncr', 'NCR No. / CAR No.'], ['action', 'Action taken'], ['implemented', 'Implemented?', 'select:Yes|No'], ['effective', 'Effective?', 'select:Yes|No'], ['evidence', 'Evidence of verification']]} />
      <SaveBar ro={ro} dirty={dirty5} onSave={() => save('D5', d5, 'Previous findings saved')} />
    </div>
  );
}

function AuditRow({ i, ro, reload, finding, help }: { i: any; ro: boolean; reload: () => void; finding?: any; help: Map<unknown, unknown> }) {
  const [run, msg] = useRun();
  const [ev, setEv] = useState(i.evidence ?? '');
  useEffect(() => { setEv(i.evidence ?? ''); }, [i.evidence]);
  const send = (body: any) => run(async () => { await put(`/api/ims-audit-items/${i.id}`, body); reload(); });
  return (
    <div className="q" style={i.in_scope ? undefined : { opacity: 0.55 }}>
      <div><b>{i.ref}</b> <span className="badge juris">{i.clause}</span> {i.criteria} {finding && <span className={`badge ${finding.rating === 'OFI' ? 's-Open' : finding.rating === 'Major NC' ? 's-Overdue' : 's-Due-soon'}`}>{finding.finding_no}</span>}</div>
      {i.look_for && <div className="small muted">Look for: {i.look_for}</div>}
      {i.in_scope ? (
        <>
          <textarea disabled={ro} placeholder="Objective evidence (records, observations, interviews) – or “Not audited”" value={ev} style={{ minHeight: 44, marginTop: 6 }}
            onChange={(e) => setEv(e.target.value)} onBlur={() => ev !== (i.evidence ?? '') && send({ evidence: ev })} />
          <div className="ans">
            {RATINGS.map((r) => <button key={r} disabled={ro} title={String(help.get(r) ?? '')} className={i.rating === r ? `rate-${r.replace(' ', '')}` : ''} onClick={() => send({ rating: i.rating === r ? null : r, evidence: ev })}>{r}</button>)}
            {!ro && <button className="small" onClick={() => send({ in_scope: false })}>Out of scope</button>}
            {!ro && i.custom ? <button className="danger small" onClick={() => run(async () => { await api(`/api/ims-audit-items/${i.id}`, { method: 'DELETE' }); reload(); })}>Delete row</button> : null}
          </div>
        </>
      ) : !ro && <p><button onClick={() => send({ in_scope: true })}>Bring into scope</button></p>}
      {msg}
    </div>
  );
}

function FindingCard({ f, a, reload }: { f: any; a: any; reload: () => void }) {
  const [run, msg] = useRun();
  const [v, setV, dirty] = usePart<any>({ ref: f.ref ?? '', statement: f.statement ?? '', rating: f.rating, severity: f.severity ?? '', ncr_no: f.ncr_no ?? '', car_no: f.car_no ?? '', process_owner: f.process_owner ?? '', due_date: f.due_date ?? '' });
  const reported = a.status === 'Reported';
  const ro = !a.editable;
  const lock = ro || reported; // after the report is issued only NCR/CAR numbers and dates change
  const ns = f.next_step;
  const set = (k: string) => (x: string) => setV({ ...v, [k]: x });
  return (
    <div className="card" style={{ marginBottom: 10 }}>
      <div className="row" style={{ alignItems: 'center' }}>
        <b>{f.finding_no}</b>
        <span className={`badge ${f.rating === 'OFI' ? 's-Open' : f.rating === 'Major NC' ? 's-Overdue' : 's-Due-soon'}`}>{f.rating}</span>
        {f.item_id ? <span className="small muted">from checklist row {f.ref}</span> : <span className="small muted">added in Part E</span>}
      </div>
      <div className="row">
        <Field label="Checklist ref and clause / criterion" value={v.ref} onChange={set('ref')} ro={lock} wide />
        <div><label>Rating</label><select disabled={lock} value={v.rating} onChange={(e) => setV({ ...v, rating: e.target.value, severity: e.target.value === 'Major NC' ? 'High' : e.target.value === 'OFI' ? 'N/A' : 'Medium' })}>{['Major NC', 'Minor NC', 'OFI'].map((r) => <option key={r}>{r}</option>)}</select></div>
        <div><label>Proposed ALK-STD-011 severity</label><select disabled={lock} value={v.severity} onChange={(e) => setV({ ...v, severity: e.target.value })}>{['High', 'Medium', 'Low', 'N/A'].map((r) => <option key={r}>{r}</option>)}</select></div>
        <Field area label="Finding (requirement – evidence – gap)" value={v.statement} onChange={set('statement')} ro={lock} />
        <Field label="NCR No. (ALK-FRM-052)" value={v.ncr_no} onChange={set('ncr_no')} ro={ro} />
        <Field label="CAR No. (ALK-FRM-128) if High" value={v.car_no} onChange={set('car_no')} ro={ro} />
        <Field label="Process owner" value={v.process_owner} onChange={set('process_owner')} ro={lock} wide />
        <Field label="Due date (ALK-STD-017 10.3)" type="date" value={v.due_date} onChange={set('due_date')} ro={ro} />
      </div>
      <p className="small muted" style={{ margin: '6px 0' }}>Next step: {ns.text}{ns.ncr_by ? ` NCR by ${ns.ncr_by}.` : ''}{ns.car_by ? ` CAR by ${ns.car_by}.` : ''}{ns.respond_by ? ` Response by ${ns.respond_by}.` : ''}{f.rating !== 'OFI' && !ns.ncr_by ? ' (Dates appear once the closing meeting date and report issue date are recorded.)' : ''}</p>
      {!ro && <p>
        <button className="primary" disabled={!dirty} onClick={() => run(async () => { const body = reported ? { ncr_no: v.ncr_no, car_no: v.car_no, due_date: v.due_date } : v; await put(`/api/ims-audit-findings/${f.id}`, body); reload(); }, 'Finding saved')}>Save</button>
        {!reported && <button className="danger" style={{ marginLeft: 8 }} onClick={() => { if (confirm(`Delete finding ${f.finding_no}?`)) run(async () => { await api(`/api/ims-audit-findings/${f.id}`, { method: 'DELETE' }); reload(); }); }}>Delete</button>}
      </p>}
      {msg}
    </div>
  );
}

function PartE({ a, reload }: { a: any; reload: () => void }) {
  const [run, msg] = useRun();
  return (
    <div>
      <div className="card" style={{ marginBottom: 10 }}>
        <b>Part E – Findings register</b>
        <p className="small muted" style={{ margin: '4px 0' }}>Every Major NC, Minor NC and OFI. Each NC states the requirement, the evidence and the gap. Raise the NCR in the NCR tool (ALK-FRM-052) and enter its number here; corrective action plans live on ALK-FRM-052 / ALK-FRM-128, not here.</p>
        {a.editable && a.status !== 'Reported' && <div className="row">{['Major NC', 'Minor NC', 'OFI'].map((r) => <button key={r} onClick={() => run(async () => { await post(`/api/ims-audits/${a.id}/findings`, { rating: r }); reload(); })}>+ {r} not tied to a checklist row</button>)}</div>}
        {msg}
      </div>
      {a.findings.map((f: any) => <FindingCard key={f.id} f={f} a={a} reload={reload} />)}
      {!a.findings.length && <p className="muted">No findings yet. Rating a checklist row OFI, Minor NC or Major NC adds one here.</p>}
    </div>
  );
}

function PartF({ a, ro, save }: { a: any; ro: boolean; save: Save }) {
  const [p, setP, dirty] = usePart<any>(a.parts.F ?? {});
  const [dist, setDist, dirtyD] = usePart<any[]>(a.parts.distribution ?? []);
  const set = (k: string) => (v: any) => setP({ ...p, [k]: v });
  const STMT = ['Conforms and effective', 'Conforms with exceptions (see findings)', 'Not effective'];
  const c = a.counts;
  return (
    <div className="card">
      <b>Part F – Audit report summary and distribution</b>
      <div className="row">
        <Field area label="Audit conclusion against the objectives" value={p.conclusion} onChange={set('conclusion')} ro={ro} />
        {a.standards.includes('ISO 9001') && <Choice label="Conformity and effectiveness – ISO 9001:2026" options={STMT} value={p.iso9001} onChange={set('iso9001')} ro={ro} />}
        {a.standards.includes('ISO 14001') && <Choice label="Conformity and effectiveness – ISO 14001:2026" options={STMT} value={p.iso14001} onChange={set('iso14001')} ro={ro} />}
        {a.standards.includes('ISO 45001') && <Choice label="Conformity and effectiveness – ISO 45001:2018" options={STMT} value={p.iso45001} onChange={set('iso45001')} ro={ro} />}
        {a.standards.includes('Legal') && <Choice label="Legal and other requirements" options={['No non-compliance found in sample', 'Non-compliance found (see findings)']} value={p.legal} onChange={set('legal')} ro={ro} />}
      </div>
      <p className="small">Counted from the checklist and findings: <b>{c.major}</b> Major NC · <b>{c.minor}</b> Minor NC · <b>{c.ofi}</b> OFI · <b>{c.conforms}</b> rows rated Conforms</p>
      <div className="row">
        <Field area label="Good practices observed" value={p.good_practice} onChange={set('good_practice')} ro={ro} />
        <Field area label="Limitations (sample, access, remote methods, unresolved disagreements)" value={p.limitations} onChange={set('limitations')} ro={ro} />
        <Field label="Report approved by (GHQCI, or COO / delegate for 5.2 c) audits)" value={p.approved_by} onChange={set('approved_by')} ro={ro} wide />
        <Field label="Approved on" type="date" value={p.approved_on} onChange={set('approved_on')} ro={ro} />
      </div>
      <p className="small muted">Report issued: {a.report_issued_on ?? 'not yet – press “Issue report” at the top'}. ALK-STD-017: within 7 calendar days of the closing meeting{a.parts.G?.date ? ` (closing meeting ${a.parts.G.date})` : ''}.</p>
      <SaveBar ro={ro} dirty={dirty} onSave={() => save('F', p, 'Report summary saved')} />
      <h3>Distribution</h3>
      <Rows ro={ro} fixed rows={dist} setRows={setDist} cols={[['recipient', 'Recipient', 'text'], ['required', 'Required when', 'text'], ['date_sent', 'Date sent', 'date'], ['method', 'Method']]} />
      <SaveBar ro={ro} dirty={dirtyD} onSave={() => save('distribution', dist, 'Distribution saved')} />
    </div>
  );
}

function PartG({ a, ro, save }: { a: any; ro: boolean; save: Save }) {
  const [p, setP, dirty] = usePart<any>(a.parts.G ?? {});
  const set = (k: string) => (v: any) => setP({ ...p, [k]: v });
  return (
    <div className="card">
      <b>Part G – Closing meeting and auditee sign-off</b>
      <div className="row">
        <Field label="Closing meeting date" type="date" value={p.date} onChange={set('date')} ro={ro} />
        <Field label="Attendees" value={p.attendees} onChange={set('attendees')} ro={ro} wide />
        <div style={{ flexBasis: '100%' }}>
          <label>Auditee confirmation</label>
          <label className="chk"><input type="radio" disabled={ro} checked={p.confirmation === 'agree'} onChange={() => set('confirmation')('agree')} /> I confirm the findings presented are factually accurate.</label>
          <label className="chk"><input type="radio" disabled={ro} checked={p.confirmation === 'disagree'} onChange={() => set('confirmation')('disagree')} /> I disagree with the finding number(s) and for the reasons recorded below (referred to the GHQCI, or COO / delegate, for decision within 5 working days).</label>
        </div>
        {p.confirmation === 'disagree' && <Field label="Finding number(s) disputed" value={p.disagree_findings} onChange={set('disagree_findings')} ro={ro} />}
        {p.confirmation === 'disagree' && <Field area label="Reasons for disagreement and decision" value={p.reasons} onChange={set('reasons')} ro={ro} />}
      </div>
      <h3>Sign-off</h3>
      <p className="small muted">Names and dates entered here stand in for signatures on the printed report.</p>
      <div className="row"><Field label="Lead auditor" value={p.lead_name} onChange={set('lead_name')} ro={ro} wide /><Field label="Date" type="date" value={p.lead_date} onChange={set('lead_date')} ro={ro} /></div>
      <div className="row"><Field label="Process owner / auditee manager" value={p.owner_name} onChange={set('owner_name')} ro={ro} wide /><Field label="Date" type="date" value={p.owner_date} onChange={set('owner_date')} ro={ro} /></div>
      <div className="row"><Field label="Auditee representative (optional)" value={p.rep_name} onChange={set('rep_name')} ro={ro} wide /><Field label="Date" type="date" value={p.rep_date} onChange={set('rep_date')} ro={ro} /></div>
      <SaveBar ro={ro} dirty={dirty} onSave={() => save('G', p, 'Closing meeting saved')} />
    </div>
  );
}

function FollowUp({ f, a, reload }: { f: any; a: any; reload: () => void }) {
  const [run, msg] = useRun();
  const [v, setV, dirty] = usePart<any>({ impl_verified: f.impl_verified ?? '', eff_verified: f.eff_verified ?? '', result: f.result ?? '', verified_by: f.verified_by ?? '' });
  const ro = !a.editable;
  return (
    <tr>
      <td><b>{f.finding_no}</b> <span className="small">{f.rating}</span></td><td>{f.ncr_no || <span className="muted small">no NCR yet</span>}</td>
      <td><input disabled={ro} style={{ width: '100%' }} value={v.impl_verified} onChange={(e) => setV({ ...v, impl_verified: e.target.value })} placeholder="date, evidence" /></td>
      <td><input disabled={ro} style={{ width: '100%' }} value={v.eff_verified} onChange={(e) => setV({ ...v, eff_verified: e.target.value })} placeholder="date, evidence" /></td>
      <td><select disabled={ro} value={v.result} onChange={(e) => setV({ ...v, result: e.target.value })}><option value="" />{['Closed', 'Re-raised', 'Extended'].map((r) => <option key={r}>{r}</option>)}</select></td>
      <td><input disabled={ro} value={v.verified_by} onChange={(e) => setV({ ...v, verified_by: e.target.value })} placeholder="independent of the process" /></td>
      <td>{!ro && <button disabled={!dirty} className="primary" onClick={() => run(async () => { await put(`/api/ims-audit-findings/${f.id}`, v); reload(); })}>Save</button>}{msg}</td>
    </tr>
  );
}

function PartH({ a, reload, save }: { a: any; reload: () => void; save: Save }) {
  const [p, setP, dirty] = usePart<any>(a.parts.H ?? {});
  const ncs = a.findings.filter((f: any) => f.rating !== 'OFI');
  const ro = a.status === 'Closed';
  return (
    <div className="card">
      <b>Part H – Follow-up and close-out</b>
      <p className="small muted">Result: Closed, Re-raised (to the NCR Register) or Extended (approved by GHQCI / COO). Verification is by someone independent of the process. Every NC needs an NCR number and a result before the audit can be closed.</p>
      <div className="wrap">
        <table className="t">
          <thead><tr><th>Finding</th><th>NCR No.</th><th>Implementation verified</th><th>Effectiveness verified</th><th>Result</th><th>Verified by</th><th /></tr></thead>
          <tbody>
            {ncs.map((f: any) => <FollowUp key={f.id} f={f} a={a} reload={reload} />)}
            {!ncs.length && <tr><td colSpan={7} className="muted">No nonconformities to follow up.</td></tr>}
          </tbody>
        </table>
      </div>
      <div className="row">
        <Field label="Audit closed by (GHQCI)" value={p.closed_by} onChange={(v) => setP({ ...p, closed_by: v })} ro={ro} wide />
      </div>
      <SaveBar ro={ro} dirty={dirty} onSave={() => save('H', p)} />
      <p className="small muted">Then press <b>Close audit</b> at the top. {a.closed_on ? `Closed on ${a.closed_on}.` : ''}</p>
    </div>
  );
}

