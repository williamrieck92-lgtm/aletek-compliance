// Two back ends behind one API:
//  - local (default): everything runs on this iPad/iPhone (src/local). No server, no login.
//  - server (VITE_BACKEND=server): the Express API with dev sign-in or Microsoft Entra ID.
import type { PublicClientApplication, AccountInfo } from '@azure/msal-browser';
import type { LocalFile } from './local/runtime';

export const LOCAL = import.meta.env.VITE_BACKEND !== 'server';
const local = () => import('./local/runtime');

let devUserId: string | null = localStorage.getItem('devUserId');
let msal: PublicClientApplication | null = null;
let scope: string | null = null;

export interface AuthConfig { mode: 'local' | 'dev' | 'entra'; tenantId: string | null; clientId: string | null; apiScope: string | null; setup?: boolean }

export async function initAuth(): Promise<AuthConfig> {
  if (LOCAL) {
    const state = await (await local()).boot();
    return { mode: 'local', tenantId: null, clientId: null, apiScope: null, setup: state === 'setup' };
  }
  const cfg = (await (await fetch('/api/auth/config')).json()) as AuthConfig;
  if (cfg.mode === 'entra' && cfg.clientId && cfg.tenantId) {
    const { PublicClientApplication } = await import('@azure/msal-browser');
    msal = new PublicClientApplication({ auth: { clientId: cfg.clientId, authority: `https://login.microsoftonline.com/${cfg.tenantId}`, redirectUri: location.origin } });
    await msal.initialize();
    await msal.handleRedirectPromise();
    scope = cfg.apiScope;
    if (!msal.getAllAccounts().length) await msal.loginRedirect({ scopes: scope ? [scope] : [] });
  }
  return cfg;
}

export function setDevUser(id: string | null) {
  devUserId = id;
  if (id) localStorage.setItem('devUserId', id);
  else localStorage.removeItem('devUserId');
}
export const getDevUser = () => devUserId;

async function headers(): Promise<Record<string, string>> {
  if (msal) {
    const account = msal.getAllAccounts()[0] as AccountInfo;
    const t = await msal.acquireTokenSilent({ account, scopes: scope ? [scope] : [] });
    return { Authorization: `Bearer ${t.accessToken}` };
  }
  return devUserId ? { 'x-user-id': devUserId } : {};
}

type Init = { method?: string; body?: BodyInit | null; json?: unknown };

/** One request, either back end. Returns parsed JSON or a file. */
async function request(path: string, init: Init = {}): Promise<{ json: unknown } | { file: LocalFile }> {
  const method = (init.method ?? 'GET').toUpperCase();
  if (LOCAL) return (await local()).handle(path, method, init.json !== undefined ? init.json : init.body);
  const h: Record<string, string> = await headers();
  let body = init.body;
  if (init.json !== undefined) { h['Content-Type'] = 'application/json'; body = JSON.stringify(init.json); }
  const res = await fetch(path, { method, body, headers: h });
  if (!res.ok) {
    const j = await res.json().catch(() => ({ error: res.statusText }));
    throw new Error(j.error ?? res.statusText);
  }
  const ct = res.headers.get('content-type') ?? '';
  if (ct.includes('json')) return { json: await res.json() };
  const name = /filename="([^"]+)"/.exec(res.headers.get('content-disposition') ?? '')?.[1] ?? path.split('/').pop()!.split('?')[0];
  return { file: { blob: await res.blob(), name, mime: ct } };
}

export async function api<T = any>(path: string, init: Init = {}): Promise<T> {
  const r = await request(path, init);
  return ('json' in r ? r.json : r.file) as T;
}

export const post = <T = any>(path: string, json: unknown = {}) => api<T>(path, { method: 'POST', json });
export const put = <T = any>(path: string, json: unknown) => api<T>(path, { method: 'PUT', json });
export const patch = <T = any>(path: string, json: unknown) => api<T>(path, { method: 'PATCH', json });

export async function getFile(path: string): Promise<LocalFile> {
  const r = await request(path);
  if (!('file' in r)) throw new Error('Expected a file');
  return r.file;
}

/**
 * Save or send a file. On iPhone/iPad the share sheet offers Save to Files, AirDrop, Mail and so on;
 * elsewhere it downloads.
 */
export async function saveFile(file: LocalFile | File) {
  const f = file instanceof File ? file : new File([file.blob], file.name, { type: file.mime });
  const nav = navigator as Navigator & { canShare?: (d: unknown) => boolean };
  if (nav.canShare?.({ files: [f] }) && matchMedia('(pointer: coarse)').matches) {
    try { await navigator.share({ files: [f], title: f.name }); return; } catch (e: any) { if (e?.name === 'AbortError') return; }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(f);
  a.download = f.name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}

export async function download(path: string) {
  await saveFile(await getFile(path));
}

/** Open a file (photo, certificate, report) in the in-app viewer. */
export async function openFile(path: string) {
  const f = await getFile(path);
  window.dispatchEvent(new CustomEvent('open-file', { detail: f }));
}

export async function upload(path: string, file: File, fields: Record<string, string>) {
  const fd = new FormData();
  fd.append('file', file);
  fd.append('client_last_modified', new Date(file.lastModified).toISOString());
  const captured = (file as File & { capturedOn?: string }).capturedOn;
  if (captured) fd.append('client_captured_on', captured);
  for (const [k, v] of Object.entries(fields)) if (v) fd.append(k, v);
  return api(path, { method: 'POST', body: fd });
}
