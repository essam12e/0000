/*
 * Persistent storage (chrome.storage.local + unlimitedStorage).
 * - winv:file     : the uploaded Excel file (original bytes, base64) + layout
 * - winv:entries  : ordered list of inventory entries (no image data)
 * - winv:img:<id> : image of one entry (data URL)
 * - winv:settings : user options
 * Every change is written immediately (auto-save). Entries are only removed
 * when the user deletes them.
 */
(function (root) {
  'use strict';
  const api = root.chrome || root.browser;
  const area = api.storage.local;
  const K_FILE = 'winv:file', K_ENTRIES = 'winv:entries', K_SETTINGS = 'winv:settings', K_IMG = 'winv:img:';

  const get = (keys) => new Promise((res, rej) => area.get(keys, (v) => {
    const err = api.runtime.lastError; err ? rej(new Error(err.message)) : res(v || {});
  }));
  const set = (obj) => new Promise((res, rej) => area.set(obj, () => {
    const err = api.runtime.lastError; err ? rej(new Error(err.message)) : res();
  }));
  const remove = (keys) => new Promise((res, rej) => area.remove(keys, () => {
    const err = api.runtime.lastError; err ? rej(new Error(err.message)) : res();
  }));

  function bufToB64(buf) {
    const bytes = new Uint8Array(buf);
    let s = '';
    for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return btoa(s);
  }
  function b64ToBuf(b64) {
    const s = atob(b64);
    const out = new Uint8Array(s.length);
    for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
    return out.buffer;
  }

  const DEFAULT_SETTINGS = { capture: true, upperCode: false, updateExisting: true, imageRowHeightPt: 80, panelOpen: true };

  const store = {
    async getSettings() {
      const v = await get(K_SETTINGS);
      const out = Object.assign({}, DEFAULT_SETTINGS, v[K_SETTINGS] || {});
      if (!out.v11) { out.updateExisting = true; out.v11 = true; } // v1.1: match by item code by default
      return out;
    },
    async saveSettings(s) { await set({ [K_SETTINGS]: s }); },

    async getFile() {
      const v = await get(K_FILE);
      return v[K_FILE] || null;
    },
    async saveFile(meta, bytes) {
      const rec = Object.assign({}, meta);
      if (bytes) rec.b64 = bufToB64(bytes);
      else {
        const old = await store.getFile();
        if (old) rec.b64 = old.b64;
      }
      await set({ [K_FILE]: rec });
      return rec;
    },
    fileBytes(rec) { return rec && rec.b64 ? b64ToBuf(rec.b64) : null; },

    async getEntries() {
      const v = await get(K_ENTRIES);
      return Array.isArray(v[K_ENTRIES]) ? v[K_ENTRIES] : [];
    },
    async saveEntries(list) {
      await set({ [K_ENTRIES]: list.map((e) => { const c = Object.assign({}, e); delete c.image; return c; }) });
    },
    async saveImage(id, dataUrl) { await set({ [K_IMG + id]: dataUrl }); },
    async getImages(ids) {
      if (!ids.length) return {};
      const v = await get(ids.map((id) => K_IMG + id));
      const out = {};
      ids.forEach((id) => { if (v[K_IMG + id]) out[id] = v[K_IMG + id]; });
      return out;
    },
    async removeImages(ids) { if (ids.length) await remove(ids.map((id) => K_IMG + id)); },

    async clearEntries() {
      const all = await get(null);
      await remove(Object.keys(all).filter((k) => k.startsWith(K_IMG)).concat(K_ENTRIES));
    },
    async bytesInUse() {
      return new Promise((res) => area.getBytesInUse ? area.getBytesInUse(null, res) : res(0));
    },
    onChanged(cb) {
      api.storage.onChanged.addListener((changes, a) => { if (a === 'local') cb(changes); });
    },
    keys: { K_FILE, K_ENTRIES, K_SETTINGS, K_IMG },
    bufToB64, b64ToBuf
  };

  root.WINV = root.WINV || {};
  root.WINV.store = store;
})(typeof globalThis !== 'undefined' ? globalThis : this);
