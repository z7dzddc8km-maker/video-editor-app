// AI voices: type something, or record yourself, and an AI voice says it. Runs on this computer.
import { S, P } from './state.js';
import { h, btn, modal, busy, toast, pickFiles, icon } from './dom.js';
import { importFile } from './media.js';
import { addMedia } from './actions.js';
import { transcribe, LANGS } from './captions.js';
import { keepMedia, saveNow } from './storage.js';
import { audioCtx, pause } from './player.js';
import { stopPreview } from './music.js';
import { noMic } from './panels.js';

const VOICES = Object.fromEntries([['F', 'Woman'], ['M', 'Man']].flatMap(([k, n]) => [1, 2, 3, 4, 5].map(i => [k + i, `${n} ${i}`]))), SPEAKS = ['en', 'es', 'fr', 'pt', 'ko'];
const opt = { text: '', voice: 'F1', speed: 1.05, from: 'en', lang: 'en', translate: false }; let worker = null, last = null;
/** Sentences, joined or cut so that each piece is a comfortable breath long. */
function lines(text) { const out = []; for (const s of text.replace(/\s+/g, ' ').trim().match(/[^.!?…。]+[.!?…。]*["”’)]*\s*/g) || []) { let r = s.trim(); while (r.length > 220) { const k = Math.max(r.lastIndexOf(', ', 220) + 1, 0) || r.lastIndexOf(' ', 220) || 220; out.push(r.slice(0, k).trim()); r = r.slice(k).trim(); } if (/[\p{L}\p{N}]/u.test(r)) out.push(r); } return out; }
function wav(x, rate) { const b = new DataView(new ArrayBuffer(44 + x.length * 2)), s = (o, t) => [...t].forEach((c, i) => b.setUint8(o + i, c.charCodeAt(0))); s(0, 'RIFF'); b.setUint32(4, 36 + x.length * 2, true); s(8, 'WAVEfmt '); b.setUint32(16, 16, true); b.setUint16(20, 1, true); b.setUint16(22, 1, true); b.setUint32(24, rate, true); b.setUint32(28, rate * 2, true); b.setUint16(32, 2, true); b.setUint16(34, 16, true); s(36, 'data'); b.setUint32(40, x.length * 2, true); x.forEach((v, i) => b.setInt16(44 + i * 2, Math.max(-1, Math.min(1, v)) * 32767, true)); return new Blob([b], { type: 'audio/wav' }); }
/** Text to a WAV file. */
export async function say({ text, voice, speed, lang }) {
  const key = JSON.stringify([text, voice, speed, lang]); if (last?.key === key) return last.blob; const l = lines(text); if (!l.length) throw new Error('Type something for the voice to say first.');
  let drop; const B = busy('Making the voice', 'Getting the AI voices ready (about 90 MB the first time)…', () => drop());
  try { const got = await new Promise((res, rej) => { drop = () => { worker?.terminate(); worker = null; rej(new DOMException('Stopped', 'AbortError')); }; worker ||= new Worker(new URL('../ai/speak-worker.js', import.meta.url), { type: 'module' }); const out = []; worker.onerror = e => { worker = null; rej(new Error('The AI voices couldn’t start in this browser. ' + (e.message || ''))); };
    worker.onmessage = ({ data: d }) => { if (d.error) { worker.terminate(); worker = null; rej(new Error('The AI voice failed: ' + d.error)); } if (d.load && !d.ready) B.set(d.load * .4); if (d.ready) B.set(.45, 'Speaking…'); if (d.x) { out.push(d); B.set(.45 + .55 * out.length / l.length); } if (d.done) res(out); }; worker.postMessage({ lines: l, voice, speed, lang }); });
    const rate = got[0].rate, gap = Math.round(rate * .12), x = new Float32Array(got.reduce((n, g) => n + g.x.length + gap, 0)); let at = 0; for (const g of got) { x.set(g.x, at); at += g.x.length + gap; } last = { key, blob: wav(x, rate) }; return last.blob;
  } finally { B.close(); }
}
/** Written words of a recording. */
async function hear(blob) { const ac = new AudioContext({ sampleRate: 16000 }); let b; try { b = await ac.decodeAudioData(await blob.arrayBuffer()); } catch { throw new Error('That sound couldn’t be read. Try an MP3, M4A or WAV.'); } finally { ac.close(); } const x = b.getChannelData(0).slice(); let pk = 0; for (const v of x) pk = Math.max(pk, Math.abs(v)); if (pk < .005) throw new Error('The recording is silent. Check your microphone.'); if (pk < .5) for (let i = 0; i < x.length; i++) x[i] *= .5 / pk;
  const stop = new AbortController(), B = busy('Writing down what you said', 'Starting…', () => stop.abort()); try { const w = await transcribe({ language: opt.from, translate: opt.translate, audio: x }, (f, t) => B.set(f, t), stop.signal); if (!w.length) throw new Error('No words heard. Check the language you picked.'); return w.map(k => k.w).join(' '); } finally { B.close(); } }

export function speakDialog() {
  pause(); stopPreview(); let rec = null, player = null, closed = false; const fail = e => { if (e.name !== 'AbortError') { console.error(e); toast(e.message, null, 7000); } };
  const text = h('textarea', { class: 'txt', rows: 5, value: opt.text, maxLength: 5000, placeholder: 'Type here, or record yourself below', 'aria-label': 'What the voice should say' }); text.oninput = () => { opt.text = text.value; };
  const sel = (label, list, k, fn) => { const s = h('select', { 'aria-label': label }, Object.entries(list).map(([v, t]) => h('option', { value: v, selected: String(opt[k]) === v }, t))); s.onchange = () => { opt[k] = k === 'speed' ? +s.value : s.value; fn?.(); }; return h('label', { class: 'f two' }, h('span', {}, label), s); };
  const written = sel('Voice language', Object.fromEntries(SPEAKS.map(k => [k, LANGS[k]])), 'lang'), tick = h('input', { type: 'checkbox', role: 'switch', checked: opt.translate }); tick.onchange = () => { opt.translate = tick.checked; };
  const fill = async blob => { try { if (!opt.translate && !SPEAKS.includes(opt.from)) { opt.translate = tick.checked = true; toast(`The AI voices don’t speak ${LANGS[opt.from]} yet, so this will come out in English.`, null, 6000); } const t = await hear(blob); if (closed) return; opt.text = text.value = t; opt.lang = opt.translate ? 'en' : opt.from; written.querySelector('select').value = opt.lang; toast('Here is what you said. Fix any wrong words, then press Listen.'); } catch (e) { fail(e); } };
  const mic = btn('Record my voice', 'mic', async () => {
    if (rec) return rec.stop(); let st; mic.disabled = true; try { await saveNow(); st = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } }); } catch (e) { console.warn('microphone', e); noMic(e); return; } finally { mic.disabled = false; } if (closed) return st.getTracks().forEach(t => t.stop());
    const parts = []; rec = new MediaRecorder(st); rec.ondataavailable = e => { if (e.data.size) parts.push(e.data); }; rec.onstop = () => { const type = rec.mimeType; st.getTracks().forEach(t => t.stop()); rec = null; mic.replaceChildren(icon('mic'), h('span', {}, 'Record my voice')); if (!closed) parts.length ? fill(new Blob(parts, { type })) : toast('The recording came through empty. Try again.'); }; rec.start(250); mic.replaceChildren(icon('stop'), h('span', {}, 'Stop recording'));
  });
  const make = () => say({ text: opt.text, voice: opt.voice, speed: opt.speed, lang: opt.lang }), quiet = () => { player?.pause(); if (player) URL.revokeObjectURL(player.src); player = null; listen.lastChild.textContent = 'Listen'; };
  const listen = btn('Listen', 'play', async () => { if (player) return quiet(); audioCtx(); try { const b = await make(); if (closed) return; player = new Audio(URL.createObjectURL(b)); player.onended = quiet; await player.play(); listen.lastChild.textContent = 'Stop'; } catch (e) { fail(e); } });
  const add = btn('Add to my video', 'plus', async () => { quiet(); const at = S.time; try { const b = await make(), m = await importFile(b, { name: `AI voice: ${opt.text.trim().slice(0, 28)}`, voice: true, linked: true }); keepMedia(m); d.close(); addMedia(m, P().clips.length ? at : 0); toast('AI voice added at the red line.'); } catch (e) { fail(e); } }, { class: 'btn main' });
  const d = modal('AI voice', [h('div', { class: 'stack' }, h('label', { class: 'fld' }, h('span', {}, 'What should it say?'), text), h('div', { class: 'row' }, mic, btn('Use a sound file', 'folder', async () => { const [f] = await pickFiles('audio/*,.m4a,.mp3,.wav'); if (f) fill(f); })), sel('I speak', LANGS, 'from'), h('label', { class: 'sw' }, tick, h('span', {}, 'Translate what I say to English')), sel('Voice', VOICES, 'voice'), written, sel('Speed', { .9: 'Slow', 1.05: 'Normal', 1.2: 'Fast' }, 'speed')), h('p', { class: 'note' }, 'Made on this computer. Nothing is uploaded.'), h('div', { class: 'acts' }, listen, add)], { onclose: () => { closed = true; if (rec) rec.stop(); quiet(); } }); text.focus();
}
