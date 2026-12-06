import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { saveFile } from '../api';
import { useRun } from '../ui';
import { CloudSyncCard, ConnectForm } from '../Sync';

const rt = () => import('../local/runtime');
const days = (iso: string | null) => (iso ? Math.floor((Date.now() - Date.parse(iso)) / 86400000) : null);
const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString() : 'never');

function RestoreButton({ label = 'Restore from a backup file…' }: { label?: string }) {
  const [run, msg] = useRun();
  const pick = (list: FileList | null) => {
    const file = list?.[0];
    if (!file) return;
    if (!confirm('Restoring replaces everything on this device (tasks, inspections, actions, photos) with the backup. Continue?')) return;
    run(async () => {
      const r = await (await rt()).restoreBackup(file);
      alert(`Restored the backup from ${when(r.created)} with ${r.files} photos/files. The app will now reload.`);
      location.hash = '';
      location.reload();
    });
  };
  return (
    <>
      <label className="button-like">
        {label}
        <input type="file" accept=".zip,application/zip" hidden onChange={(e) => { pick(e.target.files); e.target.value = ''; }} />
      </label>
      {msg}
    </>
  );
}

/** First run on a device. */
export function Setup({ onDone }: { onDone: () => void }) {
  const [name, setName] = useState('');
  const [examples, setExamples] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const start = async () => {
    setBusy(true);
    setErr('');
    try { await (await rt()).setup(name, examples); onDone(); } catch (e: any) { setErr(e.message); setBusy(false); }
  };
  return (
    <main style={{ maxWidth: 560 }}>
      <h1>Aletek Compliance – Fire & HSE</h1>
      <p>Everything is kept on this device. No account or internet connection needed once the app is installed.</p>
      <div className="card">
        <b>Start fresh</b>
        <label>Your name (shown on inspections and sign-offs)</label>
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Name" autoComplete="name" />
        <label style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 10 }}>
          <input type="checkbox" checked={examples} onChange={(e) => setExamples(e.target.checked)} style={{ width: 'auto' }} />
          Load the two example audits (Bundaberg fire, Mackay HSE)
        </label>
        <p className="small muted">Loads the task library, the 8 sites and 12 months of scheduled tasks. Takes a few seconds.</p>
        <button className="primary" disabled={busy || !name.trim()} onClick={start}>{busy ? 'Setting up…' : 'Start'}</button>
        {err && <div className="err">{err}</div>}
      </div>
      <div className="card">
        <b>Using cloud sync on another device?</b>
        <p className="small muted">Sign in with the same Supabase details to bring that device's data here. It stays in sync from then on.</p>
        <ConnectForm cta="Sign in and load my data" onConnected={async (pw, c) => { await (await rt()).setupFromCloud(c, pw); onDone(); }} />
      </div>
      <div className="card">
        <b>Already using it on another device?</b>
        <p className="small muted">Make a backup on that device (Backup → Make backup → Save to Files or AirDrop), then pick the file here.</p>
        <RestoreButton label="Restore from a backup file…" />
      </div>
      <p className="small muted">On iPhone/iPad: open this page in Safari, tap Share → Add to Home Screen, then always use the home-screen icon. Safari tabs and the home-screen app keep separate data.</p>
    </main>
  );
}

export function BackupReminder() {
  const [last, setLast] = useState<string | null | undefined>(undefined);
  useEffect(() => {
    const check = () => {
      rt().then(async (r) => {
        const st = r.sync.getStatus();
        // with cloud sync working, the records aren't only on this device: no nagging
        const syncedRecently = st.state !== 'off' && !!st.last_sync && Date.now() - Date.parse(st.last_sync) < 7 * 86400000;
        setLast(syncedRecently ? new Date().toISOString() : (await r.backupInfo()).last);
      }).catch(() => {});
    };
    check();
    window.addEventListener('backup-made', check);
    window.addEventListener('sync-status', check);
    return () => { window.removeEventListener('backup-made', check); window.removeEventListener('sync-status', check); };
  }, []);
  const d = days(last ?? null);
  if (last === undefined || (d !== null && d < 7)) return null;
  return (
    <div className="warn" style={{ margin: '8px 16px 0' }}>
      {last ? `Last backup ${d} days ago.` : 'No backup yet.'} Your records live only on this device. <Link to="/backup">Make a backup</Link>.
    </div>
  );
}

export function Backup() {
  const [info, setInfo] = useState<{ last: string | null; files: number } | null>(null);
  const [store, setStore] = useState<{ used?: number; quota?: number; persisted?: boolean }>({});
  const [run, msg] = useRun();
  const refresh = () => {
    rt().then((r) => r.backupInfo()).then(setInfo);
    Promise.all([navigator.storage?.estimate?.(), navigator.storage?.persisted?.()]).then(([e, p]) => setStore({ used: e?.usage, quota: e?.quota, persisted: p })).catch(() => {});
  };
  useEffect(refresh, []);
  const mb = (n?: number) => (n === undefined ? '?' : `${(n / 1048576).toFixed(n > 1e9 ? 0 : 1)} MB`);
  return (
    <main style={{ maxWidth: 760 }}>
      <h1>Backup and sync</h1>
      <div className="card">
        <b>Make a backup</b>
        <p className="small muted">One .zip file with every record and photo. Save it to iCloud Drive (Files), AirDrop it, or email it to yourself. Do this weekly and before any iOS update or app reset.</p>
        <p className="small">Last backup: <b>{when(info?.last ?? null)}</b> · {info?.files ?? '…'} photos/files on this device · storage used {mb(store.used)}{store.persisted === false ? ' · iOS may clear this storage if the device runs low on space – keep backups' : ''}</p>
        <button className="primary" onClick={() => run(async () => { const f = await (await rt()).makeBackup(); await saveFile(f); refresh(); window.dispatchEvent(new Event('backup-made')); }, 'Backup made')}>Make backup</button>
        {msg}
      </div>
      <CloudSyncCard />
      <div className="card">
        <b>Restore</b>
        <p className="small muted">Replaces all data on this device with the backup. With cloud sync on, the restored data then goes to the cloud and your other devices. Without cloud sync, this is how you move work between devices: back up on one, restore on the other (no merge – the last restore wins).</p>
        <RestoreButton />
      </div>
    </main>
  );
}
