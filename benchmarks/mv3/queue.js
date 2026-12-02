const id = 'local-sample';
const database = new Promise((resolve, reject) => {
  const request = indexedDB.open('t5-queue', 1);
  request.onupgradeneeded = () => request.result.createObjectStore('jobs');
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => reject(request.error);
});

export async function job() {
  const db = await database;
  return new Promise((resolve, reject) => {
    const request = db.transaction('jobs').objectStore('jobs').get(id);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function persist(value) {
  const db = await database;
  return new Promise((resolve, reject) => {
    const tx = db.transaction('jobs', 'readwrite');
    tx.objectStore('jobs').put(value, id);
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error);
  });
}
