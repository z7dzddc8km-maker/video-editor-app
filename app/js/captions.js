// Auto captions: listens to the timeline's speech, then makes styled, editable caption clips.
import { S, P, media, uid, edit, begin, commit, select, baseClip, onTrack, end, duration, freeTrack, addTrack, clamp, hasSound, trackById } from './state.js';
import { textStyle, loadFonts } from './render.js';
import { Mixer, SR } from './audio.js';
import { CAPS } from './actions.js';
import { redraw } from './player.js';

export const LANGS = { en: 'English', es: 'Spanish', fr: 'French', de: 'German', pt: 'Portuguese', it: 'Italian', nl: 'Dutch', af: 'Afrikaans', pl: 'Polish', ru: 'Russian', uk: 'Ukrainian', tr: 'Turkish', ar: 'Arabic', he: 'Hebrew', hi: 'Hindi', ur: 'Urdu', id: 'Indonesian', vi: 'Vietnamese', th: 'Thai', zh: 'Chinese', ja: 'Japanese', ko: 'Korean', sv: 'Swedish', da: 'Danish', no: 'Norwegian', fi: 'Finnish', cs: 'Czech', el: 'Greek', ro: 'Romanian', hu: 'Hungarian' };
let worker;
async function speech(onProgress) { // timeline sound without music, 16 kHz mono
  const keep = P().clips, d = duration(), n = Math.ceil(d * 16000), out = new Float32Array(n), mx = new Mixer(c => !media.get(c.media)?.music && !c.duck); const voices = keep.filter(c => hasSound(c) && !media.get(c.media)?.music && !c.duck); if (!voices.length) return null;
  try { for (let s = 0; s < d; s++) { const [L, R] = await mx.render(s, SR); for (let i = 0; i < 16000; i++) { const k = i * 3, v = ((L[k] + L[k + 1] + L[k + 2]) + (R[k] + R[k + 1] + R[k + 2])) / 6; const o = s * 16000 + i; if (o < n) out[o] = v; } if (s % 10 === 0) onProgress(s / d); } } finally { mx.close(); }
  let pk = 0; for (const v of out) pk = Math.max(pk, Math.abs(v)); if (pk < .005) return null; if (pk < .5) for (let i = 0; i < n; i++) out[i] *= .5 / pk; return out;
}
export async function transcribe({ language, translate, audio: given }, say, signal) {
  say(.01, 'Reading the sound…'); const audio = given || await speech(f => say(f * .08, 'Reading the sound…')); if (!audio) throw new Error('No speech to caption yet. Add a video with talking, or record a voiceover.');
  worker ||= new Worker(new URL('../ai/captions-worker.js', import.meta.url), { type: 'module' }); const words = [], t0 = performance.now(); let began = 0;
  return await new Promise((res, rej) => {
    signal.addEventListener('abort', () => { worker.terminate(); worker = null; rej(new DOMException('Stopped', 'AbortError')); });
    worker.onerror = e => { worker = null; rej(new Error('The caption tool couldn’t start in this browser. ' + (e.message || ''))); };
    worker.onmessage = ({ data: d }) => { if (d.load != null && d.load < 1) say(.08 + d.load * .3, `Getting the speech model ready (first time only, about 100 MB): ${Math.round(d.load * 100)}%`); if (d.load === 1) { began = performance.now(); say(.38, 'Listening…'); } if (d.words) words.push(...d.words); if (d.progress != null) { const el = (performance.now() - began) / 1000; say(.38 + d.progress * .62, d.progress < 1 ? `Listening… about ${Math.ceil(el / d.progress - el)} s left` : 'Finishing…'); } if (d.error) rej(new Error('Captions failed: ' + d.error)); if (d.done) { const z = audio.length / 16000; res(words.filter(w => w.t < z - .05).map(w => ({ ...w, e: Math.min(w.e, z, w.t + 2.5) }))); } };
    worker.postMessage({ audio, language, translate });
  });
}
/** Split words into short on-screen lines. */
export function chunk(words, max) { const out = []; let cur = []; const flush = () => { if (cur.length) out.push(cur); cur = []; }; for (const [i, w] of words.entries()) { const prev = cur.at(-1); if (prev && (cur.length >= max || w.t - prev.e > .7 || /[.!?…]$/.test(prev.w) || (cur.length >= max * .6 && /[,;:]$/.test(prev.w)))) flush(); cur.push(w); } flush(); return out; }
export const capClips = () => P().clips.filter(c => c.cap).sort((a, b) => a.start - b.start);
export function makeCaps(lines, st, replace = true) { // lines: [{t,e,str,words?}]
  const S0 = CAPS.find(c => c.id === st) || CAPS[0]; edit(() => { if (replace) P().clips = P().clips.filter(c => !c.cap); if (!lines.length) return; const free = P().tracks.find(t => t.kind === 'visual' && !t.main && !t.locked && !onTrack(t.id).length), tr = free || addTrack('visual');
    lines.forEach((l, i) => { const nx = lines[i + 1], stop = Math.min(nx ? nx.t : Infinity, l.e + .25); P().clips.push(baseClip('text', { track: tr.id, cap: true, capStyle: S0.id, start: l.t, dur: Math.max(.2, stop - l.t), y: P().h > P().w ? .2 : .36, text: textStyle({ ...S0.t, str: l.str, wrap: .84 }), words: l.words?.map(w => ({ w: w.w, t: w.t - l.t, e: w.e - l.t })), animIn: S0.anim ? { type: S0.anim, dur: .16 } : null })); }); });
  loadFonts().then(redraw);
}
export const fromWords = (words, max) => chunk(words, max).map(c => ({ t: c[0].t, e: c.at(-1).e, str: c.map(w => w.w).join(' '), words: c }));
export function restyle(id) { const s = CAPS.find(c => c.id === id); edit(() => { for (const c of capClips()) { c.text = textStyle({ ...s.t, str: c.text.str, wrap: .84 }); c.capStyle = id; c.animIn = s.anim ? { type: s.anim, dur: .16 } : null; } }); loadFonts().then(redraw); }
/** Change a caption's words and keep the word timing sensible. */
export function setStr(c, str) { c.text = { ...c.text, str }; if (c.words) { const w = str.split(/\s+/).filter(Boolean); if (w.length === c.words.length) c.words = c.words.map((o, i) => ({ ...o, w: w[i] })); else { const n = w.reduce((a, x) => a + x.length + 1, 0) || 1, a = c.words[0]?.t || 0, b = c.words.at(-1)?.e || c.dur; let k = 0; c.words = w.map(x => { const t = a + (b - a) * k / n; k += x.length + 1; return { w: x, t, e: a + (b - a) * k / n }; }); } } }
const ts = (t, d) => { const ms = Math.round(t * 1000), p = (n, l = 2) => String(n).padStart(l, '0'); return `${p(Math.floor(ms / 36e5))}:${p(Math.floor(ms / 6e4) % 60)}:${p(Math.floor(ms / 1e3) % 60)}${d}${p(ms % 1e3, 3)}`; };
export const toSRT = () => capClips().map((c, i) => `${i + 1}\n${ts(c.start, ',')} --> ${ts(end(c), ',')}\n${c.text.str}\n`).join('\n');
export function parseSRT(s) { const out = [], tm = x => { const m = x.match(/(?:(\d+):)?(\d+):(\d+)[.,](\d+)/); return m ? (+(m[1] || 0)) * 3600 + +m[2] * 60 + +m[3] + +('0.' + m[4]) : 0; }; for (const b of s.replace(/\r/g, '').split(/\n{2,}/)) { const l = b.split('\n'), i = l.findIndex(x => x.includes('-->')); if (i < 0) continue; const [a, z] = l[i].split('-->'); const str = l.slice(i + 1).join('\n').replace(/<[^>]+>|\{[^}]+\}/g, '').trim(); if (str) out.push({ t: tm(a), e: tm(z), str }); } return out; }
