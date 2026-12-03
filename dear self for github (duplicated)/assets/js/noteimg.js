/* ============================================================
   Dear Self — Note images stored in IndexedDB (keeps localStorage fast)
   ============================================================ */
const DB_NAME = 'dearself.gh.notes.images';
const DB_VERSION = 1;
const STORE = 'images';

let dbPromise = null;

function openDB() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

async function store(mode = 'readonly') {
  const db = await openDB();
  return db.transaction(STORE, mode).objectStore(STORE);
}

const wrap = (req) => new Promise((resolve, reject) => {
  req.onsuccess = () => resolve(req.result);
  req.onerror = () => reject(req.error);
});

export async function putImage(id, blob) {
  const st = await store('readwrite');
  await wrap(st.put(blob, id));
  return id;
}

export async function getImage(id) {
  try {
    const st = await store('readonly');
    return (await wrap(st.get(id))) || null;
  } catch (e) {
    return null;
  }
}

export async function deleteImage(id) {
  try {
    const st = await store('readwrite');
    await wrap(st.delete(id));
  } catch (e) {
    /* ignore */
  }
}

export async function allImages() {
  const st = await store('readonly');
  const keys = await wrap(st.getAllKeys());
  const values = await wrap(st.getAll());
  return keys.map((id, i) => ({ id, blob: values[i] })).filter((x) => x.blob);
}

export async function clearImages() {
  try {
    const st = await store('readwrite');
    await wrap(st.clear());
  } catch (e) {
    /* ignore */
  }
}
