const databaseName = 'sta-prototype-group-media';

function openDatabase() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(databaseName, 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore('media', { keyPath: 'id' }).createIndex('tourId', 'tourId');
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error('Archivio occupato: chiudi le altre anteprime e riprova.'));
  });
}

export async function readTourMedia(tourId) {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('media', 'readonly');
    const request = tx.objectStore('media').index('tourId').getAll(tourId);
    tx.oncomplete = () => { db.close(); resolve(request.result.sort((a, b) => a.createdAt.localeCompare(b.createdAt))); };
    tx.onabort = () => { db.close(); reject(tx.error); };
    tx.onerror = () => { /* onabort handles the failed transaction. */ };
  });
}

export async function saveTourMedia(tourId, uploaderName, files) {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('media', 'readwrite');
    const store = tx.objectStore('media');
    for (const file of files) store.add({ id: crypto.randomUUID(), tourId, name: file.name, uploaderName: uploaderName?.trim() || 'Tu', type: file.type, blob: file, createdAt: new Date().toISOString() });
    tx.oncomplete = () => { db.close(); resolve(); };
    tx.onabort = () => { db.close(); reject(tx.error); };
    tx.onerror = () => { /* onabort handles quota and transaction errors. */ };
  });
}

export async function clearAccountMedia() {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('media', 'readwrite');
    tx.objectStore('media').clear();
    tx.oncomplete = () => { db.close(); resolve(); };
    tx.onabort = () => { db.close(); reject(tx.error); };
    tx.onerror = () => { /* onabort reports the error. */ };
  });
}
