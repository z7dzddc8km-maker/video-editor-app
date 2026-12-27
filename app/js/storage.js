// Autosave, version history and backup. Everything lives in this browser unless the person asks for a cloud backup.
import { S, P, media, on, emit } from './state.js';
import { luts, parseCube } from './fx.js';
import { attachClean } from './media.js';
let dbp; const DB = () => (dbp ||= new Promise((r, j) => { const q = indexedDB.open('offcut', 1); q.onupgradeneeded = () => { const d = q.result; d.createObjectStore('projects', { keyPath: 'id' }); d.createObjectStore('media', { keyPath: 'id' }); d.createObjectStore('versions', { keyPath: 'key' }); d.createObjectStore('kv'); }; q.onsuccess = () => r(q.result); q.onerror = () => j(q.error); }));
const run = async (st, mode, f) => { const d = await DB(); return new Promise((r, j) => { const t = d.transaction(st, mode), q = f(t.objectStore(st)); t.oncomplete = () => r(q?.result); t.onerror = t.onabort = () => j(t.error || q?.error); }); };
export const store = { get: (s, k) => run(s, 'readonly', o => o.get(k)), all: s => run(s, 'readonly', o => o.getAll()), put: (s, v, k) => run(s, 'readwrite', o => (k === undefined ? o.put(v) : o.put(v, k))), del: (s, k) => run(s, 'readwrite', o => o.delete(k)) };

let timer, lastVer = 0, ok = true; export const status = { text: '' };
const say = t => { status.text = t; emit('saved', t); };
const refs = () => [...media.values()].map(m => ({ id: m.id, name: m.name, size: m.size, type: m.blob.type, linked: m.linked, music: m.music, folder: m.folder }));
export const packed = () => ({ ...P(), media: refs(), luts: [...luts.values()].filter(l => P().clips.some(c => c.lut === l.id)).map(l => ({ id: l.id, name: l.name, text: l.text })) });
export async function saveNow(version) {
  clearTimeout(timer); if (S.frozen) return queueSave(); if (!P() || (!P().clips.length && !media.size)) return; const json = JSON.stringify(packed()), now = Date.now();
  try {
    await store.put('projects', { id: P().id, name: P().name, updated: now, json }); await store.put('kv', P().id, 'last');
    if (version || (now - lastVer > 180000 && P().clips.length)) { lastVer = now; await store.put('versions', { key: P().id + ':' + now, project: P().id, at: now, name: version || '', clips: P().clips.length, json }); const v = (await store.all('versions')).filter(x => x.project === P().id && !x.name).sort((a, b) => b.at - a.at); for (const o of v.slice(25)) await store.del('versions', o.key); }
    ok = true; say('Saved');
  } catch (e) { if (ok) console.warn('autosave', e); ok = false; say('Not saving: this browser is blocking storage'); }
}
export const queueSave = () => { clearTimeout(timer); say('Saving…'); timer = setTimeout(() => saveNow(), 900); };
/** Keep a copy of an imported file so that the project reopens complete. */
export async function keepMedia(m) {
  try { const e = await navigator.storage?.estimate?.(); if (e?.quota && e.quota - e.usage < m.size * 1.2) { m.notKept = true; return false; } navigator.storage?.persist?.().catch(() => {}); await store.put('media', { id: m.id, name: m.name, type: m.blob.type, blob: m.blob, linked: m.linked, music: m.music }); return true; }
  catch { m.notKept = true; return false; }
}
export async function openProject(json, importFile) {
  const p = typeof json === 'string' ? JSON.parse(json) : json, missing = []; for (const l of p.luts || []) try { parseCube(l.id, l.name, l.text); } catch {} delete p.luts;
  for (const r of p.media || []) { if (media.has(r.id)) continue; const s = await store.get('media', r.id).catch(() => null); if (s?.blob) try { await importFile(s.blob, { id: r.id, name: r.name, linked: r.linked, music: r.music }); const cl = await store.get('media', r.id + ':clean').catch(() => null); if (cl?.blob) await attachClean(media.get(r.id), cl.blob).catch(() => {}); continue; } catch {} if (r.cloud) try { const b = await (await fetch('/_blob/' + r.cloud)).blob(); await importFile(new Blob([b], { type: r.type }), { id: r.id, name: r.name, linked: r.linked, music: r.music }); continue; } catch {} missing.push(r); }
  return { project: p, missing };
}
export const projects = async () => (await store.all('projects').catch(() => [])).sort((a, b) => b.updated - a.updated);
export const versions = async () => (await store.all('versions').catch(() => [])).filter(v => v.project === P().id).sort((a, b) => b.at - a.at);
export async function deleteProject(id) { await store.del('projects', id); for (const v of await store.all('versions')) if (v.project === id) await store.del('versions', v.key); const keep = new Set((await store.all('projects')).flatMap(p => JSON.parse(p.json).media.map(m => m.id))); for (const m of media.keys()) keep.add(m); for (const m of await store.all('media')) if (!keep.has(m.id.split(':')[0])) await store.del('media', m.id); }

/* ---------- cloud backup, in the person's own private space on this page ---------- */
const use = async n => { try { return window.claude?.use ? await Promise.race([window.claude.use(n), new Promise(r => setTimeout(() => r(null), 8000))]) : null; } catch { return null; } };
let cl; export const cloud = () => (cl ||= (async () => { const [db, user, assets] = await Promise.all([use('db'), use('user'), use('assets')]); if (!db || !user) return null; const id = await user.id(); return id ? { col: db.collection('data/users/' + id), db, base: 'data/users/' + id, assets } : null; })());
const CH = 200000, MAX = 32 * 1024 * 1024;
export async function backup(onProgress) {
  const c = await cloud(); if (!c) throw new Error('Cloud backup isn’t available in this view.'); const p = packed(), skipped = []; let i = 0;
  const old = await c.db.doc(c.base + '/' + p.id).get().catch(() => null), had = Object.fromEntries((old?.exists ? old.data().files || [] : []).map(f => [f.id, f.cloud]));
  for (const r of p.media) { const m = media.get(r.id); onProgress?.(i++ / (p.media.length + 1), `Copying “${r.name}”`); if (had[r.id]) { r.cloud = had[r.id]; continue; } if (!c.assets || m.size > MAX || !/^(image|video)\//.test(m.blob.type)) { skipped.push(r.name); continue; } try { r.cloud = (await c.assets.upload(m.blob)).id; } catch (e) { skipped.push(r.name); } }
  const js = JSON.stringify(p), n = Math.ceil(js.length / CH); for (let k = 0; k < n; k++) await c.db.doc(`${c.base}/${p.id}-${k}`).set({ part: true, data: js.slice(k * CH, (k + 1) * CH) });
  await c.db.doc(c.base + '/' + p.id).set({ name: p.name, updated: Date.now(), parts: n, clips: p.clips.length, files: p.media.filter(r => r.cloud).map(r => ({ id: r.id, cloud: r.cloud })) }); return skipped;
}
export async function cloudList() { const c = await cloud(); if (!c) return null; const s = await c.col.get(); return s.docs.filter(d => d.data()?.parts).map(d => ({ id: d.id, ...d.data() })).sort((a, b) => b.updated - a.updated); }
export async function cloudOpen(e) { const c = await cloud(); let s = ''; for (let k = 0; k < e.parts; k++) { const d = await c.db.doc(`${c.base}/${e.id}-${k}`).get(); if (!d.exists) throw new Error('This backup is incomplete.'); s += d.data().data; } return s; }
