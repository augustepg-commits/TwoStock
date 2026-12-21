import type {
  AppSettings,
  CatalogSnapshot,
  LastPublishedMarker,
  PublishQueueEntry,
} from '../types/catalog';

const DB_NAME = 'twostock_repuestos_db';
const DB_VERSION = 1;
const STORE_SNAPSHOTS = 'snapshots';
const STORE_QUEUE = 'publish_queue';
const STORE_META = 'meta';

export interface PersistedPayload {
  snapshots: CatalogSnapshot[];
  publishQueue: PublishQueueEntry[];
  settings: AppSettings;
  activeSnapshotId: string;
  publishedCodes: string[];
  lastPublished: LastPublishedMarker | null;
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_SNAPSHOTS)) {
        db.createObjectStore(STORE_SNAPSHOTS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_QUEUE)) {
        db.createObjectStore(STORE_QUEUE, { keyPath: 'queueId' });
      }
      if (!db.objectStoreNames.contains(STORE_META)) {
        db.createObjectStore(STORE_META, { keyPath: 'key' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Failed to open IndexedDB'));
  });
}

function getAll<T>(db: IDBDatabase, storeName: string): Promise<T[]> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readonly');
    const req = tx.objectStore(storeName).getAll();
    req.onsuccess = () => resolve((req.result as T[]) ?? []);
    req.onerror = () => reject(req.error);
  });
}

function replaceStore<T>(db: IDBDatabase, storeName: string, rows: T[]): Promise<void> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    const store = tx.objectStore(storeName);
    store.clear();
    for (const row of rows) {
      store.put(row);
    }
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function loadPersistedState(): Promise<Partial<PersistedPayload> | null> {
  try {
    const db = await openDb();
    const [snapshots, publishQueue, metaRows] = await Promise.all([
      getAll<CatalogSnapshot>(db, STORE_SNAPSHOTS),
      getAll<PublishQueueEntry>(db, STORE_QUEUE),
      getAll<{ key: string; value: unknown }>(db, STORE_META),
    ]);
    db.close();
    if (snapshots.length === 0 && publishQueue.length === 0 && metaRows.length === 0) {
      return null;
    }
    const meta = new Map(metaRows.map((m) => [m.key, m.value]));
    return {
      snapshots: snapshots.sort((a, b) => b.importadoEn.localeCompare(a.importadoEn)),
      publishQueue: publishQueue.sort((a, b) => b.agregadoEn.localeCompare(a.agregadoEn)),
      settings: meta.get('settings') as AppSettings | undefined,
      activeSnapshotId: meta.get('activeSnapshotId') as string | undefined,
      publishedCodes: (meta.get('publishedCodes') as string[] | undefined) ?? [],
      lastPublished: (meta.get('lastPublished') as LastPublishedMarker | null | undefined) ?? null,
    };
  } catch {
    return null;
  }
}

export async function saveSnapshots(snapshots: CatalogSnapshot[]): Promise<void> {
  try {
    const db = await openDb();
    await replaceStore(db, STORE_SNAPSHOTS, snapshots);
    db.close();
  } catch {
    // Ignore storage write errors in restricted contexts
  }
}

export async function savePublishQueue(queue: PublishQueueEntry[]): Promise<void> {
  try {
    const db = await openDb();
    await replaceStore(db, STORE_QUEUE, queue);
    db.close();
  } catch {
    // Ignore storage write errors in restricted contexts
  }
}

export async function saveMeta(
  settings: AppSettings,
  activeSnapshotId: string,
  publishedCodes: string[] = [],
  lastPublished: LastPublishedMarker | null = null
): Promise<void> {
  try {
    const db = await openDb();
    await replaceStore(db, STORE_META, [
      { key: 'settings', value: settings },
      { key: 'activeSnapshotId', value: activeSnapshotId },
      { key: 'publishedCodes', value: publishedCodes },
      { key: 'lastPublished', value: lastPublished },
    ]);
    db.close();
  } catch {
    // Ignore storage write errors in restricted contexts
  }
}
