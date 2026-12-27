// Edit by reading: the talking shown as text. Words are kept with the recording they came from, so the text always
// matches the timeline, whatever is trimmed, moved or undone.
import { S, P, media, on, emit, edit, hasSound, srcTime, end, duration, clamp, main, splitClip, tidyTracks, trackById, isTimed, fmt } from './state.js';
import { h, btn, toast, busy } from './dom.js';
import { store } from './storage.js';
import { seek, pause } from './player.js';
import * as C from './captions.js';

const speaks = c => hasSound(c) && !c.mute && !c.duck && !media.get(c.media)?.music;
const LONG = .9; // seconds of quiet that count as a pause
/** Where a moment of the recording falls inside a clip (srcTime the other way round). */
function toLocal(c, s) { if (!c.curve) return c.reverse ? c.dur - (s - c.in) / c.speed : (s - c.in) / c.speed; let a = 0, b = c.dur; for (let i = 0; i < 24; i++) { const m = (a + b) / 2; if ((srcTime(c, m) < s) !== !!c.reverse) a = m; else b = m; } return (a + b) / 2; }

async function recall() { let got = false; for (const m of media.values()) if (m.a && !m.music && m.words === undefined) { m.words = null; const v = await store.get('kv', 'words:' + m.id).catch(() => null); if (v) { m.words = v.words; m.wordsLang = v.lang; got = true; } } return got; }
/** Take words timed on the timeline and store them with their recordings. */
export function remember(words, lang) {
  const list = P().clips.filter(speaks), seen = new Map();
  for (const c of list) { const m = media.get(c.media), a = c.in, b = c.in + c.dur * c.speed; if (!seen.has(m)) seen.set(m, (m.words || []).slice()); seen.set(m, seen.get(m).filter(w => { const x = (w.t + w.e) / 2; return x < a || x > b; })); }
  for (const w of words) { const x = (w.t + w.e) / 2, c = list.filter(k => x >= k.start && x < end(k)).sort((a, b) => (b.kind === 'audio') - (a.kind === 'audio'))[0]; if (!c) continue; const p = srcTime(c, clamp(w.t - c.start, 0, c.dur)), q = srcTime(c, clamp(w.e - c.start, 0, c.dur)); seen.get(media.get(c.media)).push({ w: w.w, t: Math.min(p, q), e: Math.max(p, q) }); }
  for (const [m, l] of seen) { m.words = l.sort((a, b) => a.t - b.t); m.wordsLang = lang; store.put('kv', { words: m.words, lang }, 'words:' + m.id).catch(() => {}); }
}
/** Every spoken word and long pause on the timeline, in order. */
export function tokens() {
  const out = []; for (const c of P().clips.filter(speaks)) { const m = media.get(c.media); for (const w of m.words || []) { const x = (w.t + w.e) / 2; if (x < c.in || x >= c.in + c.dur * c.speed) continue; const a = c.start + clamp(toLocal(c, w.t), 0, c.dur), b = c.start + clamp(toLocal(c, w.e), 0, c.dur); out.push({ w: w.w, s: Math.min(a, b), e: Math.max(a, b), c, src: w, um: isUm(w.w, m.wordsLang) }); } }
  if (!out.length) return out; out.sort((a, b) => a.s - b.s); const all = []; let at = 0;
  for (const t of out) { if (t.s - at > LONG) all.push({ gap: true, s: at, e: t.s }); all.push(t); at = Math.max(at, t.e); } if (duration() - at > LONG) all.push({ gap: true, s: at, e: duration() }); return all;
}
const UMS = { en: 'u+h*m+|u+h+|er+m*|e+h+m*|a+h+m+|h+m+|m{2,}', de: 'ä+h*m*|h+m+|m{2,}', fr: 'e+u+h+|h+m+|m{2,}', es: 'e+h+m*|e+m+|m{2,}', nl: 'e+h+m*|u+h+m*|h+m+', af: 'e+h+m*|u+h+m*|h+m+', any: 'u+h+m*|e+h+m+|h+m+|m{2,}' };
const isUm = (w, l) => new RegExp(`^(${UMS[l] || UMS.any})$`, 'i').test(w.replace(/[^\p{L}]/gu, ''));

