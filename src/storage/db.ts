import { isHistoryRecord, type HistoryRecord } from '../domain/protocol.js';

const DB_NAME = 'entrain-local';
const DB_VERSION = 1;
const RECORD_STORE = 'records';

function requestToPromise<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    request.addEventListener('success', () => resolve(request.result), { once: true });
    request.addEventListener('error', () => reject(request.error ?? new Error('IndexedDB request failed')), { once: true });
  });
}

export interface RecordSnapshot {
  readonly records: HistoryRecord[];
  readonly invalidCount: number;
}

export async function openDatabase(): Promise<IDBDatabase> {
  return await new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.addEventListener('upgradeneeded', () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(RECORD_STORE)) {
        const store = db.createObjectStore(RECORD_STORE, { keyPath: 'id' });
        store.createIndex('endedAt', 'endedAt');
        store.createIndex('kind', 'kind');
      }
    });
    request.addEventListener('success', () => resolve(request.result), { once: true });
    request.addEventListener('error', () => reject(request.error ?? new Error('Unable to open local database')), { once: true });
    request.addEventListener('blocked', () => reject(new Error('Local database upgrade is blocked by another ENTRAIN tab')), { once: true });
  });
}

export async function saveRecord(record: HistoryRecord): Promise<void> {
  const db = await openDatabase();
  try {
    const tx = db.transaction(RECORD_STORE, 'readwrite');
    tx.objectStore(RECORD_STORE).put(record);
    await new Promise<void>((resolve, reject) => {
      tx.addEventListener('complete', () => resolve(), { once: true });
      tx.addEventListener('abort', () => reject(tx.error ?? new Error('Unable to save record')), { once: true });
      tx.addEventListener('error', () => reject(tx.error ?? new Error('Unable to save record')), { once: true });
    });
  } finally {
    db.close();
  }
}

export async function getRecordSnapshot(): Promise<RecordSnapshot> {
  const db = await openDatabase();
  try {
    const tx = db.transaction(RECORD_STORE, 'readonly');
    const raw = await requestToPromise(tx.objectStore(RECORD_STORE).getAll()) as unknown[];
    const records = raw.filter(isHistoryRecord).sort((a, b) => b.endedAt.localeCompare(a.endedAt));
    return { records, invalidCount: raw.length - records.length };
  } finally {
    db.close();
  }
}

export async function getRecords(): Promise<HistoryRecord[]> {
  return (await getRecordSnapshot()).records;
}

export async function deleteAllRecords(): Promise<void> {
  const db = await openDatabase();
  try {
    const tx = db.transaction(RECORD_STORE, 'readwrite');
    tx.objectStore(RECORD_STORE).clear();
    await new Promise<void>((resolve, reject) => {
      tx.addEventListener('complete', () => resolve(), { once: true });
      tx.addEventListener('abort', () => reject(tx.error ?? new Error('Unable to delete records')), { once: true });
      tx.addEventListener('error', () => reject(tx.error ?? new Error('Unable to delete records')), { once: true });
    });
  } finally {
    db.close();
  }
}
