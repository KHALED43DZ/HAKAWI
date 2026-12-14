/* db.js — IndexedDB (projects, videos) + إعدادات localStorage بإصدار */
(function (global) {
  'use strict';
  const NAME = 'hakawi', VER = 2;
  let dbp = null;
  function open() {
    if (dbp) return dbp;
    dbp = new Promise((res, rej) => {
      if (!global.indexedDB) return rej(new Error('IndexedDB غير متاح'));
      const rq = indexedDB.open(NAME, VER);
      rq.onupgradeneeded = () => { const d = rq.result; if (!d.objectStoreNames.contains('projects')) d.createObjectStore('projects', { keyPath: 'id' }); if (!d.objectStoreNames.contains('videos')) d.createObjectStore('videos', { keyPath: 'id' }); if (!d.objectStoreNames.contains('assets')) d.createObjectStore('assets', { keyPath: 'id' }); };
      rq.onsuccess = () => res(rq.result); rq.onerror = () => rej(rq.error);
    });
    return dbp;
  }
  async function tx(store, mode, fn) { const d = await open(); return new Promise((res, rej) => { const t = d.transaction(store, mode), s = t.objectStore(store), r = fn(s); t.oncomplete = () => res(r && r.result); t.onerror = () => rej(t.error); t.onabort = () => rej(t.error); }); }
  const DB = {
    put: (store, obj) => tx(store, 'readwrite', (s) => s.put(obj)),
    get: (store, id) => tx(store, 'readonly', (s) => s.get(id)),
    del: (store, id) => tx(store, 'readwrite', (s) => s.delete(id)),
    all: (store) => tx(store, 'readonly', (s) => s.getAll()),
    clear: (store) => tx(store, 'readwrite', (s) => s.clear()),
    id: () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6)
  };

  const KEY = 'hakawi.settings.v1';
  const DEFAULTS = {
    keys: '', audioKeys: '', textModel: 'gemini-3.8-flash', ttsModel: 'gemini-3.8-flash-tts',
    voices: { narrator: 'Kore', kid: 'Puck', elder: 'Charon' }, ttsStyle: '',
    dialect: 'egy', kind: 'didyouknow', duration: 30, orient: 'port', quality: 720, theme: 'auto',
    badge: 'هل تعلم؟', font: 'Cairo', subStyle: 'plain', subScale: 1, subY: 0.826, indic: true,
    music: true, sfx: true, workers: 2, barColor: '#f6c21c', review: true, search: false,
    modelsText: [], modelsTts: [], modelsAt: 0,
    tashkeel: true, tashkeelModel: 'gemini-3.8-flash-lite',
    stickers: true, stickerAttr: false, photos: false, photoAttr: false
  };
  const Settings = {
    load() { try { const s = JSON.parse(localStorage.getItem(KEY) || '{}'); return Object.assign({}, DEFAULTS, s, { voices: Object.assign({}, DEFAULTS.voices, s.voices || {}) }); } catch (_) { return Object.assign({}, DEFAULTS); } },
    save(s) { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch (_) {} },
    DEFAULTS
  };
  global.DB = DB; global.Settings = Settings;
})(typeof window !== 'undefined' ? window : globalThis);
