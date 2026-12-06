import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { saveFile } from './api';
import type { SyncStatus, Remote } from './local/sync';
import { CLOUD } from './cloud-config';

const rt = () => import('./local/runtime');
const when = (iso?: string | null) => (iso ? new Date(iso).toLocaleString() : 'never');

export function useSyncStatus(): SyncStatus | null {
  const [s, setS] = useState<SyncStatus | null>(null);
  useEffect(() => {
    rt().then((r) => setS(r.sync.getStatus()));
    const on = (e: Event) => setS({ ...(e as CustomEvent<SyncStatus>).detail });
    window.addEventListener('sync-status', on);
    return () => window.removeEventListener('sync-status', on);
  }, []);
  return s;
}

/** Small status in the header. Hidden when sync isn't set up. */
export function SyncChip() {
  const s = useSyncStatus();
  if (!s || s.state === 'off') return null;
  const text: Record<string, string> = {
    idle: s.pending ? '☁ Changes waiting' : '☁ Synced', syncing: '☁ Syncing…', offline: '☁ Offline – will sync', conflict: '⚠ Sync: choose a copy',
    'signed-out': '⚠ Sync: sign in', error: '⚠ Sync problem',
  };
  const bad = ['conflict', 'signed-out', 'error'].includes(s.state);
  return (
    <Link to="/backup" className={`sync-chip${bad ? ' bad' : ''}`} title={s.message ?? `Last sync ${when(s.last_sync)}`}>{text[s.state]}</Link>
  );
}

/** Reload the screens when another device's data has been pulled in, and ask the user when both changed. */
export function SyncWatcher() {
  const s = useSyncStatus();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  useEffect(() => {
    const reload = () => location.reload();
    window.addEventListener('data-replaced', reload);
    return () => window.removeEventListener('data-replaced', reload);
  }, []);
  if (s?.state !== 'conflict') return null;
  const r = s.remote;
  const act = async (fn: () => Promise<unknown>) => { setBusy(true); setErr(''); try { await fn(); } catch (e: any) { setErr(e.message); } setBusy(false); };
  return (
    <div className="viewer" style={{ background: 'rgba(0,0,0,.6)', alignItems: 'center', justifyContent: 'center' }} role="dialog" aria-modal="true">
      <div className="card" style={{ maxWidth: 520, margin: 16 }}>
        <h2 style={{ marginTop: 0 }}>Two copies have changed</h2>
        <p>This device has changes that aren't in the cloud, and the cloud has newer changes{r?.device ? ` from ${r.device}` : ''}{r?.updated_at ? ` (${when(r.updated_at)})` : ''}. Pick which copy to keep.</p>
        <div className="row">
          <button className="primary" disabled={busy} onClick={() => act(async () => (await rt()).sync.resolveKeepDevice())}>Keep this device's copy</button>
          <button disabled={busy} onClick={() => act(async () => {
            const m = await rt();
            await saveFile(await m.makeBackup()); // safety copy of what this device had
            await m.sync.resolveUseCloud();
          })}>Use the cloud copy</button>
        </div>
        <p className="small muted">Keeping this device's copy makes it the newest cloud version; the cloud's copy stays as a recovery point (Backup → Cloud sync). Using the cloud copy saves a backup file of this device first.</p>
        {err && <div className="err">{err}</div>}
      </div>
    </div>
  );
}

export function ConnectForm({ onConnected, cta = 'Connect' }: { onConnected: (password: string, cfg: { url: string; anonKey: string; email: string }) => Promise<void>; cta?: string }) {
  const [f, setF] = useState({ url: CLOUD.url, anonKey: CLOUD.anonKey, email: '', password: '' });
  const [custom, setCustom] = useState(!CLOUD.url);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const go = async () => {
    setBusy(true); setErr('');
    try { await onConnected(f.password, { url: f.url, anonKey: f.anonKey, email: f.email }); } catch (e: any) { setErr(e.message); }
    setBusy(false);
  };
  return (
    <>
      {custom ? <>
        <label>Supabase project URL</label><input value={f.url} onChange={(e) => setF({ ...f, url: e.target.value })} placeholder="https://xxxx.supabase.co" autoCapitalize="off" autoCorrect="off" />
        <label>Supabase anon (public) key</label><input value={f.anonKey} onChange={(e) => setF({ ...f, anonKey: e.target.value })} placeholder="eyJ…" autoCapitalize="off" autoCorrect="off" />
      </> : <p className="small muted" style={{ margin: '6px 0 0' }}>Project: {f.url.replace('https://', '')} · <a href="#" onClick={(e) => { e.preventDefault(); setCustom(true); }}>use a different project</a></p>}
      <label>Email</label><input type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} autoComplete="username" autoCapitalize="off" />
      <label>Password</label><input type="password" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} autoComplete="current-password" />
      <div style={{ marginTop: 10 }}><button className="primary" disabled={busy || !f.url || !f.anonKey || !f.email || !f.password} onClick={go}>{busy ? 'Connecting…' : cta}</button></div>
      {err && <div className="err">{err}</div>}
    </>
  );
}

