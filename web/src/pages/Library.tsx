import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api, post, put } from '../api';
import { useApp } from '../main';
import { Drawer, FactBadge, SHOW_SITE_FACTS, Verify, freqText, qs, useLoad, useRun } from '../ui';

export function Library() {
  const { module, me } = useApp();
  const [params] = useSearchParams();
  const [verifyOnly, setVerifyOnly] = useState(params.get('verify') === '1');
  const [factOnly, setFactOnly] = useState(params.get('flag') === 'site_fact_needed');
  const [q, setQ] = useState('');
  const [rows, reload] = useLoad<any[]>(() => api(`/api/templates?${qs({ module, verify: verifyOnly ? '1' : '', flag: factOnly ? 'site_fact_needed' : '' })}`), [module, verifyOnly, factOnly]);
  const [sel, setSel] = useState<any>(null);
  const list = (rows ?? []).filter((r) => !q || `${r.id} ${r.title} ${r.legal_ref}`.toLowerCase().includes(q.toLowerCase()));
  return (
    <main>
      <h1>Compliance task library</h1>
      <div className="row">
        <div className="grow"><label>Search</label><input style={{ width: '100%' }} value={q} onChange={(e) => setQ(e.target.value)} placeholder="ID, title or reference" /></div>
        {SHOW_SITE_FACTS && <label style={{ display: 'flex', gap: 6, alignItems: 'center' }}><input type="checkbox" checked={factOnly} onChange={(e) => setFactOnly(e.target.checked)} /> Only site-fact-driven tasks</label>}
        <label style={{ display: 'flex', gap: 6, alignItems: 'center' }}><input type="checkbox" checked={verifyOnly} onChange={(e) => setVerifyOnly(e.target.checked)} /> Only ⚠ verify items</label>
      </div>
      <p className="muted small">{list.length} task(s). {me.hseq ? 'Click a row to edit (versioned) or clear a verify flag.' : 'Read-only – only the HSEQ Manager edits the library.'}</p>
      <div className="wrap"><table className="t">
        <thead><tr><th>ID</th><th>Task</th><th>Freq</th><th className="hide-sm">Legal / standard ref</th><th className="hide-sm">Role</th><th className="hide-sm">Sites</th><th>v</th></tr></thead>
        <tbody>{list.map((t) => (
          <tr key={t.id} className="click" onClick={() => setSel(t)}>
            <td>{t.id}</td>
            <td>{t.title} {t.verify_flag ? <Verify note={t.verify_note} /> : null} {t.flag === 'site_fact_needed' ? <FactBadge keys={t.site_fact_keys} /> : null} {t.asset_condition && <span className="badge s-Not-started" title="Only where installed">{t.asset_condition}</span>}</td>
            <td>{freqText(t)}</td><td className="hide-sm small">{t.legal_ref}</td><td className="hide-sm small">{t.role_code}</td><td className="hide-sm small">{t.sites.join(', ')}</td><td>{t.version}</td>
          </tr>
        ))}</tbody>
      </table></div>
      {sel && <TemplateDrawer t={sel} onClose={() => { setSel(null); reload(); }} />}
    </main>
  );
}

