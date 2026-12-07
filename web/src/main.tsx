import React, { createContext, useContext, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { HashRouter, NavLink, Route, Routes } from 'react-router-dom';
import '@fontsource/montserrat/latin-400.css';
import '@fontsource/montserrat/latin-600.css';
import '@fontsource/montserrat/latin-700.css';
import './styles.css';
import { api, getDevUser, initAuth, LOCAL, setDevUser, type AuthConfig } from './api';
import { Dashboard } from './pages/Dashboard';
import { Tasks } from './pages/Tasks';
import { YearGrid } from './pages/YearGrid';
import { Inspections, InspectionRunner } from './pages/Inspections';
import { Audits, AuditRunner } from './pages/Audits';
import { Actions } from './pages/Actions';
import { Library } from './pages/Library';
import { Sites } from './pages/Sites';
import { SiteFacts } from './pages/SiteFacts';
import { Admin } from './pages/Admin';
import { SHOW_SITE_FACTS } from './ui';
import { Backup, BackupReminder, Setup } from './pages/Backup';
import { FileViewer } from './Viewer';
import { SyncChip, SyncWatcher } from './Sync';

export interface Me { user: { id: number; name: string; email: string }; roles: { site_id: string; role_code: string }[]; hseq: boolean; sites: string[] }
interface Ctx { me: Me; sites: any[]; site: string; setSite: (s: string) => void; module: string; setModule: (m: string) => void; reloadSites: () => void }
const AppCtx = createContext<Ctx>(null as any);
export const useApp = () => useContext(AppCtx);

function DevLogin({ onPick }: { onPick: () => void }) {
  const [users, setUsers] = useState<any[]>([]);
  useEffect(() => { fetch('/api/dev/users').then((r) => r.json()).then(setUsers); }, []);
  return (
    <main style={{ maxWidth: 640 }}>
      <h1>Aletek Compliance – Fire & HSE</h1>
      <div className="warn">Development sign-in. Production uses Microsoft Entra ID (set AUTH_MODE=entra). Pick a demo user to see the app with that person's role and site access.</div>
      <table className="t">
        <tbody>
          {users.map((u) => (
            <tr key={u.id} className="click" onClick={() => { setDevUser(String(u.id)); onPick(); }}>
              <td><b>{u.name}</b>{u.is_guest ? <span className="badge s-Not-started" style={{ marginLeft: 6 }}>guest</span> : null}</td>
              <td className="small muted">{u.roles.map((r: any) => `${r.role_code}@${r.site_id}`).join(', ')}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </main>
  );
}

function Shell() {
  const [cfg, setCfg] = useState<AuthConfig | null>(null);
  const [me, setMe] = useState<Me | null>(null);
  const [sites, setSites] = useState<any[]>([]);
  const [site, setSite] = useState(localStorage.getItem('site') ?? '');
  const [module, setModule] = useState(localStorage.getItem('module') ?? '');
  const [err, setErr] = useState('');
  const load = () => {
    api<Me>('/api/me').then(setMe).catch((e) => setErr(e.message));
    // a remembered site that has since been retired falls back to all sites
    api<any[]>('/api/sites').then((l) => { setSites(l); setSite((cur) => (cur && !l.some((x) => x.id === cur) ? '' : cur)); });
  };
  useEffect(() => { initAuth().then((c) => { setCfg(c); if (c.mode === 'local' ? !c.setup : c.mode === 'entra' || getDevUser()) load(); }).catch((e) => setErr(e.message)); }, []);
  useEffect(() => { localStorage.setItem('site', site); localStorage.setItem('module', module); }, [site, module]);
  if (!cfg) return <main>{err ? <div className="err">{err}</div> : 'Loading…'}</main>;
  if (cfg.mode === 'local' && cfg.setup) return <Setup onDone={() => { setCfg({ ...cfg, setup: false }); load(); }} />;
  if (cfg.mode === 'dev' && !getDevUser()) return <DevLogin onPick={load} />;
  if (err) return <main><div className="err">{err}</div>{cfg.mode === 'dev' && <button onClick={() => { setDevUser(null); location.reload(); }}>Switch user</button>}</main>;
  if (!me) return <main>Loading…</main>;
  const canAudit = me.hseq || me.roles.some((r) => r.role_code === 'INTERNAL_AUDITOR');
  return (
    <AppCtx.Provider value={{ me, sites, site, setSite, module, setModule, reloadSites: () => api('/api/sites').then(setSites) }}>
      <header className="top">
        <NavLink to="/" className="brand" aria-label="Aletek Compliance home"><img src="./aletek-logo.png" alt="Aletek" /><span>Compliance</span></NavLink>
        <nav>
          <NavLink to="/" end>Dashboard</NavLink>
          <NavLink to="/tasks">Tasks</NavLink>
          <NavLink to="/grid">Year grid</NavLink>
          <NavLink to="/inspections">Inspections</NavLink>
          {(canAudit || me.roles.some((r) => r.site_id === '*')) && <NavLink to="/audits">Internal audits</NavLink>}
          <NavLink to="/actions">Actions</NavLink>
          <NavLink to="/library">Library</NavLink>
          <NavLink to="/sites">Sites</NavLink>
          {SHOW_SITE_FACTS && <NavLink to="/site-facts">Site facts</NavLink>}
          {canAudit && <NavLink to="/admin">Admin</NavLink>}
          {LOCAL && <NavLink to="/backup">Backup</NavLink>}
        </nav>
        <div className="right">
          <select aria-label="Module" value={module} onChange={(e) => setModule(e.target.value)}>
            <option value="">Fire + HSE</option><option value="fire">Fire safety</option><option value="hse">HSE</option>
          </select>
          <select aria-label="Site" value={site} onChange={(e) => setSite(e.target.value)}>
            <option value="">All my sites</option>
            {sites.map((s) => <option key={s.id} value={s.id}>{s.id} – {s.name}</option>)}
          </select>
          {LOCAL && <SyncChip />}
          <span className="hide-sm">{me.user.name}</span>
          {cfg.mode === 'dev' && <button onClick={() => { setDevUser(null); location.hash = ''; location.reload(); }}>Switch user</button>}
        </div>
      </header>
      {LOCAL && <BackupReminder />}
      <Routes>
        <Route path="/" element={<Dashboard />} />
        <Route path="/tasks" element={<Tasks />} />
        <Route path="/grid" element={<YearGrid />} />
        <Route path="/inspections" element={<Inspections />} />
        <Route path="/inspections/:id" element={<InspectionRunner />} />
        <Route path="/audits" element={<Audits />} />
        <Route path="/audits/:id" element={<AuditRunner />} />
        <Route path="/actions" element={<Actions />} />
        <Route path="/library" element={<Library />} />
        <Route path="/sites" element={<Sites />} />
        {SHOW_SITE_FACTS && <Route path="/site-facts" element={<SiteFacts />} />}
        <Route path="/admin" element={<Admin />} />
        {LOCAL && <Route path="/backup" element={<Backup />} />}
      </Routes>
      <FileViewer />
      {LOCAL && <SyncWatcher />}
    </AppCtx.Provider>
  );
}

createRoot(document.getElementById('root')!).render(<React.StrictMode><HashRouter><Shell /></HashRouter></React.StrictMode>);

// Offline: keep the app's files on the device (on-device build only; sw.js is written by scripts/make-sw.mjs).
if (LOCAL && import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => { navigator.serviceWorker.register('./sw.js').catch(() => {}); });
}