/** Card on the Backup page. */
export function CloudSyncCard() {
  const s = useSyncStatus();
  const [cfg, setCfg] = useState<{ url: string; email: string } | null>(null);
  const [device, setDevice] = useState('');
  const [versions, setVersions] = useState<{ version: number }[] | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const refresh = () => rt().then((r) => { setCfg(r.sync.config()); setDevice(r.sync.deviceLabel()); });
  useEffect(() => { refresh(); }, [s?.state]);
  const run = async (fn: () => Promise<unknown>, ok?: string) => { setMsg(null); try { await fn(); if (ok) setMsg({ ok: true, text: ok }); } catch (e: any) { setMsg({ ok: false, text: e.message }); } };

  if (!s) return null;
  if (s.state === 'off' || !cfg) return (
    <div className="card">
      <b>Cloud sync (Supabase)</b>
      <p className="small muted">Keeps this device, your other iPhone/iPad and your PC on the same data. Works offline and catches up when there's signal. Set up the Supabase project once (see <i>docs/SUPABASE_SETUP.md</i> in the repo), then connect each device here.</p>
      <ConnectForm onConnected={async (pw, c) => {
        const m = await rt();
        const remote: Remote | null = await m.sync.connect(c, pw);
        await m.sync.syncNow().catch(() => {});
        setMsg({ ok: true, text: remote ? 'Connected. The cloud already had data – check the prompt if one appears.' : 'Connected. This device\'s data is now in the cloud.' });
        refresh();
      }} />
      {msg && <div className={msg.ok ? 'ok' : 'err'}>{msg.text}</div>}
    </div>
  );
  return (
    <div className="card">
      <b>Cloud sync (Supabase)</b>
      <p className="small">Signed in as <b>{cfg.email}</b> · this device: {device}<br />Status: <b>{s.state === 'idle' ? (s.pending ? 'changes waiting' : 'up to date') : s.state}</b>{s.message ? ` – ${s.message}` : ''} · last sync {when(s.last_sync)}</p>
      {s.state === 'signed-out' && <ConnectForm cta="Sign in again" onConnected={async (pw) => { const m = await rt(); const c = m.sync.config()!; await m.sync.connect({ ...c, anonKey: c.anonKey }, pw); await m.sync.syncNow().catch(() => {}); }} />}
      <div className="row" style={{ marginTop: 8 }}>
        <button className="primary" onClick={() => run(async () => { const r = await (await rt()).sync.syncNow(); return r; }, 'Sync finished')}>Sync now</button>
        <button onClick={() => run(async () => setVersions(await (await rt()).sync.listVersions()))}>Recovery points…</button>
        <button className="danger" onClick={() => { if (confirm('Stop syncing this device? Its data stays on the device and in the cloud.')) run(async () => { await (await rt()).sync.disconnect(); refresh(); }, 'Sync turned off on this device'); }}>Disconnect this device</button>
      </div>
      {versions && (
        <div style={{ marginTop: 10 }}>
          <p className="small muted">The cloud keeps the last 10 versions. Loading one replaces this device's data and becomes the newest version on every device.</p>
          <table className="t"><tbody>{versions.map((v, i) => (
            <tr key={v.version}><td>Version {v.version}{i === 0 ? ' (current)' : ''}</td><td>{i > 0 && <button onClick={() => { if (confirm(`Replace all data with version ${v.version}?`)) run(async () => (await rt()).sync.restoreVersion(v.version), `Version ${v.version} loaded`); }}>Load this version</button>}</td></tr>
          ))}</tbody></table>
        </div>
      )}
      {msg && <div className={msg.ok ? 'ok' : 'err'}>{msg.text}</div>}
    </div>
  );
}
