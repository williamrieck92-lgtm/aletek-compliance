import React, { useEffect, useState } from 'react';

export const cls = (s: string) => s.replace(/[ /]/g, '-');
export const Status = ({ s }: { s: string }) => <span className={`badge s-${cls(s)}`}>{s}</span>;
export const Prio = ({ p }: { p: string }) => <span className={`badge p-${p}`}>{p}</span>;
export const Verify = ({ note }: { note?: string | null }) => <span className="badge verify" title={note ?? 'Legal reference not yet verified'}>⚠ Verify</span>;
export const Juris = ({ j }: { j: string }) => <span className="badge juris">{j}</span>;
export const Light = ({ l, children }: { l: string; children?: React.ReactNode }) => <span className={`badge light-${l}`}>{children ?? l}</span>;

export function useLoad<T>(fn: () => Promise<T>, deps: unknown[]): [T | null, () => void, string] {
  const [data, setData] = useState<T | null>(null);
  const [err, setErr] = useState('');
  const [n, setN] = useState(0);
  useEffect(() => {
    let live = true;
    setErr('');
    fn().then((d) => live && setData(d)).catch((e) => live && setErr(e.message));
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, n]);
  return [data, () => setN((x) => x + 1), err];
}

export function Drawer({ onClose, children }: { onClose: () => void; children: React.ReactNode }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onClose]);
  return (
    <>
      <div className="drawer-bg" onClick={onClose} />
      <aside className="drawer" role="dialog" aria-modal="true">
        <button className="close" onClick={onClose} aria-label="Close">✕</button>
        {children}
      </aside>
    </>
  );
}

/** Runs an async action, showing its error inline. */
export function useRun(): [(fn: () => Promise<unknown>, okMsg?: string) => Promise<void>, React.ReactNode] {
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const run = async (fn: () => Promise<unknown>, okMsg?: string) => {
    setMsg(null);
    try { await fn(); if (okMsg) setMsg({ ok: true, text: okMsg }); } catch (e: any) { setMsg({ ok: false, text: e.message }); }
  };
  return [run, msg ? <div className={msg.ok ? 'ok' : 'err'}>{msg.text}</div> : null];
}

export const qs = (o: Record<string, string | number | undefined | null>) =>
  Object.entries(o).filter(([, v]) => v !== undefined && v !== null && v !== '').map(([k, v]) => `${k}=${encodeURIComponent(String(v))}`).join('&');

export const today = () => new Date().toISOString().slice(0, 10);