function TemplateDrawer({ t, onClose }: { t: any; onClose: () => void }) {
  const { me } = useApp();
  const [f, setF] = useState<any>({ ...t, sites: t.sites.join(',') });
  const [source, setSource] = useState('');
  const [run, msg] = useRun();
  const [versions] = useLoad<any[]>(() => api(`/api/templates/${t.id}/versions`), [t.id]);
  const ro = !me.hseq;
  const field = (k: string, label: string, type = 'text') => (
    <><label>{label}</label>{type === 'area' ? <textarea disabled={ro} value={f[k] ?? ''} onChange={(e) => setF({ ...f, [k]: e.target.value })} /> : <input disabled={ro} style={{ width: '100%' }} type={type} value={f[k] ?? ''} onChange={(e) => setF({ ...f, [k]: e.target.value })} />}</>
  );
  return (
    <Drawer onClose={onClose}>
      <p className="muted small">{t.id} · {t.module.toUpperCase()} · version {t.version}{t.last_reviewed_on ? ` · reviewed ${t.last_reviewed_on}` : ''}</p>
      <h2 style={{ marginTop: 0 }}>{t.title}</h2>
      {t.verify_flag ? <div className="warn"><Verify /> {t.verify_note}</div> : t.verify_source ? <div className="ok">Verified by {t.verified_by_name} on {t.verified_on?.slice(0, 10)} – source: {t.verify_source}</div> : null}
      {me.hseq && t.verify_flag ? (
        <div className="card">
          <b>Clear verify flag</b>
          <label>Source used to confirm (legislation + clause, specialist advice ref) *</label>
          <input style={{ width: '100%' }} value={source} onChange={(e) => setSource(e.target.value)} />
          <p><button className="primary" disabled={!source.trim()} onClick={() => run(async () => { await post(`/api/templates/${t.id}/clear-verify`, { source }); onClose(); })}>Mark verified</button></p>
        </div>
      ) : null}
      {field('title', 'Title')}
      {field('category', 'Category')}
      <div className="row">
        <div><label>Frequency</label><select disabled={ro} value={f.frequency_code} onChange={(e) => setF({ ...f, frequency_code: e.target.value })}>{['D', 'W', 'M', 'Q', '6M', 'A', '3Y', '5Y', '6Y', 'EVENT'].map((x) => <option key={x}>{x}</option>)}</select></div>
        <div><label>Anchor</label><select disabled={ro} value={f.anchor} onChange={(e) => setF({ ...f, anchor: e.target.value })}><option value="calendar">calendar period</option><option value="service">last service date</option><option value="fixed">fixed date</option></select></div>
        {f.anchor === 'fixed' && <><div><label>Month</label><input disabled={ro} type="number" min={1} max={12} value={f.fixed_month ?? ''} onChange={(e) => setF({ ...f, fixed_month: Number(e.target.value) })} /></div><div><label>Day</label><input disabled={ro} type="number" min={1} max={31} value={f.fixed_day ?? ''} onChange={(e) => setF({ ...f, fixed_day: Number(e.target.value) })} /></div></>}
      </div>
      {field('legal_ref', 'Legal / standard reference', 'area')}
      {field('role_code', 'Role')}
      {field('evidence_required', 'Evidence required')}
      <div className="row">
        <div><label>Min files</label><input disabled={ro} type="number" min={0} value={f.evidence_min_files} onChange={(e) => setF({ ...f, evidence_min_files: Number(e.target.value) })} /></div>
        <label><input disabled={ro} type="checkbox" checked={!!f.certificate_required} onChange={(e) => setF({ ...f, certificate_required: e.target.checked ? 1 : 0 })} /> Certificate with expiry</label>
        <label><input disabled={ro} type="checkbox" checked={!!f.statutory} onChange={(e) => setF({ ...f, statutory: e.target.checked ? 1 : 0 })} /> Statutory (date locked)</label>
        <label><input disabled={ro} type="checkbox" checked={!!f.requires_approval} onChange={(e) => setF({ ...f, requires_approval: e.target.checked ? 1 : 0 })} /> HSEQ approval to close</label>
        <label><input disabled={ro} type="checkbox" checked={!!f.active} onChange={(e) => setF({ ...f, active: e.target.checked ? 1 : 0 })} /> Active</label>
      </div>
      {field('sites', 'Sites (comma separated IDs)')}
      {field('asset_condition', 'Asset condition (e.g. has_sprinklers && fdas_monitored)')}
      {field('aims_doc_ref', 'AIMS document ref (e.g. ALK-SOP-046)')}
      {!t.verify_flag && me.hseq && <label><input type="checkbox" checked={!!f.verify_flag} onChange={(e) => setF({ ...f, verify_flag: e.target.checked ? 1 : 0 })} /> Flag for verification</label>}
      {f.verify_flag && !t.verify_flag ? field('verify_note', 'What needs verifying') : null}
      {msg}
      {me.hseq && <p><button className="primary" onClick={() => run(async () => {
        const body: any = {};
        for (const k of ['title', 'category', 'frequency_code', 'anchor', 'fixed_month', 'fixed_day', 'legal_ref', 'role_code', 'evidence_required', 'evidence_min_files', 'certificate_required', 'statutory', 'requires_approval', 'active', 'asset_condition', 'aims_doc_ref'])
          if (f[k] !== t[k]) body[k] = f[k] === '' ? null : f[k];
        if (f.sites !== t.sites.join(',')) body.sites = f.sites.split(',').map((s: string) => s.trim()).filter(Boolean);
        if (f.verify_flag && !t.verify_flag) { body.verify_flag = 1; body.verify_note = f.verify_note; }
        await put(`/api/templates/${t.id}`, body);
        onClose();
      })}>Save new version</button></p>}
      {versions && versions.length > 0 && <><h2>Version history</h2>{versions.map((v) => <div key={v.version} className="small muted">v{v.version} replaced {v.changed_on.slice(0, 10)} by {v.changed_by_name}</div>)}</>}
    </Drawer>
  );
}
