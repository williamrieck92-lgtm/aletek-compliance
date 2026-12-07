// The whole app running on the iPad/iPhone: SQLite in memory, saved to IndexedDB, photos in IndexedDB,
// the same route table and business rules as the server build. No server, no login.
import { zipSync, unzipSync, strToU8, strFromU8 } from 'fflate';
import { openSqlJs, type LocalDB } from './sqljs';
import { idbGet, idbKeys, idbPut, idbReplaceAll } from './idb';
import { initSchema, getSetting, setSetting, tx } from '../../../server/src/db';
import { seedAll } from '../../../server/src/seed';
import { generateForSite } from '../../../server/src/schedule';
import { applyDataUpdates } from '../../../server/src/data-updates';
import { scanNotifications, outboxOnly } from '../../../server/src/notifications';
import { loadCtx } from '../../../server/src/access';
import { loadDemo } from '../../../server/src/demo';
import { matchRoute, isFileOut, type RouteReq } from '../../../server/src/routes';
import type { Storage } from '../../../server/src/evidence';
import { todayISO } from '../../../server/src/dates';
import * as sync from './sync';

const APP = 'aletek-compliance';
const FORMAT = 1;
let db: LocalDB | null = null;

const storage: Storage = {
  async put(key, data, mime) {
    await idbPut('files', key, { data, mime: mime ?? 'application/octet-stream' });
    return `idb:${key}`;
  },
  async read(url) {
    const key = url.replace(/^(idb|local):/, '');
    const f = await idbGet<{ data: Uint8Array }>('files', key);
    if (f) return f.data;
    if (sync.enabled()) return sync.fetchFile(key); // synced from another device, not downloaded yet
    throw new Error('File not found on this device');
  },
};

// ---------- saving ----------
let timer: ReturnType<typeof setTimeout> | null = null;
let saving: Promise<void> = Promise.resolve();
export function saveNow() {
  if (timer) { clearTimeout(timer); timer = null; }
  if (!db) return saving;
  const bytes = db.exportBytes();
  saving = saving.then(() => idbPut('kv', 'db', bytes));
  return saving;
}
const saveSoon = () => { if (timer) clearTimeout(timer); timer = setTimeout(saveNow, 300); };

// ---------- start-up ----------
export type BootState = 'ready' | 'setup';
let booted = false;
const hasData = () => !!db && !!getSetting(db, 'local_user_id', 0);

const hooks: sync.Hooks = {
  async exportDb() { await saveNow(); return db!.exportBytes(); },
  async replaceDb(bytes) {
    const next = await openSqlJs(bytes);
    initSchema(next);
    if (!getSetting(next, 'local_user_id', 0)) { next.close(); throw new Error('The cloud copy has no data in it'); }
    if (timer) { clearTimeout(timer); timer = null; }
    await saving;
    const old = db;
    db = next;
    old?.close();
    await idbPut('kv', 'db', bytes);
    // the screens hold data from the old copy: reload them (not during start-up, before anything is drawn)
    if (booted) window.dispatchEvent(new Event('data-replaced'));
  },
  referencedFiles() {
    if (!db) return [];
    return (db.prepare("SELECT file_url FROM evidence WHERE file_url LIKE 'idb:%' OR file_url LIKE 'local:%'").all() as { file_url: string }[])
      .map((r) => r.file_url.replace(/^(idb|local):/, ''));
  },
  hasData,
};

const withTimeout = <T>(p: Promise<T>, ms: number) => Promise.race([p, new Promise<never>((_, rej) => setTimeout(() => rej(new Error('timeout')), ms))]);

/** Sync, then roll the schedule forward. Rolling after the pull means two devices don't both roll the same day. */
async function syncThenRoll(waitMs: number) {
  if (sync.enabled()) await withTimeout(sync.syncNow(), waitMs).catch(() => {});
  rollForward();
}

export async function boot(): Promise<BootState> {
  navigator.storage?.persist?.().catch(() => {});
  const bytes = await idbGet<Uint8Array>('kv', 'db');
  db = await openSqlJs(bytes);
  initSchema(db); // CREATE IF NOT EXISTS: also adds tables a newer version needs
  await sync.init(hooks);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') { saveNow(); if (sync.getStatus().pending) sync.syncNow().catch(() => {}); }
    else syncThenRoll(8000);
  });
  window.addEventListener('pagehide', () => { saveNow(); });
  window.addEventListener('online', () => { sync.syncNow().catch(() => {}); });
  setInterval(() => { if (sync.enabled() && (sync.getStatus().pending || sync.getStatus().state === 'offline')) sync.syncNow().catch(() => {}); }, 60000);
  if (!hasData()) { booted = true; return 'setup'; }
  await syncThenRoll(6000);
  booted = true;
  return 'ready';
}

/** New device: sign in to the cloud and take its copy. */
export async function setupFromCloud(c: sync.SyncConfig, password: string) {
  const remote = await sync.connect(c, password);
  if (!remote) { await sync.disconnect(); throw new Error('Nothing in the cloud yet. Start fresh on your main device and connect it there first.'); }
  await sync.resolveUseCloud();
  rollForward();
}

