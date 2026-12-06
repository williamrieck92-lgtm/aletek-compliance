// Tiny IndexedDB wrapper: one database, two stores ("kv" for the SQLite file and settings, "files" for photos/evidence).
const NAME = 'aletek-compliance';
let dbp: Promise<IDBDatabase> | null = null;

function open(): Promise<IDBDatabase> {
  if (!dbp) {
    dbp = new Promise((resolve, reject) => {
      const r = indexedDB.open(NAME, 1);
      r.onupgradeneeded = () => {
        r.result.createObjectStore('kv');
        r.result.createObjectStore('files');
      };
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => reject(r.error);
    });
  }
  return dbp;
}

const req = <T>(r: IDBRequest<T>) => new Promise<T>((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });

export async function idbGet<T = unknown>(store: 'kv' | 'files', key: string): Promise<T | undefined> {
  const db = await open();
  return req(db.transaction(store).objectStore(store).get(key)) as Promise<T | undefined>;
}

export async function idbPut(store: 'kv' | 'files', key: string, value: unknown) {
  const db = await open();
  const t = db.transaction(store, 'readwrite');
  t.objectStore(store).put(value, key);
  await new Promise<void>((res, rej) => { t.oncomplete = () => res(); t.onerror = () => rej(t.error); t.onabort = () => rej(t.error); });
}

export async function idbKeys(store: 'kv' | 'files'): Promise<string[]> {
  const db = await open();
  return (await req(db.transaction(store).objectStore(store).getAllKeys())) as string[];
}

/** Replace everything in both stores in one transaction (restore from backup). */
export async function idbReplaceAll(kv: Record<string, unknown>, files: Record<string, unknown>) {
  const db = await open();
  const t = db.transaction(['kv', 'files'], 'readwrite');
  t.objectStore('kv').clear();
  t.objectStore('files').clear();
  for (const [k, v] of Object.entries(kv)) t.objectStore('kv').put(v, k);
  for (const [k, v] of Object.entries(files)) t.objectStore('files').put(v, k);
  await new Promise<void>((res, rej) => { t.oncomplete = () => res(); t.onerror = () => rej(t.error); t.onabort = () => rej(t.error); });
}
