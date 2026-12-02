/* ============================================================
   Dear Self — note image storage (IndexedDB)

   Images are kept out of localStorage: the note body only stores a
   small `data-img="id"` reference, and the blob lives here.
   ============================================================ */

const DB_NAME = 'lifetracker.notes.images';
const STORE = 'images';
let openPromise = null;

function openDb() {
  if (openPromise) return openPromise;
  openPromise = new Promise((resolve, reject) => {
    if (!('indexedDB' in window)) {
      reject(new Error('This browser has no IndexedDB support'));
      return;
    }
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Could not open image storage'));
  });
  return openPromise;
}

const store = (mode) => openDb().then((db) => db.transaction(STORE, mode).objectStore(STORE));

const wrap = (req) =>
  new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Image storage error'));
  });

export async function putImage(id, blob) {
  const st = await store('readwrite');
  await wrap(st.put(blob, id));
  return id;
}

export async function getImage(id) {
  const st = await store('readonly');
  return wrap(st.get(id));
}

export async function deleteImage(id) {
  try {
    const st = await store('readwrite');
    await wrap(st.delete(id));
  } catch (e) {
    /* deleting is best effort */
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
