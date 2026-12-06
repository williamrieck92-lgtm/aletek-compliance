// Cloud sync to the user's own Supabase project (free tier). Local-first: the device keeps working offline;
// this copies the whole database (gzipped) and every photo to Supabase Storage and keeps a version number in
// one Postgres row. The version row is updated with a compare-and-set, so two devices can't overwrite each
// other silently: a device that changed data while another device synced gets a conflict and the user chooses.
// The last 10 database versions stay in Storage as recovery points.
import { gzipSync, gunzipSync } from 'fflate';
import { idbGet, idbPut, idbKeys } from './idb';

const BUCKET = 'sync';
const KEEP_VERSIONS = 10;

export interface SyncConfig { url: string; anonKey: string; email: string }
interface Session { access_token: string; refresh_token: string; expires_at: number; user_id: string }
interface Meta {
  base: number; seq: number; pushed_seq: number; last_sync: string | null; device: string;
  /** edits made by the user (as opposed to the automatic daily schedule roll), pending upload */
  user_seq: number; pushed_user_seq: number;
}
export interface Remote { version: number; updated_at: string; device: string | null; db_path: string }
export type SyncState = 'off' | 'idle' | 'syncing' | 'offline' | 'conflict' | 'signed-out' | 'error';
export interface SyncStatus { state: SyncState; message?: string; last_sync: string | null; pending: boolean; remote?: Remote | null }

export interface Hooks {
  exportDb(): Promise<Uint8Array>;
  /** Replace the device's database with these bytes. */
  replaceDb(bytes: Uint8Array): Promise<void>;
  /** Storage keys (without "idb:") of every file the current database refers to. */
  referencedFiles(): string[];
  /** True when this device already holds records (set up, or restored). */
  hasData(): boolean;
}

class SyncError extends Error { constructor(public status: number, msg: string) { super(msg); } }
const isOffline = (e: unknown) => e instanceof TypeError || (e as Error)?.name === 'AbortError';

let hooks: Hooks;
let cfg: SyncConfig | null = null;
let session: Session | null = null;
let meta: Meta;
let status: SyncStatus = { state: 'off', last_sync: null, pending: false };
let running: Promise<unknown> | null = null;

const deviceName = () => {
  const ua = navigator.userAgent;
  const kind = /iPad/.test(ua) || (navigator.maxTouchPoints > 1 && /Macintosh/.test(ua)) ? 'iPad'
    : /iPhone/.test(ua) ? 'iPhone' : /Windows/.test(ua) ? 'Windows PC' : /Mac/.test(ua) ? 'Mac' : /Android/.test(ua) ? 'Android' : 'Device';
  return `${kind} ${Math.random().toString(36).slice(2, 6)}`;
};

function setStatus(s: Partial<SyncStatus>) {
  status = { ...status, ...s, last_sync: meta?.last_sync ?? null, pending: !!meta && meta.seq > meta.pushed_seq };
  window.dispatchEvent(new CustomEvent('sync-status', { detail: status }));
}
export const getStatus = () => status;
export const enabled = () => !!cfg;
export const config = () => cfg;
export const deviceLabel = () => meta?.device ?? '';
const saveMeta = () => idbPut('kv', 'sync_meta', meta);

export async function init(h: Hooks) {
  hooks = h;
  cfg = (await idbGet<SyncConfig>('kv', 'sync_config')) ?? null;
  session = (await idbGet<Session>('kv', 'sync_session')) ?? null;
  meta = { base: 0, seq: 0, pushed_seq: 0, last_sync: null, device: deviceName(), user_seq: 0, pushed_user_seq: 0, ...((await idbGet<Meta>('kv', 'sync_meta')) ?? {}) };
  setStatus({ state: !cfg ? 'off' : !session ? 'signed-out' : 'idle' });
}

// ---------- HTTP ----------
const base = () => cfg!.url.replace(/\/+$/, '');
const enc = (p: string) => p.split('/').map(encodeURIComponent).join('/');

