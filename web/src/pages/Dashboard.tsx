import { Link } from 'react-router-dom';
import { api } from '../api';
import { useApp } from '../main';
import { Juris, Light, SHOW_SITE_FACTS, Status, qs, useLoad } from '../ui';

const pct = (v: number | null) => (v === null ? '–' : `${v}%`);

export function Dashboard() {
  const { site, module } = useApp();
  const [d, , err] = useLoad(() => api(`/api/dashboard?${qs({ site, module })}`), [site, module]);
  if (err) return <main><div className="err">{err}</div></main>;
  if (!d) return <main>Loading…</main>;
  const g = d.global;
  return (
    <main>
      <h1>{site ? `${site} dashboard` : 'Global dashboard'} <span className="muted small">{module ? module.toUpperCase() : 'Fire + HSE'} · today {d.today}</span></h1>
      <div className="cards">
        <div className="card kpi"><div className="v"><Light l={g.light}>{pct(g.compliance_pct)}</Light></div><div className="l">Compliance (done on time ÷ due to date)</div></div>
        <div className="card kpi"><div className="v" style={{ color: g.overdue ? 'var(--red)' : undefined }}>{g.overdue}</div><div className="l">Overdue tasks ({g.escalated} escalated)</div></div>
        <div className="card kpi"><div className="v">{g.due_next_30}</div><div className="l">Due in next 30 days</div></div>
        <div className="card kpi"><div className="v">{g.mean_days_overdue}</div><div className="l">Mean days overdue</div></div>
        <div className="card kpi"><div className="v">{pct(g.evidence_completeness_pct)}</div><div className="l">Evidence completeness</div></div>
        <div className="card kpi"><div className="v">{g.awaiting_approval}</div><div className="l">Awaiting HSEQ approval</div></div>
        {SHOW_SITE_FACTS
          ? <div className="card kpi"><div className="v" style={{ color: '#9a6400' }}>{d.site_facts_needed}</div><div className="l"><Link to={`/site-facts?${qs({ site, unanswered: 1 })}`}>Site facts needed</Link> · {g.pending_configuration} task(s) pending configuration (not in compliance %)</div></div>
          : <div className="card kpi"><div className="v" style={{ color: '#9a6400' }}>{g.pending_configuration}</div><div className="l">Tasks pending configuration (not in compliance %)</div></div>}
        {d.verify_count > 0 && <div className="card kpi"><div className="v" style={{ color: '#9a6400' }}>{d.verify_count}</div><div className="l"><Link to="/library?verify=1">Unverified legal references</Link></div></div>}
        <div className="card kpi"><div className="v">{Object.values(d.actions.open_by_priority as Record<string, number>).reduce((a, b) => a + b, 0)}</div>
          <div className="l">Open actions · C {d.actions.open_by_priority.Critical} / H {d.actions.open_by_priority.High} / M {d.actions.open_by_priority.Medium} / L {d.actions.open_by_priority.Low}</div></div>
        <div className="card kpi"><div className="v">{d.actions.repeat_findings}</div><div className="l">Repeat findings</div></div>
        <div className="card kpi"><div className="v">{pct(d.actions.closed_within_sla_pct)}</div><div className="l">Actions closed within SLA</div></div>
        <div className="card kpi"><div className="v">{d.drills.done} / {d.drills.planned}</div><div className="l">Drills done vs planned (12 months)</div></div>
      </div>

      <h2>By site</h2>
      <div className="wrap"><table className="t">
        <thead><tr><th>Site</th><th>Jurisdiction</th><th>Compliance</th><th>Overdue</th><th>Due 30 days</th><th className="hide-sm">Mean days overdue</th><th className="hide-sm">Evidence complete</th></tr></thead>
        <tbody>{d.by_site.map((s: any) => (
          <tr key={s.site}><td><b>{s.site}</b> <span className="muted small">{s.name}</span></td><td><Juris j={s.jurisdiction} /></td>
            <td><Light l={s.light}>{pct(s.compliance_pct)}</Light></td><td>{s.overdue || ''}</td><td>{s.due_next_30}</td><td className="hide-sm">{s.mean_days_overdue || ''}</td><td className="hide-sm">{pct(s.evidence_completeness_pct)}</td></tr>
        ))}</tbody>
      </table></div>

      <div className="row" style={{ alignItems: 'flex-start' }}>
        <div className="grow">
          <h2>By jurisdiction</h2>
          <div className="wrap"><table className="t"><tbody>{d.by_jurisdiction.map((j: any) => (
            <tr key={j.jurisdiction}><td><Juris j={j.jurisdiction} /></td><td><Light l={j.light}>{pct(j.compliance_pct)}</Light></td><td>{j.overdue} overdue</td></tr>
          ))}</tbody></table></div>
          <h2>Open actions ageing</h2>
          <div className="cards">{Object.entries(d.actions.aging).map(([k, v]) => <div key={k} className="card kpi"><div className="v">{v as number}</div><div className="l">{k} days</div></div>)}</div>
        </div>
        <div className="grow">
          <h2>Audit scores</h2>
          <div className="wrap"><table className="t"><thead><tr><th>Doc no.</th><th>Site</th><th>Date</th><th>Score</th></tr></thead><tbody>
            {d.audits.map((a: any) => <tr key={a.id}><td><Link to={`/inspections/${a.id}`}>{a.doc_no}</Link></td><td>{a.site_id}</td><td>{a.conducted_on}</td><td>{a.score_yes}/{a.score_total} ({a.score_pct}%)</td></tr>)}
            {!d.audits.length && <tr><td colSpan={4} className="muted">No completed audits yet</td></tr>}
          </tbody></table></div>
        </div>
      </div>

      {module !== 'hse' && <>
        <h2>Fire</h2>
        <div className="cards">
          <div className="card kpi"><div className="v">{d.fire.extinguishers.done} / {d.fire.extinguishers.due}</div><div className="l">Extinguisher services done / due to date</div></div>
          <div className="card kpi"><div className="v">{d.fire.critical_defects_open}</div><div className="l">Critical defect notices open</div></div>
        </div>
        <StatusList title="Occupier statement / AFSS" items={d.fire.statements} />
      </>}
      {module !== 'fire' && <>
        <h2>HSE</h2>
        <StatusList title="OSHA 300A posting and submission" items={d.hse.osha_300a} />
        <StatusList title="Chemical register and SDS" items={d.hse.chemical_register} />
        <StatusList title="Electrical test & tag / RCD" items={d.hse.electrical_test_tag} />
      </>}
    </main>
  );
}

function StatusList({ title, items }: { title: string; items: any[] }) {
  if (!items.length) return null;
  return (
    <div className="card" style={{ marginTop: 10 }}>
      <b>{title}</b>
      <div className="row" style={{ marginTop: 6 }}>{items.slice(0, 16).map((i) => <span key={i.id} className="small">{i.site} {i.template} {i.due} <Status s={i.status} /></span>)}</div>
    </div>
  );
}