/* ---------- cutting ---------- */
/** Where to cut in the quiet between two words: just after the first one fades (tail), or just before the next one starts. */
function quietest(m, a, b, tail) {
  const r = m.rms; if (!r || b <= a) return (a + b) / 2; m.loud ??= [...r].filter(x => x > .003).sort((x, y) => x - y).at(-Math.ceil(r.length * .1)) || .05;
  const v = i => ((r[i - 1] || 0) + (r[i] || 0) * 2 + (r[i + 1] || 0)) / 4, i0 = Math.floor(a * 100), i1 = Math.ceil(b * 100); let lo = i0; for (let i = i0; i <= i1; i++) if (v(i) < v(lo)) lo = i;
  const th = Math.max(v(lo) * 1.5 + .003, m.loud * .1); let x = lo, y = lo, st = null; for (let i = i0; i <= i1 + 1; i++) { const q = i <= i1 && v(i) <= th; if (q && st == null) st = i; if (!q && st != null) { if (i - 1 - st > y - x) { x = st; y = i - 1; } st = null; } } // the longest quiet stretch
  const half = (y - x) / 200; return clamp(tail ? x / 100 + Math.min(.1, half) : y / 100 - Math.min(.12, half), a, b);
}
function span(all, i, j) { // timeline start and end for cutting tokens i..j
  const f = all[i], l = all[j], p = all[i - 1], n = all[j + 1], easy = c => c && !c.reverse && !c.curve; let a, b;
  if (f.gap) a = f.s + (i ? .15 : 0);
  else if (p && !p.gap && p.c === f.c && easy(f.c)) a = f.c.start + toLocal(f.c, quietest(media.get(f.c.media), Math.max(p.src.e - .1, (p.src.t + p.src.e) / 2), f.src.t + .02, true));
  else a = Math.max(f.c.start, p ? Math.min(f.s, Math.max(p.e, f.s - .12)) : f.s - .12);
  if (l.gap) b = l.e - (n ? .15 : 0);
  else if (n && !n.gap && n.c === l.c && easy(l.c)) b = l.c.start + toLocal(l.c, quietest(media.get(l.c.media), Math.min(l.src.e - .05, (l.src.t + l.src.e) / 2), n.src.t + .02, false));
  else b = Math.min(end(l.c), n ? Math.max(l.e, Math.min(n.s, l.e + .15)) : l.e + .15);
  if (!f.gap && a - f.c.start < .2) a = f.c.start; if (!l.gap && end(l.c) - b < .2) b = end(l.c);
  return [a, b];
}
/** Take stretches of time out of the whole video: picture, voice, captions and layers move together. Music plays on. */
export function cutSpans(list) {
  const mid = main().id, max = c => c.kind === 'audio' && !speaks(c), was = duration();
  for (const [a, b] of [...list].sort((x, y) => y[0] - x[0])) {
    const L = b - a; if (L < .03) continue;
    const slice = c => c.track === mid || c.cap || c.linked || c.kind === 'video' || (c.kind === 'audio' && speaks(c));
    for (const at of [a, b]) for (const c of [...P().clips]) if (slice(c) && at > c.start + .02 && at < end(c) - .02) splitClip(c, at);
    P().clips = P().clips.filter(c => {
      if (slice(c)) { if (c.start >= a - .025 && end(c) <= b + .025) return false; if (c.start >= b - .025) c.start = Math.max(0, c.start - L); return true; }
      if (c.start >= b) { c.start -= L; return true; } if (max(c)) { if (c.start > a) c.start = a; return true; }
      const over = Math.min(end(c), b) - Math.max(c.start, a); if (over > 0) { if (c.dur - over < .1) return false; c.dur -= over; if (c.start > a) c.start = a; } return true;
    });
  }
  const stop = P().clips.filter(c => !max(c)).reduce((m, c) => Math.max(m, end(c)), 0); for (const c of P().clips) if (max(c) && end(c) > stop && end(c) <= was + .05 && c.start < stop && isTimed(c)) c.dur = stop - c.start; // music that ended with the video still does
  if (S.magnet) { let t = 0; for (const c of P().clips.filter(c => c.track === mid).sort((x, y) => x.start - y.start)) { if (Math.abs(c.start - t) < .05) c.start = t; t = end(c); } }
  const ids = new Set(P().clips.map(c => c.id)); for (const i of [...S.sel]) if (!ids.has(i)) S.sel.delete(i); tidyTracks();
}
export function cutTokens(all, picked) { // picked: set of positions in `all`
  const runs = []; for (const i of [...picked].sort((a, b) => a - b)) { const r = runs.at(-1); if (r && r[1] === i - 1) r[1] = i; else runs.push([i, i]); }
  const spans = runs.map(([i, j]) => span(all, i, j)); pause(); edit(() => cutSpans(spans)); emit('select'); seek(Math.min(spans[0][0], duration())); return spans.reduce((s, [a, b]) => s + b - a, 0);
}