async function call(path: string, init: RequestInit = {}, auth = true): Promise<Response> {
  const h = new Headers(init.headers);
  h.set('apikey', cfg!.anonKey);
  if (auth) h.set('Authorization', `Bearer ${await token()}`);
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), 30000);
  try {
    const res = await fetch(base() + path, { ...init, headers: h, signal: ctl.signal });
    if (!res.ok) {
      const body = await res.text().catch(() => '');
      let msg = body;
      try { const j = JSON.parse(body); msg = j.error_description || j.msg || j.message || j.error || body; } catch { /* text */ }
      throw new SyncError(res.status, `${res.status} ${msg}`.trim());
    }
    return res;
  } finally { clearTimeout(t); }
}

async function storeSession(j: any) {
  session = { access_token: j.access_token, refresh_token: j.refresh_token, expires_at: j.expires_at ?? Math.floor(Date.now() / 1000) + (j.expires_in ?? 3600), user_id: j.user?.id };
  await idbPut('kv', 'sync_session', session);
}

async function token(): Promise<string> {
  if (!session) throw new SyncError(401, 'Not signed in');
  if (session.expires_at - 60 > Date.now() / 1000) return session.access_token;
  try {
    const r = await call('/auth/v1/token?grant_type=refresh_token', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ refresh_token: session.refresh_token }) }, false);
    const j = await r.json();
    await storeSession({ ...j, user: j.user ?? { id: session.user_id } });
    return session.access_token;
  } catch (e) {
    if (e instanceof SyncError && (e.status === 400 || e.status === 401)) { session = null; await idbPut('kv', 'sync_session', null); setStatus({ state: 'signed-out', message: 'Sign in again to keep syncing' }); }
    throw e;
  }
}

async function getRemote(): Promise<Remote | null> {
  const r = await call('/rest/v1/sync_state?select=version,updated_at,device,db_path');
  const rows = (await r.json()) as Remote[];
  return rows[0] ?? null;
}
const upload = (path: string, data: Uint8Array, mime: string) =>
  call(`/storage/v1/object/${BUCKET}/${enc(path)}`, { method: 'POST', headers: { 'Content-Type': mime, 'x-upsert': 'true' }, body: data as BodyInit });