/** First run on this device: load the task library and sites, make the one user, build 12 months. */
export async function setup(name: string, examples: boolean) {
  const d = db!;
  seedAll(d, { demoUsers: false });
  const id = tx(d, () => {
    const r = d.prepare('INSERT INTO app_user(name, email, is_guest) VALUES (?, ?, 0)').run(name.trim() || 'HSEQ Manager', 'me@this-device');
    const uid = Number(r.lastInsertRowid);
    d.prepare("INSERT INTO site_role(user_id, site_id, role_code) VALUES (?, '*', 'HSEQ_MANAGER')").run(uid);
    setSetting(d, 'single_user', true);
    setSetting(d, 'local_user_id', uid);
    return uid;
  });
  for (const { id: s } of d.prepare('SELECT id FROM site WHERE active = 1').all() as { id: string }[]) generateForSite(d, s, { userId: id });
  setSetting(d, 'last_generated', todayISO());
  if (examples) await loadDemo(d);
  await saveNow();
  sync.noteChange();
}

/** What the server's nightly job does, run when the app opens on a new day. */
export function rollForward() {
  const d = db;
  if (!d || !getSetting(d, 'local_user_id', 0)) return;
  if (applyDataUpdates(d).length) { saveSoon(); sync.noteChange(true); }
  const today = todayISO();
  if (getSetting(d, 'last_generated', '') >= today) return;
  for (const { id } of d.prepare('SELECT id FROM site WHERE active = 1').all() as { id: string }[]) generateForSite(d, id);
  scanNotifications(d, today);
  setSetting(d, 'last_generated', today);
  saveSoon();
  sync.noteChange(true);
}

// ---------- requests ----------
export interface LocalFile { blob: Blob; name: string; mime: string }
export type LocalResult = { json: unknown } | { file: LocalFile };

export async function handle(path: string, method: string, body: unknown): Promise<LocalResult> {
  if (!db) throw new Error('Not started');
  const url = new URL(path, 'http://local');
  const m = matchRoute(method, url.pathname);
  if (!m) throw new Error(`Not available on this device: ${method} ${url.pathname}`);
  const query = Object.fromEntries(url.searchParams);
  let fields: any = body ?? {};
  let file: RouteReq['file'];
  if (body instanceof FormData) {
    fields = {};
    for (const [k, v] of body.entries()) {
      if (typeof v === 'string') fields[k] = v;
      else file = { originalname: v.name, mimetype: v.type || 'application/octet-stream', buffer: new Uint8Array(await v.arrayBuffer()), size: v.size };
    }
  }
  const ctx = loadCtx(db, getSetting(db, 'local_user_id', 0));
  const out = await m.route.handler({ db, ctx, storage, transport: outboxOnly, params: m.params, query, body: fields, file });
  if (method.toUpperCase() !== 'GET') { saveSoon(); sync.noteChange(); }
  if (isFileOut(out)) {
    const blob = new Blob([out.data as BlobPart], { type: out.mime });
    return { file: { blob, name: out.name, mime: out.mime } };
  }
  return { json: out === undefined ? {} : JSON.parse(JSON.stringify(out)) };
}

// ---------- backup and restore ----------
export async function backupInfo() {
  return { last: (await idbGet<string>('kv', 'last_backup')) ?? null, files: (await idbKeys('files')).length };
}

/** One .zip: the database, every photo/file, and a manifest. */
export async function makeBackup(): Promise<File> {
  await saveNow();
  const entries: Record<string, Uint8Array> = {};
  const index: Record<string, string> = {};
  for (const key of await idbKeys('files')) {
    const f = await idbGet<{ data: Uint8Array; mime: string }>('files', key);
    if (!f) continue;
    entries[`files/${key}`] = f.data;
    index[key] = f.mime;
  }
  entries['compliance.db'] = db!.exportBytes();
  const created = new Date().toISOString();
  entries['manifest.json'] = strToU8(JSON.stringify({ app: APP, format: FORMAT, created, files: index }, null, 1));
  // photos are already compressed: store them, only deflate the database
  const zip = zipSync(Object.fromEntries(Object.entries(entries).map(([k, v]) => [k, [v, { level: k.startsWith('files/') ? 0 : 6 }]])));
  await idbPut('kv', 'last_backup', created);
  const stamp = created.slice(0, 16).replace(/[-:]/g, '').replace('T', '-');
  return new File([zip as BlobPart], `aletek-compliance-backup-${stamp}.zip`, { type: 'application/zip' });
}

/** Replace everything on this device with the backup. The caller reloads the page afterwards. */
export async function restoreBackup(file: File) {
  const z = unzipSync(new Uint8Array(await file.arrayBuffer()));
  const m = z['manifest.json'] && JSON.parse(strFromU8(z['manifest.json']));
  if (m?.app !== APP || !z['compliance.db']) throw new Error('This is not an Aletek Compliance backup file');
  if (m.format > FORMAT) throw new Error('This backup comes from a newer version of the app. Update the app first.');
  // check the database opens before anything is replaced
  const test = await openSqlJs(z['compliance.db']);
  const ok = test.prepare("SELECT value FROM setting WHERE key = 'local_user_id'").get();
  test.close();
  if (!ok) throw new Error('The backup has no data in it');
  const files: Record<string, unknown> = {};
  for (const [k, mime] of Object.entries(m.files as Record<string, string>)) if (z[`files/${k}`]) files[k] = { data: z[`files/${k}`], mime };
  if (timer) clearTimeout(timer);
  db = null; // stop further saves of the old data
  await idbReplaceAll({ ...(await sync.carryOver()), db: z['compliance.db'], last_backup: m.created, restored_from: m.created }, files);
  return { created: m.created as string, files: Object.keys(files).length };
}

export { sync };
