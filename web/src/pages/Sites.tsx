import { useState } from 'react';
import { post, put } from '../api';
import { useApp } from '../main';
import { Juris, SHOW_SITE_FACTS, useRun } from '../ui';

// Installed-equipment flags used by config/template_rules.json. Systems the v0.2 pack models as site facts
// (sprinklers, hydrants, pumps, EWIS, lift, generator, asbestos, accommodation units…) are answered on the Site facts screen.
const FLAGS = ['has_fdas', 'fdas_monitored', 'has_hose_reels', 'has_stairwell_pressurisation', 'has_smoke_exhaust', 'has_fire_doors', 'has_fire_dampers',
  'has_generator', 'has_forklift', 'has_overhead_crane', 'has_lifting_equipment', 'has_aed', 'landlord_maintains_building'];

export function Sites() {
  const { sites, me, reloadSites } = useApp();
  return (
    <main>
      <h1>Sites and onboarding</h1>
      <p className="muted">Asset flags gate "where installed" tasks: a task with an asset condition is only scheduled when the flag is on. Turning a flag off retires untouched future tasks. Only the HSEQ Manager changes flags.</p>
      {sites.map((s) => <SiteCard key={s.id} s={s} hseq={me.hseq} reload={reloadSites} />)}
    </main>
  );
}

function SiteCard({ s, hseq, reload }: { s: any; hseq: boolean; reload: () => void }) {
  const [flags, setFlags] = useState<Record<string, boolean>>(s.asset_flags);
  const [d, setD] = useState({ address: s.address ?? '', building_class: s.building_class ?? '', floor_area_m2: s.floor_area_m2 ?? '', onboarding_complete: !!s.onboarding_complete });
  const [run, msg] = useRun();
  const dirty = JSON.stringify(flags) !== JSON.stringify(s.asset_flags);
  return (
    <div className="card" style={{ marginBottom: 12 }}>
      <div className="row" style={{ alignItems: 'center' }}>
        <h2 style={{ margin: 0 }}>{s.id} – {s.name}</h2><Juris j={s.jurisdiction} /><span className="muted small">{s.type} · {s.timezone} · compliance year starts month {s.compliance_year_start_month}</span>
        {!s.onboarding_complete && <span className="badge s-Due-soon">Asset survey pending</span>}
        <span className="grow" />
        <button className="primary" onClick={() => run(async () => { const r = await post(`/api/sites/${s.id}/generate`, {}); return r; }, 'Generated – existing tasks are never duplicated')}>Generate 12 months</button>
      </div>
      <div className="row">
        <div><label>Address</label><input value={d.address} onChange={(e) => setD({ ...d, address: e.target.value })} /></div>
        <div><label>Building class</label><input value={d.building_class} onChange={(e) => setD({ ...d, building_class: e.target.value })} /></div>
        <div><label>Floor area m²</label><input type="number" value={d.floor_area_m2} onChange={(e) => setD({ ...d, floor_area_m2: e.target.value })} /></div>
        <label style={{ display: 'flex', gap: 6, alignItems: 'center' }}><input type="checkbox" checked={d.onboarding_complete} onChange={(e) => setD({ ...d, onboarding_complete: e.target.checked })} /> Onboarding complete</label>
        <button onClick={() => run(async () => { await put(`/api/sites/${s.id}`, { ...d, floor_area_m2: d.floor_area_m2 === '' ? null : Number(d.floor_area_m2), onboarding_complete: d.onboarding_complete ? 1 : 0 }); reload(); }, 'Saved')}>Save details</button>
      </div>
      <label>Asset flags (installed equipment){SHOW_SITE_FACTS && <> – other systems are answered on <a href={`#/site-facts?site=${s.id}`}>Site facts</a></>}</label>
      <div className="row">{FLAGS.map((f) => (
        <label key={f} style={{ display: 'flex', gap: 4, alignItems: 'center', margin: 0, fontSize: 13, color: flags[f] ? 'var(--ink)' : undefined }}>
          <input type="checkbox" disabled={!hseq} checked={!!flags[f]} onChange={(e) => setFlags({ ...flags, [f]: e.target.checked })} /> {f.replace(/^has_/, '').replace(/_/g, ' ')}
        </label>
      ))}</div>
      {hseq && dirty && <p><button className="primary" onClick={() => run(async () => { const r = await put(`/api/sites/${s.id}`, { asset_flags: flags }); reload(); return r; }, 'Flags saved – press Generate to add newly applicable tasks')}>Save asset flags</button></p>}
      {msg}
    </div>
  );
}