const download = async (path: string) => new Uint8Array(await (await call(`/storage/v1/object/authenticated/${BUCKET}/${enc(path)}`)).arrayBuffer());
async function listDb(): Promise<string[]> {
  const r = await call(`/storage/v1/object/list/${BUCKET}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ prefix: `${session!.user_id}/db/`, limit: 1000, sortBy: { column: 'name', order: 'desc' } }) });
  return ((await r.json()) as { name: string }[]).map((o) => o.name).filter((n) => n.endsWith('.sqlite.gz')).sort().reverse();
}
const remove = (paths: string[]) => paths.length ? call(`/storage/v1/object/${BUCKET}`, { method: 'DELETE', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ prefixes: paths }) }) : Promise.resolve();
const filePath = (key: string) => `${session!.user_id}/files/${key}`;
const dbPath = (v: number) => `${session!.user_id}/db/${String(v).padStart(8, '0')}.sqlite.gz`;

// ---------- connect ----------
/** Sign in and remember the project on this device. Returns what is in the cloud (null if nothing yet). */
export async function connect(c: SyncConfig, password: string): Promise<Remote | null> {
  cfg = { url: c.url.trim().replace(/\/+$/, ''), anonKey: c.anonKey.trim(), email: c.email.trim() };
  if (!/^https:\/\//.test(cfg.url) && !/^http:\/\/localhost/.test(cfg.url)) throw new Error('The project URL should start with https://');
  try {
    const r = await call('/auth/v1/token?grant_type=password', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: cfg.email, password }) }, false);
    await storeSession(await r.json());
  } catch (e) {
    cfg = null;
    if (isOffline(e)) throw new Error('Could not reach Supabase. Check the URL and your connection.');
    throw new Error(e instanceof SyncError && e.status === 400 ? 'Email or password not accepted' : (e as Error).message);
  }
  await idbPut('kv', 'sync_config', cfg);
  meta.base = 0; // a fresh link: compare with whatever the cloud has
  // A device that already holds records counts as changed, so if the cloud also has data the user is asked
  // which to keep; it is never overwritten silently.
  meta.seq = hooks.hasData() ? meta.pushed_seq + 1 : meta.pushed_seq;
  meta.user_seq = hooks.hasData() ? meta.pushed_user_seq + 1 : meta.pushed_user_seq;
  await saveMeta();
  setStatus({ state: 'idle', message: undefined });
  return getRemote();
}

export async function disconnect() {
  cfg = null; session = null;
  await idbPut('kv', 'sync_config', null); await idbPut('kv', 'sync_session', null);
  meta.base = 0; await saveMeta();
  setStatus({ state: 'off', message: undefined });
}

/** Called after every change to the device's data. auto = the daily schedule roll, which every device can redo itself. */
export function noteChange(auto = false) {
  if (!meta) return;
  meta.seq++;
  if (!auto) meta.user_seq++;
  saveMeta();
  setStatus({});
  if (cfg) schedulePush();
}
let pushTimer: ReturnType<typeof setTimeout> | null = null;
function schedulePush(ms = 8000) {
  if (pushTimer) clearTimeout(pushTimer);
  pushTimer = setTimeout(() => { syncNow().catch(() => {}); }, ms);
}

// ---------- sync ----------
/** Pull if the cloud is newer, push if this device has changes; conflict if both. */
export function syncNow(): Promise<'pulled' | 'pushed' | 'current' | 'conflict' | 'off'> {
  if (!running) running = run().finally(() => { running = null; });
  return running as Promise<any>;
}

async function run(): Promise<'pulled' | 'pushed' | 'current' | 'conflict' | 'off'> {
  if (!cfg || !session) return 'off';
  if (status.state === 'conflict') return 'conflict';
  setStatus({ state: 'syncing', message: undefined });
  try {
    const remote = await getRemote();
    const dirty = meta.seq > meta.pushed_seq;
    const userDirty = meta.user_seq > meta.pushed_user_seq;
    if (!remote && meta.base !== 0) { meta.base = 0; if (hooks.hasData()) { meta.seq = Math.max(meta.seq, meta.pushed_seq + 1); meta.user_seq = Math.max(meta.user_seq, meta.pushed_user_seq + 1); } } // cloud emptied: upload again
    const remoteV = remote?.version ?? 0;
    let out: 'pulled' | 'pushed' | 'current' | 'conflict' = 'current';
    if (remoteV !== meta.base) {
      // only the user's own edits conflict; an automatic schedule roll is redone after the pull
      if (userDirty) { setStatus({ state: 'conflict', remote }); return 'conflict'; }
      await pull(remote!);
      out = 'pulled';
    } else if (dirty) {
      out = (await push(remote)) ? 'pushed' : 'conflict';
      if (out === 'conflict') return out;
    }
    meta.last_sync = new Date().toISOString();
    await saveMeta();
    setStatus({ state: 'idle', remote });
    if (meta.seq > meta.pushed_seq) schedulePush(2000); // changes made while this sync ran
    return out;
  } catch (e) {
    if (status.state === 'signed-out') return 'off';
    setStatus(isOffline(e) ? { state: 'offline', message: 'No connection – changes will sync later' } : { state: 'error', message: (e as Error).message });
    throw e;
  }
}

async function pull(remote: Remote) {
  const bytes = gunzipSync(await download(remote.db_path));
  await hooks.replaceDb(bytes);
  meta.base = remote.version;
  meta.pushed_seq = meta.seq;
  meta.pushed_user_seq = meta.user_seq;
  await saveMeta();
  fetchMissingFiles().catch(() => {});
}

/** Returns false on a lost race (another device synced first): status becomes conflict. */
async function push(remote: Remote | null): Promise<boolean> {
  const seqAtExport = meta.seq;
  const userSeqAtExport = meta.user_seq;
  const bytes = await hooks.exportDb();
  await uploadNewFiles();
  const next = (remote?.version ?? 0) + 1;
  const path = dbPath(next);
  await upload(path, gzipSync(bytes, { level: 6 }), 'application/gzip');
  const row = { version: next, updated_at: new Date().toISOString(), device: meta.device, db_path: path };
  let won: boolean;
  if (!remote) {
    try {
      await call('/rest/v1/sync_state', { method: 'POST', headers: { 'Content-Type': 'application/json', Prefer: 'return=representation' }, body: JSON.stringify({ user_id: session!.user_id, ...row }) });
      won = true;
    } catch (e) { if (e instanceof SyncError && e.status === 409) won = false; else throw e; }
  } else {
    const r = await call(`/rest/v1/sync_state?user_id=eq.${session!.user_id}&version=eq.${remote.version}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json', Prefer: 'return=representation' }, body: JSON.stringify(row) });
    won = ((await r.json()) as unknown[]).length === 1;
  }
  if (!won) {
    await remove([path]).catch(() => {});
    setStatus({ state: 'conflict', remote: await getRemote() });
    return false;
  }
  meta.base = next;
  meta.pushed_seq = seqAtExport;
  meta.pushed_user_seq = userSeqAtExport;
  await saveMeta();
  prune().catch(() => {});
  return true;
}

