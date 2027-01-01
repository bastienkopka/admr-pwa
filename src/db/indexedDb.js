const DB_NAME = 'aide_domicile_db';
const DB_VERSION = 1;
const STORE_NAME = 'passages';

let dbPromise = null;

function generateId() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `id-${Date.now()}-${Math.random().toString(16).slice(2, 10)}`;
}

function openDatabase() {
  if (dbPromise) return dbPromise;

  dbPromise = new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = (event) => {
      const db = event.target.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        const store = db.createObjectStore(STORE_NAME, { keyPath: 'id' });
        store.createIndex('date', 'date', { unique: false });
        store.createIndex('type', 'type', { unique: false });
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });

  return dbPromise;
}

function runTransaction(mode, executor) {
  return openDatabase().then(
    (db) =>
      new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, mode);
        const store = tx.objectStore(STORE_NAME);

        let result;
        try {
          result = executor(store);
        } catch (error) {
          reject(error);
          return;
        }

        if (result && 'onsuccess' in result) {
          result.onsuccess = () => resolve(result.result);
          result.onerror = () => reject(result.error);
        } else {
          tx.oncomplete = () => resolve(result);
          tx.onerror = () => reject(tx.error);
        }
      })
  );
}

export async function getAllPassages() {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const store = tx.objectStore(STORE_NAME);
    const request = store.getAll();

    request.onsuccess = () => {
      const items = request.result || [];
      items.sort((a, b) => {
        if (a.date !== b.date) return b.date.localeCompare(a.date);
        return b.heureDebut.localeCompare(a.heureDebut);
      });
      resolve(items);
    };
    request.onerror = () => reject(request.error);
  });
}

export async function getPassagesByDate(dateStr) {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const index = tx.objectStore(STORE_NAME).index('date');
    const request = index.getAll(IDBKeyRange.only(dateStr));

    request.onsuccess = () => {
      const items = request.result || [];
      items.sort((a, b) => a.heureDebut.localeCompare(b.heureDebut));
      resolve(items);
    };
    request.onerror = () => reject(request.error);
  });
}

export async function savePassage(data) {
  const record = {
    id: data.id || generateId(),
    date: data.date,
    heureDebut: data.heureDebut,
    heureFin: data.heureFin,
    dureeMinutes: Number(data.dureeMinutes),
    type: data.type,
    intervenant: (data.intervenant || '').trim(),
    note: (data.note || '').trim(),
    createdAt: data.createdAt || Date.now()
  };

  await runTransaction('readwrite', (store) => store.put(record));
  return record;
}

export async function deletePassage(id) {
  await runTransaction('readwrite', (store) => store.delete(id));
}

export async function importPassages(records, { replaceAll = false } = {}) {
  const db = await openDatabase();

  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);

    if (replaceAll) {
      store.clear();
    }

    for (const item of records) {
      store.put({
        id: item.id || generateId(),
        date: item.date,
        heureDebut: item.heureDebut,
        heureFin: item.heureFin,
        dureeMinutes: Number(item.dureeMinutes),
        type: item.type,
        intervenant: (item.intervenant || '').trim(),
        note: (item.note || '').trim(),
        createdAt: Number(item.createdAt) || Date.now()
      });
    }

    tx.oncomplete = () => resolve(records.length);
    tx.onerror = () => reject(tx.error);
  });
}

export async function purgeOlderThan(cutoffDateStr) {
  const all = await getAllPassages();
  const toDelete = all.filter((p) => p.date < cutoffDateStr);

  if (toDelete.length === 0) return 0;

  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);

    for (const item of toDelete) {
      store.delete(item.id);
    }

    tx.oncomplete = () => resolve(toDelete.length);
    tx.onerror = () => reject(tx.error);
  });
}