/* ---------- the panel ---------- */
let lang = 'en', refresh = () => {}, now = () => {};
export function setupScript() { on('change', () => refresh()); on('project', () => refresh()); on('time', () => now()); }
export function closeScript() { refresh = now = () => {}; }
async function read(redraw) {
  if (!P().clips.some(speaks)) return toast('Add a video with talking first, or record your voice.'); pause();
  const ac = new AbortController(), B = busy('Reading your video', 'Starting…', () => ac.abort());
  try { const w = await C.transcribe({ language: lang, translate: false }, (f, t) => B.set(f, t), ac.signal); if (!w.length) throw new Error('No words heard. Check the language, or that the video has clear speech.'); remember(w, lang); redraw(); }
  catch (e) { if (e.name !== 'AbortError') { console.error(e); toast(e.message, null, 8000); } } finally { B.close(); }
}
export function scriptP(redraw, captionStyle) {
  recall().then(got => got && refresh === mine && redraw());
  const L = h('select', { 'aria-label': 'Spoken language' }, Object.entries(C.LANGS).map(([k, v]) => h('option', { value: k, selected: k === lang }, v))); L.onchange = () => { lang = L.value; };
  let all = tokens(), sig = '', a = -1, b = -1, drag = false; const picked = () => { const s = new Set(); if (a >= 0) for (let i = Math.min(a, b); i <= Math.max(a, b); i++) s.add(i); return s; };
  const box = h('div', { class: 'script', tabIndex: 0, role: 'group', 'aria-label': 'What was said. Use the arrow keys to move, hold Shift to select, and press Delete to cut.' }); let el = [];
  const info = h('span', { class: 'note grow', 'aria-live': 'polite' }), cutB = btn('Cut', 'split', () => cut(picked()), { class: 'btn main' }), bar = h('div', { class: 'scriptbar', hidden: true }, info, btn('Clear', null, () => { a = b = -1; paint(); }), cutB);
  const ums = btn('Remove “ums”', 'wand', () => { const s = new Set(all.flatMap((t, i) => (t.um ? [i] : []))); if (s.size) cut(s, `Removed ${s.size} ${s.size > 1 ? '“ums”' : '“um”'}.`); }, { class: 'btn wide' });
  const cut = (s, msg) => { if (!s.size) return; const secs = cutTokens(all, s); a = b = -1; toast(msg || `Cut ${secs.toFixed(1)} seconds out of the video. Undo brings it back.`); };
  const paint = () => { const s = picked(); el.forEach((x, i) => x.classList.toggle('on', s.has(i))); bar.hidden = !s.size; info.textContent = s.size === 1 ? '1 word selected' : `${s.size} words selected`; if (s.size === 1 && all[[...s][0]].gap) info.textContent = 'Pause selected'; };
  const build = () => {
    all = tokens(); const k = all.map(t => (t.w || '~') + t.s.toFixed(2)).join(); if (k === sig && el.length) return; sig = k; a = b = -1; el = []; const out = []; let para = h('p', {}), n = 0;
    all.forEach((t, i) => {
      const x = t.gap ? h('span', { class: 'gap', 'data-i': i, title: 'Quiet part' }, `${(t.e - t.s).toFixed(1)} s pause`) : h('span', { class: t.um ? 'um' : '', 'data-i': i }, t.w); el.push(x);
      if (!n && !t.gap) para.append(h('button', { class: 'stamp', tabIndex: -1, title: 'Go here', onclick: () => seek(t.s + .01) }, fmt(t.s, 0))); para.append(x, ' '); if (!t.gap) n++;
      if (n && ((/[.!?…]$/.test(t.w || '') && n > 24) || (t.gap && t.e - t.s > 2) || n > 70)) { out.push(para); para = h('p', {}); n = 0; }
    }); if (para.childNodes.length) out.push(para); box.replaceChildren(...out);
    const c = all.filter(t => t.um).length; ums.disabled = !c; ums.lastChild.textContent = c ? `Remove “ums” (${c})` : 'No “ums” found'; paint(); now();
  };
  const at = e => { const x = document.elementFromPoint(e.clientX, e.clientY)?.closest?.('[data-i]'); return x && box.contains(x) ? +x.dataset.i : -1; };
  box.onpointerdown = e => { if (e.button || e.target.closest('.stamp')) return; const i = at(e); if (i < 0) { a = b = -1; return paint(); } if (e.shiftKey && a >= 0) b = i; else { a = b = i; seek(all[i].s + .01); } drag = true; box.setPointerCapture(e.pointerId); paint(); };
  box.onpointermove = e => { if (!drag) return; const i = at(e); if (i >= 0 && i !== b) { b = i; paint(); } }; box.onpointerup = box.onpointercancel = () => { drag = false; };
  box.ondblclick = e => { const i = at(e); if (i < 0) return; a = b = i; const stop = t => t.gap || /[.!?…]$/.test(t.w); while (a > 0 && !stop(all[a - 1])) a--; while (b < all.length - 1 && !stop(all[b]) && !all[b + 1].gap) b++; paint(); }; // the whole sentence
  box.onkeydown = e => { const m = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (m && all.length) { b = clamp((b < 0 ? (m > 0 ? -1 : 1) : b) + m, 0, all.length - 1); if (!e.shiftKey || a < 0) { a = b; seek(all[b].s + .01); } el[b].scrollIntoView({ block: 'nearest' }); paint(); } else if ((e.key === 'Delete' || e.key === 'Backspace') && a >= 0) cut(picked()); else if (e.key === 'Escape' && a >= 0) { a = b = -1; paint(); } else return; e.preventDefault(); e.stopPropagation(); };
  let live = null; const mine = refresh = () => { const t = tokens(); if (!t.length !== !all.length) return redraw(); build(); };
  now = () => { const i = all.findIndex(t => !t.gap && S.time >= t.s - .02 && S.time < t.e + .05), x = el[i]; if (x === live) return; live?.classList.remove('now'); x?.classList.add('now'); live = x; };
  const lang2 = h('label', { class: 'fld' }, h('span', {}, 'Spoken language'), L); setTimeout(() => { if (all.length) build(); });
  if (!all.length) return [h('h2', {}, 'Script'), h('p', { class: 'note', style: { 'margin-bottom': '12px' } }, 'See everything you said as text. Delete words, and that part of the video goes too.'), h('div', { class: 'stack' }, lang2, btn('Read my video', 'script', () => read(redraw), { class: 'btn main wide' }), h('p', { class: 'note' }, 'Listens on this computer. Nothing is uploaded.'))];
  const missed = P().clips.some(c => speaks(c) && !media.get(c.media).words);
  return [h('h2', {}, 'Script'), h('p', { class: 'note' }, 'Click a word to go there. Drag over words, or double-click for a whole sentence, then press Cut.'), h('div', { class: 'stack', style: { margin: '10px 0' } }, ums), box, bar,
    h('div', { class: 'stack', style: { 'margin-top': '14px' } }, btn('Make captions from this', 'captions', () => { C.makeCaps(C.fromWords(all.filter(t => !t.gap && !t.um).map(t => ({ w: t.w, t: t.s, e: t.e })), 4), captionStyle()); toast(`Made ${C.capClips().length} captions.`); }, { class: 'btn wide' }), lang2, btn(missed ? 'Read the new clips' : 'Read it again', 'reset', () => read(redraw), { class: 'btn wide' }))];
}