async function prune() {
  const names = await listDb();
  await remove(names.slice(KEEP_VERSIONS).map((n) => `${session!.user_id}/db/${n}`));
}

async function syncedFiles(): Promise<Set<string>> { return new Set((await idbGet<string[]>('kv', 'sync_files')) ?? []); }

async function uploadNewFiles() {
  const done = await syncedFiles();
  for (const key of await idbKeys('files')) {
    if (done.has(key)) continue;
    const f = await idbGet<{ data: Uint8Array; mime: string }>('files', key);
    if (!f) continue;
    await upload(filePath(key), f.data, f.mime);
    done.add(key);
    await idbPut('kv', 'sync_files', [...done]);
  }
}

/** After a pull: copy down photos/files this device doesn't have yet, so they're there offline. */
export async function fetchMissingFiles() {
  const have = new Set(await idbKeys('files'));
  const done = await syncedFiles();
  for (const key of hooks.referencedFiles()) {
    if (have.has(key)) continue;
    try { await fetchFile(key); done.add(key); } catch { /* try again on next sync or when opened */ }
  }
  await idbPut('kv', 'sync_files', [...done]);
}

/** Download one file from the cloud into the device. */
export async function fetchFile(key: string): Promise<Uint8Array> {
  if (!cfg || !session) throw new Error('File not found on this device');
  const data = await download(filePath(key));
  const mime = /\.png$/i.test(key) ? 'image/png' : /\.pdf$/i.test(key) ? 'application/pdf' : /\.jpe?g$/i.test(key) ? 'image/jpeg' : 'application/octet-stream';
  await idbPut('files', key, { data, mime });
  return data;
}

// ---------- conflict ----------
/** Keep this device's data: it becomes the newest cloud version (the cloud's copy stays as a recovery point). */
export async function resolveKeepDevice() {
  const remote = await getRemote();
  meta.base = remote?.version ?? 0;
  if (meta.seq <= meta.pushed_seq) meta.seq = meta.pushed_seq + 1;
  meta.user_seq = Math.max(meta.user_seq, meta.pushed_user_seq + 1);
  await saveMeta();
  setStatus({ state: 'idle' });
  return syncNow();
}
/** Use the cloud's data: replaces this device's data. */
export async function resolveUseCloud() {
  const remote = await getRemote();
  setStatus({ state: 'syncing' });
  if (remote) await pull(remote);
  meta.last_sync = new Date().toISOString();
  await saveMeta();
  setStatus({ state: 'idle', remote });
}

// ---------- recovery points ----------
export async function listVersions(): Promise<{ version: number; name: string }[]> {
  return (await listDb()).map((n) => ({ version: Number(n.replace('.sqlite.gz', '')), name: n }));
}
/** Load an older cloud version onto this device; it is pushed as a new version on the next sync. */
export async function restoreVersion(version: number) {
  const bytes = gunzipSync(await download(dbPath(version)));
  await hooks.replaceDb(bytes);
  const remote = await getRemote();
  meta.base = remote?.version ?? 0;
  meta.seq = meta.pushed_seq + 1;
  meta.user_seq = meta.pushed_user_seq + 1;
  await saveMeta();
  setStatus({ state: 'idle' });
  fetchMissingFiles().catch(() => {});
  await syncNow();
}

/** Keep sync settings across a backup restore (restore wipes the key-value store). */
export async function carryOver(): Promise<Record<string, unknown>> {
  const out: Record<string, unknown> = {};
  for (const k of ['sync_config', 'sync_session']) out[k] = await idbGet('kv', k);
  out.sync_files = []; // the restored photos are uploaded again (an upload of a file already there just overwrites it)
  out.sync_meta = { ...meta, seq: meta.pushed_seq + 1, user_seq: meta.pushed_user_seq + 1 }; // a restore is an edit to push
  return out;
}
