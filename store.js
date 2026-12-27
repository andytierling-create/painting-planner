// Projects, photos and paints, kept on this device in IndexedDB. Falls back to memory if blocked.
const Store = (() => {
  let db = null; const mem = { projects: new Map(), images: new Map(), kv: new Map() };
  const ready = new Promise(done => {
    try {
      const r = indexedDB.open('painting-planner', 1);
      r.onupgradeneeded = () => {
        r.result.createObjectStore('projects', { keyPath: 'id' });
        r.result.createObjectStore('images'); r.result.createObjectStore('kv');
      };
      r.onsuccess = () => { db = r.result; done(true); };
      r.onerror = r.onblocked = () => done(false);
    } catch { done(false); }
  });
  const run = (stores, mode, fn) => ready.then(() => new Promise((ok, no) => {
    const tx = db.transaction(stores, mode), req = fn(tx);
    tx.oncomplete = () => ok(req && req.result);
    tx.onerror = tx.onabort = () => no(tx.error || new Error('Storage failed'));
  }));
  const persists = () => ready;
  return {
    persists,
    list: async () => (await ready) ? run(['projects'], 'readonly', t => t.objectStore('projects').getAll()) : [...mem.projects.values()],
    save: async p => (await ready) ? run(['projects'], 'readwrite', t => t.objectStore('projects').put(p)) : mem.projects.set(p.id, JSON.parse(JSON.stringify(p))),
    // The project and its photo are written together, so one can never exist without the other.
    create: async (p, image) => {
      if (await ready) return run(['projects', 'images'], 'readwrite', t => { t.objectStore('images').put(image, p.id); return t.objectStore('projects').put(p); });
      mem.projects.set(p.id, JSON.parse(JSON.stringify(p))); mem.images.set(p.id, image);
    },
    remove: async id => {
      if (await ready) return run(['projects', 'images'], 'readwrite', t => { t.objectStore('images').delete(id); return t.objectStore('projects').delete(id); });
      mem.projects.delete(id); mem.images.delete(id);
    },
    image: async id => (await ready) ? run(['images'], 'readonly', t => t.objectStore('images').get(id)) : mem.images.get(id),
    get: async k => (await ready) ? run(['kv'], 'readonly', t => t.objectStore('kv').get(k)) : mem.kv.get(k),
    set: async (k, v) => (await ready) ? run(['kv'], 'readwrite', t => t.objectStore('kv').put(v, k)) : mem.kv.set(k, v),
  };
})();
