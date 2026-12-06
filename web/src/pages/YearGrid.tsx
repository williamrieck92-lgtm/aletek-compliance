import { Fragment, useState } from 'react';
import { api } from '../api';
import { useApp } from '../main';
import { TaskDrawer } from './Tasks';
import { FLAG_FREQS, FactBadge, Status, Verify, cls, qs, useLoad } from '../ui';

const ROLE_OPTIONS = ['SITE_LEAD', 'PROD_SUPERVISOR', 'HSEQ_MANAGER', 'FIRE_SAFETY_ADVISER', 'CHIEF_WARDEN', 'FIRE_WARDEN', 'FIRE_CONTRACTOR', 'ELECTRICIAN', 'FACILITIES', 'FIRST_AID_OFFICER', 'INTERNAL_AUDITOR', 'OPERATOR'];

export function YearGrid() {
  const { site, module } = useApp();
  const now = new Date();
  const [view, setView] = useState<'next' | 'cy' | 'fy'>('next');
  const [year, setYear] = useState(now.getFullYear());
  const [juris, setJuris] = useState('');
  const [role, setRole] = useState('');
  const [freq, setFreq] = useState('');
  const [open, setOpen] = useState<number | null>(null);
  const [pick, setPick] = useState<{ ids: number[]; title: string } | null>(null);
  const startMonth = view === 'fy' ? 7 : view === 'cy' ? 1 : now.getMonth() + 1;
  const [g, reload, err] = useLoad<any>(() => api(`/api/year-grid?${qs({ site, module, jurisdiction: juris, role, frequency: freq, year, startMonth })}`), [site, module, juris, role, freq, year, startMonth]);
  const thisMonth = now.toISOString().slice(0, 7);
  let lastCat = '';
  return (
    <main>
      <h1>Year grid</h1>
      <div className="row">
        <div><label>Year view</label><select value={view} onChange={(e) => { setView(e.target.value as any); if (e.target.value === 'next') setYear(now.getFullYear()); }}><option value="next">Next 12 months</option><option value="cy">Calendar year (US/OSHA)</option><option value="fy">Financial year 1 Jul–30 Jun (AU)</option></select></div>
        <div><label>Starting</label><select disabled={view === 'next'} value={year} onChange={(e) => setYear(Number(e.target.value))}>{[-1, 0, 1].map((d) => <option key={d}>{now.getFullYear() + d}</option>)}</select></div>
        <div><label>Jurisdiction</label><select value={juris} onChange={(e) => setJuris(e.target.value)}><option value="">All</option>{['QLD', 'NSW', 'WA', 'TX_US_FED', 'US_FED'].map((j) => <option key={j}>{j}</option>)}</select></div>
        <div><label>Role</label><select value={role} onChange={(e) => setRole(e.target.value)}><option value="">All</option>{ROLE_OPTIONS.map((r) => <option key={r}>{r}</option>)}</select></div>
        <div><label>Frequency</label><select value={freq} onChange={(e) => setFreq(e.target.value)}><option value="">All</option>{FLAG_FREQS.map((f) => <option key={f}>{f}</option>)}</select></div>
      </div>
      <div className="legend">{['Pending configuration', 'Overdue', 'Due soon', 'Awaiting evidence', 'Awaiting approval', 'In progress', 'Open', 'Not started', 'Done'].map((s) => <Status key={s} s={s} />)}</div>
      {err && <div className="err">{err}</div>}
      {!g ? <p>Loading…</p> : (
        <>
          <p className="muted small">{g.instance_count} instances · {g.rows.length} tasks · {g.from} to {g.to}. Click a cell to open the task(s).</p>
          <div className="wrap" style={{ maxHeight: '75vh' }}>
            <table className="grid">
              <thead><tr><th style={{ left: 0, zIndex: 3 }}>Task</th>{g.months.map((m: string) => <th key={m} className={m === thisMonth ? 'today' : ''}>{new Date(m + '-01').toLocaleString('en-AU', { month: 'short' })}<br />{m.slice(2, 4)}</th>)}</tr></thead>
              <tbody>
                {g.rows.map((r: any) => {
                  const showCat = r.category !== lastCat;
                  lastCat = r.category;
                  return (
                    <Fragment key={r.template_id}>
                      {showCat && <tr className="cat"><td colSpan={13}>{r.category}</td></tr>}
                      <tr>
                        <td className="task"><span className="muted">{r.template_id}</span> {r.title} <span className="muted">({r.frequency}{r.from_setting ? ` by ${r.from_setting}` : ''})</span> {r.verify ? <Verify /> : null} {r.flag === 'site_fact_needed' ? <FactBadge keys={r.site_fact_keys} /> : null}</td>
                        {g.months.map((m: string) => {
                          const c = r.cells[m];
                          return <td key={m} className="cell">{c && <span className={`s-${cls(c.status)}`} title={`${c.status} · ${c.count} instance(s) · ${c.sites.join(', ')}`}
                            onClick={() => (c.ids.length === 1 ? setOpen(c.ids[0]) : setPick({ ids: c.ids, title: `${r.template_id} ${m}` }))}>{c.count > 1 ? c.count : '●'}</span>}</td>;
                        })}
                      </tr>
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
      {pick && !open && <PickList {...pick} onPick={(id) => setOpen(id)} onClose={() => setPick(null)} />}
      {open && <TaskDrawer id={open} onClose={() => { setOpen(null); reload(); }} />}
    </main>
  );
}

function PickList({ ids, title, onPick, onClose }: { ids: number[]; title: string; onPick: (id: number) => void; onClose: () => void }) {
  const [rows] = useLoad<any[]>(() => Promise.all(ids.map((id) => api(`/api/tasks/${id}`))), [ids.join(',')]);
  return (
    <div className="drawer-bg" onClick={onClose}>
      <div className="card" style={{ maxWidth: 520, margin: '10vh auto', maxHeight: '70vh', overflow: 'auto' }} onClick={(e) => e.stopPropagation()}>
        <b>{title}</b>
        {(rows ?? []).map((r) => <div key={r.id} className="row small" style={{ padding: 4, cursor: 'pointer' }} onClick={() => onPick(r.id)}>{r.site_id} · {r.due_date} · <Status s={r.status} /></div>)}
      </div>
    </div>
  );
}
