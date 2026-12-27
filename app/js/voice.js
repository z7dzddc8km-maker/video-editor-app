// AI voice cleaner: keeps the voice, drops fans, traffic, hiss and room noise. Runs on this computer.
import { media, P, clipById, edit, commit, hasSound, emit } from './state.js';
import { AudioReader, attachClean } from './media.js';
import { store } from './storage.js';
import { busy, toast, clock } from './dom.js';

const SR = 48000, CHUNK = 20 * SR, LEAD = 2 * SR, running = new Map();
function header(n) { const v = new DataView(new ArrayBuffer(44)), s = (o, t) => [...t].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0))); s(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); s(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, SR, true); v.setUint32(28, SR * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); s(36, 'data'); v.setUint32(40, n * 2, true); return v.buffer; }

/** Make (once) a cleaned copy of a file's sound, sample for sample in line with the original. */
export function cleanMedia(m, onProgress, signal) {
  if (m.clean) return Promise.resolve(m.clean); if (running.has(m.id)) return running.get(m.id);
  const p = (async () => {
    const total = Math.ceil(m.dur * SR), jobs = Math.max(1, Math.ceil(total / CHUNK)), parts = new Array(jobs), n = Math.min(jobs, Math.max(1, Math.min(4, (navigator.hardwareConcurrency || 4) >> 1))), rd = new AudioReader(m), ws = []; let next = 0, done = 0, gate = Promise.resolve();
    const read = (from, len) => (gate = gate.then(async () => { const x = new Float32Array(len); for (let o = 0; o < len; o += SR) { const k = Math.min(SR, len - o), a = (from + o) / SR; if (a + k / SR <= 0) continue; await rd.ensure(Math.max(0, a), a + k / SR); for (let i = 0; i < k; i++) { const t = (from + o + i) / SR; if (t >= 0) x[o + i] = (rd.at(0, t) + rd.at(1, t)) / 2; } } return x; }));
    const one = async w => { while (next < jobs) { if (signal?.aborted) throw new DOMException('Stopped', 'AbortError'); const job = next++, from = job * CHUNK, len = Math.min(CHUNK, total - from), x = await read(from - LEAD, LEAD + len + SR / 10);
      const y = await new Promise((r, j) => { w.onmessage = ({ data: d }) => (d.error ? j(new Error(d.error)) : r(d.y)); w.onerror = e => j(new Error(e.message || 'worker')); signal?.addEventListener('abort', () => j(new DOMException('Stopped', 'AbortError')), { once: true }); w.postMessage({ job, x, lead: LEAD, n: len }, [x.buffer]); });
      const q = new Int16Array(len); for (let i = 0; i < len; i++) q[i] = Math.max(-1, Math.min(1, y[i])) * 32767; parts[job] = q; onProgress?.(++done / jobs); } };
    try { for (let i = 0; i < n; i++) ws.push(new Worker(new URL('../ai/voice-worker.js', import.meta.url), { type: 'module' })); await Promise.all(ws.map(one)); }
    finally { ws.forEach(w => w.terminate()); rd.close(); }
    const blob = new Blob([header(total), ...parts], { type: 'audio/wav' }); await attachClean(m, blob); store.put('media', { id: m.id + ':clean', blob }).catch(() => {}); return m.clean;
  })().finally(() => running.delete(m.id));
  running.set(m.id, p); return p;
}
/** The button: clean the selected clips and switch the result on. */
export async function cleanVoice(clips) {
  const ids = clips.filter(hasSound).map(c => c.id), ms = [...new Set(ids.map(i => clipById(i).media))].map(i => media.get(i)); if (!ids.length) return false;
  if (ms.some(m => !m.clean)) {
    const ac = new AbortController(), t0 = performance.now(), B = busy('Cleaning up the voice', 'Getting the voice tool ready (about 25 MB the first time)…', () => ac.abort());
    try { for (const [k, m] of ms.entries()) await cleanMedia(m, f => { const g = (k + f) / ms.length, el = (performance.now() - t0) / 1000; B.set(g, g < 1 ? `Taking the noise out… about ${clock(el / g - el)} left` : 'Finishing…'); }, ac.signal); }
    catch (e) { if (e.name !== 'AbortError') { console.error(e); toast('The voice cleaner didn’t finish: ' + e.message, null, 8000); } return false; } finally { B.close(); }
  }
  edit(() => { for (const i of ids) { const c = clipById(i); if (c) { c.ai = 1; c.enhance = true; c.denoise = 0; } } }); return true;
}
/** After opening a project: remake any cleaned sound this browser no longer has. */
export function refreshClean() { for (const m of media.values()) if (!m.clean && m.a && P().clips.some(c => c.ai && c.media === m.id)) cleanMedia(m).then(() => { emit('media', m); commit(); }).catch(e => console.warn('voice', e)); }
