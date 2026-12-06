import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api, put } from '../api';
import { useApp } from '../main';
import { qs, useLoad, useRun } from '../ui';

/**
 * Site facts (SiteSetting). Each answer decides whether a task is generated and at which cadence.
 * Only the HSEQ Manager or a nominated SITE_FACT_ADMIN can answer, and must record a source.
 */
export function SiteFacts() {
  const { site } = useApp();
  const [params] = useSearchParams();
  const highlight = new Set((params.get('keys') ?? '').split(',').filter(Boolean));
  const [onlyOpen, setOnlyOpen] = useState(params.get('unanswered') === '1' || highlight.size > 0);
  const siteFilter = site || params.get('site') || '';
  const [rows, reload, err] = useLoad<any[]>(() => api(`/api/site-facts?${qs({ site: siteFilter, unanswered: onlyOpen ? 1 : '' })}`), [siteFilter, onlyOpen]);
  const [edit, setEdit] = useState<string | null>(null);
  const list = (rows ?? []).filter((r) => !highlight.size || highlight.has(r.key) || !onlyOpen);
  const open = (rows ?? []).filter((r) => r.needed).length;
  let lastSite = '';
  return (
    <main>
      <h1>Site facts</h1>
      <p className="muted small" style={{ maxWidth: 900 }}>
        These answers drive the schedule: whether a task applies at a site, which interval it runs at (e.g. test-and-tag by electrical environment) and who certifies.
        Until a fact is answered its tasks show as <span className="badge fact">Pending configuration</span> and stay out of compliance %. An unanswered fact is never treated as not applicable.
        Only the HSEQ Manager or a nominated site-fact admin can answer, and every answer needs a source. Catalogue: <code>docs/SITE_FACTS_NEEDED.md</code>.
      </p>
      <div className="row">
        <label style={{ display: 'flex', gap: 6, alignItems: 'center' }}><input type="checkbox" checked={onlyOpen} onChange={(e) => setOnlyOpen(e.target.checked)} /> Only unanswered</label>
        {highlight.size > 0 && <span className="small">Showing: {[...highlight].join(', ')} <a href="/site-facts">show all</a></span>}
      </div>
      {err && <div className="err">{err}</div>}
      <p className="muted small">{rows ? `${list.length} row(s) · ${open} unanswered${siteFilter ? ` at ${siteFilter}` : ''}` : 'Loading…'}</p>
      <div className="wrap"><table className="t">
        <thead><tr><th>Site</th><th>Question</th><th>Tasks</th><th>Answer</th><th className="hide-sm">Source</th><th></th></tr></thead>
        <tbody>{list.map((r) => {
          const id = `${r.site_id}|${r.key}`;
          const showSite = r.site_id !== lastSite;
          lastSite = r.site_id;
          return (
            <FactRow key={id} r={r} showSite={showSite} editing={edit === id} onEdit={() => setEdit(edit === id ? null : id)} onSaved={() => { setEdit(null); reload(); }} />
          );
        })}</tbody>
      </table></div>
    </main>
  );
}

function FactRow({ r, showSite, editing, onEdit, onSaved }: { r: any; showSite: boolean; editing: boolean; onEdit: () => void; onSaved: () => void }) {
  const cur: string = r.value ?? '';
  const curOpt = r.options.find((o: string) => cur === o || cur.startsWith(o + ':')) ?? '';
  const [opt, setOpt] = useState(curOpt);
  const [detail, setDetail] = useState(curOpt && cur.startsWith(curOpt + ':') ? cur.slice(curOpt.length + 1).trim() : r.options.length ? '' : cur);
  const [source, setSource] = useState('');
  const [run, msg] = useRun();
  const value = r.options.length ? (opt ? (detail.trim() ? `${opt}: ${detail.trim()}` : opt) : '') : detail.trim();
  return (
    <>
      <tr className={r.needed ? 'fact-row' : ''}>
        <td>{showSite ? <b>{r.site_id}</b> : ''}</td>
        <td><span className="muted small">{r.key}{r.kind === 'setting' ? ' · setting' : ''}</span><br />{r.question}{r.notes && <div className="muted small">{r.notes}</div>}</td>
        <td className="small">{r.tasks.join(', ')}{r.pending_tasks ? <div className="badge fact">{r.pending_tasks} pending</div> : null}</td>
        <td>{r.needed ? <span className="badge fact">Not answered{cur ? ` (${cur})` : ''}</span> : <b>{cur}</b>}</td>
        <td className="hide-sm small">{r.source ? <>{r.source}<div className="muted">{r.answered_by_name} · {r.answered_on?.slice(0, 10)}</div></> : ''}</td>
        <td>{r.can_edit && <button onClick={onEdit}>{editing ? 'Cancel' : r.needed ? 'Answer' : 'Change'}</button>}</td>
      </tr>
      {editing && (
        <tr className="fact-row"><td></td><td colSpan={5}>
          <div className="row">
            {r.options.length > 0 && <div><label>Answer</label><select value={opt} onChange={(e) => setOpt(e.target.value)}><option value="">– choose –</option>{r.options.map((o: string) => <option key={o}>{o}</option>)}</select></div>}
            <div className="grow"><label>{r.options.length ? 'Detail (name, licence no., list…) – optional' : 'Answer'}</label><input style={{ width: '100%' }} value={detail} onChange={(e) => setDetail(e.target.value)} /></div>
          </div>
          <label>Source * (document, inspection, person and date)</label>
          <input style={{ width: '100%' }} value={source} onChange={(e) => setSource(e.target.value)} placeholder="e.g. Lease clause 14.2, checked by W. Rieck 2026-12-06" />
          <div className="row" style={{ marginTop: 8 }}>
            <button className="primary" disabled={!value || !source.trim()} onClick={() => run(async () => {
              const res = await put(`/api/site-facts/${r.site_id}/${r.key}`, { value, source });
              alert(`Saved. Schedule updated for ${r.site_id}: ${res.generate.created} instance(s) created, ${res.generate.pending} still pending.`);
              onSaved();
            })}>Save answer</button>
          </div>
          {msg}
        </td></tr>
      )}
    </>
  );
}
