import { PublicClientApplication, type AccountInfo } from '@azure/msal-browser';

let devUserId: string | null = localStorage.getItem('devUserId');
let msal: PublicClientApplication | null = null;
let scope: string | null = null;

export interface AuthConfig { mode: 'dev' | 'entra'; tenantId: string | null; clientId: string | null; apiScope: string | null }

export async function initAuth(): Promise<AuthConfig> {
  const cfg = (await (await fetch('/api/auth/config')).json()) as AuthConfig;
  if (cfg.mode === 'entra' && cfg.clientId && cfg.tenantId) {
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

export async function headers(): Promise<Record<string, string>> {
  if (msal) {
    const account = msal.getAllAccounts()[0] as AccountInfo;
    const t = await msal.acquireTokenSilent({ account, scopes: scope ? [scope] : [] });
    return { Authorization: `Bearer ${t.accessToken}` };
  }
  return devUserId ? { 'x-user-id': devUserId } : {};
}

export async function api<T = any>(path: string, init: RequestInit & { json?: unknown } = {}): Promise<T> {
  const h: Record<string, string> = { ...(await headers()) };
  let body = init.body;
  if (init.json !== undefined) { h['Content-Type'] = 'application/json'; body = JSON.stringify(init.json); }
  const res = await fetch(path, { ...init, body, headers: { ...h, ...(init.headers as any) } });
  if (!res.ok) {
    const j = await res.json().catch(() => ({ error: res.statusText }));
    throw new Error(j.error ?? res.statusText);
  }
  const ct = res.headers.get('content-type') ?? '';
  return (ct.includes('json') ? res.json() : (res as any)) as T;
}

export const post = <T = any>(path: string, json: unknown = {}) => api<T>(path, { method: 'POST', json });
export const put = <T = any>(path: string, json: unknown) => api<T>(path, { method: 'PUT', json });
export const patch = <T = any>(path: string, json: unknown) => api<T>(path, { method: 'PATCH', json });

/** Downloads with auth header (xlsx/pdf). */
export async function download(path: string, fallbackName: string) {
  const res = await fetch(path, { headers: await headers() });
  if (!res.ok) throw new Error((await res.json().catch(() => ({ error: res.statusText }))).error);
  const blob = await res.blob();
  const name = /filename="([^"]+)"/.exec(res.headers.get('content-disposition') ?? '')?.[1] ?? fallbackName;
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

/** Opens an authenticated file (evidence, HTML report) in a new tab. */
export async function openFile(path: string) {
  const w = window.open('', '_blank');
  const res = await fetch(path, { headers: await headers() });
  const blob = await res.blob();
  if (w) w.location.href = URL.createObjectURL(blob);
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
