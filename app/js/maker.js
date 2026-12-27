// Quick video: pick clips, a style, a song and a length, and get a finished first version to adjust.
import { S, P, media, on, begin, commit, cancelBegin, undo, select, addToMain, addOver, clipFromMedia, duration, clamp, tidyTracks, mainClips } from './state.js';
import { h, btn, modal, busy, toast, pickFiles } from './dom.js';
import { VideoReader, canvas, importFile } from './media.js';
import { beats } from './audio.js';
import { ALL_MUSIC, preview, previewing, stopPreview, makeSound } from './music.js';
import { STYLES, dress, addFiles } from './actions.js';
import { loadFonts } from './render.js';
import { saveNow, keepMedia } from './storage.js';
import { audioCtx, pause, play, redraw, seek } from './player.js';
import { getBrand, logoMedia, paintBrand, placeLogo } from './brand.js';
import { holdPerson } from './reframe.js';
import { chooseFiles } from './panels.js';

const opt = { style: 'vlog', song: '', len: 30, shape: 'wide', talk: false, brand: true };
/** Looks through a video and marks how good each second is: sharp, well lit, with some movement but no wild shaking. */
async function rate(m, stop) {
  const n = clamp(Math.floor(m.dur), 1, 40), step = m.dur / n, rd = new VideoReader(m, 160, true), cv = canvas(80, 45), g = cv.getContext('2d', { willReadFrequently: true }), out = []; let was = null;
  try { for (let i = 0; i < n; i++) { if (stop()) break; const img = await rd.frameAt((i + .5) * step); if (!img) continue; g.drawImage(img, 0, 0, 80, 45); const d = g.getImageData(0, 0, 80, 45).data, y = new Float32Array(3600); let sum = 0; for (let k = 0; k < 3600; k++) { y[k] = d[k * 4] * .3 + d[k * 4 + 1] * .59 + d[k * 4 + 2] * .11; sum += y[k]; } const mean = sum / 3600; let sharp = 0, move = 0; for (let k = 81; k < 3600; k++) { sharp += Math.abs(y[k] - y[k - 1]) + Math.abs(y[k] - y[k - 80]); if (was) move += Math.abs(y[k] - was[k]); } was = y; sharp /= 3600; move /= 3600;
    out.push({ t: (i + .5) * step, s: Math.min(1, sharp / 14) + (mean < 28 || mean > 235 ? -1.2 : .5 - Math.abs(mean - 125) / 400) + (move > 45 ? -.4 : Math.min(.5, move / 24)) - (i === 0 && n > 3 ? .15 : 0) }); if (i % 4 === 0) await new Promise(r => setTimeout(r)); } } finally { rd.close(); }
  return out;
}
/** Start time of the best `len` seconds between a and z. */
function best(marks, len, a, z) {
  const top = Math.max(a, z - len); let b = -9, at = a; for (let t = a; t <= top + .001; t += Math.max(.25, (top - a) / 60)) { const l = marks.filter(k => k.t >= t - .3 && k.t <= t + len + .3), s = l.length ? l.reduce((n, k) => n + k.s, 0) / l.length : 0; if (s > b + 1e-6) { b = s; at = t; } } return at;
}
async function make(list, title) {
  const st = STYLES.find(s => s.id === opt.style), X = ALL_MUSIC.find(m => m.id === (opt.song || st.music)), size = { wide: [1920, 1080], tall: [1080, 1920], square: [1080, 1080] }[opt.shape]; let off = false, open = false; const B = busy('Making your video', 'Saving what you had…', () => { off = true; });
  try {
    if (P().clips.length) await saveNow('Before the quick video');
    B.set(.05, 'Getting the song…'); let song = [...media.values()].find(v => v.builtin === X.id && v.dur >= Math.min(opt.len, 60) - 1); if (!song) { song = await importFile(await makeSound(X.id, Math.max(20, opt.len + 4)), { name: X.name, music: true, builtin: X.id }); keepMedia(song); } await song.ready; if (off) return;
    B.set(.15, 'Finding the beat…'); const bt = await beats(song, 0, Math.min(song.dur, opt.len + 2)).catch(() => []);
    const marks = new Map(); for (const [i, m] of list.entries()) { if (off) return; B.set(.25 + .6 * i / list.length, `Looking for the best moments (${i + 1} of ${list.length})`); if (m.kind === 'video') marks.set(m.id, await rate(m, () => off)); } if (off) return;
    // how long each shot is: snappier for fast styles, and always enough shots to use every clip once
    const pace = st.trans[1] <= .4 ? 2 : st.trans[1] <= .6 ? 2.6 : 3.8, room = list.reduce((s, m) => s + (m.kind === 'image' ? 4 : m.dur), 0), want = Math.min(opt.len, room), shots = clamp(Math.round(want / pace), Math.min(list.length, Math.floor(want / .8)), 90), ideal = want / shots;
    const cuts = []; let t = 0; for (let i = 0; i < shots && t < want - .4; i++) { const aim = Math.min(want, t + ideal), near = bt.filter(b => b > t + Math.max(.6, ideal * .55) && b < t + ideal * 1.5).sort((a, b) => Math.abs(a - aim) - Math.abs(b - aim))[0], e = i === shots - 1 ? want : Math.min(want, near ?? aim); cuts.push(e - t); t = e; }
    // share the shots out: longer videos get more of them
    const parts = list.map(m => ({ m, n: 0, left: m.kind === 'image' ? 4 : m.dur })); for (const len of cuts) { const p = parts.filter(p => p.left > .5).sort((a, b) => a.n / Math.sqrt(a.m.kind === 'image' ? 2 : a.m.dur) - b.n / Math.sqrt(b.m.kind === 'image' ? 2 : b.m.dur) || a.n - b.n)[0]; if (!p) break; p.n++; p.left -= p.m.kind === 'image' ? 4 : len; }
    const never = parts.filter(p => !p.n); for (const p of never) { const rich = parts.slice().sort((a, b) => b.n - a.n)[0]; if (rich.n > 1) { rich.n--; p.n++; } }
    B.set(.9, 'Putting it together…'); const plan = []; let k = 0; for (const p of parts) { const slot = p.m.dur / p.n; for (let i = 0; i < p.n && k < cuts.length; i++) { const len = cuts[k++]; if (p.m.kind === 'image') { plan.push({ m: p.m, at: 0, len }); continue; } const L = Math.min(len, slot); plan.push({ m: p.m, len: L, at: best(marks.get(p.m.id), L, i * slot, (i + 1) * slot) }); } } // each shot comes from its own stretch of the clip, so none repeat
    if (!plan.length) throw new Error('These clips are too short to make a video from.'); const logo = opt.brand && getBrand() ? await logoMedia() : null; if (off) return;
    pause(); select([]); begin(); open = true; const p = P(); p.clips = []; p.markers = []; p.w = size[0]; p.h = size[1]; p.sized = true; S.magnet = true;
    for (const { m, at, len } of plan) { const c = clipFromMedia(m); c.dur = len; c.in = at; c.fit = 'fill'; if (m.kind === 'video') { c.vol = opt.talk ? 1 : 0; if (!opt.talk) c.mute = true; c.fadeIn = c.fadeOut = opt.talk ? .08 : 0; } addToMain(c); }
    const name = title.trim(), tt = dress({ ...st, size: null }, name || ' '); if (!name) p.clips = p.clips.filter(c => c !== tt); const D = duration(), z = mainClips().at(-1); z.animOut = { type: 'fade', dur: Math.min(.7, z.dur / 2) };
    for (let s = 0; s < D - .3; s += song.dur) { const a = clipFromMedia(song); a.styled = true; a.duck = opt.talk; a.vol = opt.talk ? .5 : .85; a.dur = Math.min(song.dur, D - s); if (s + a.dur >= D - .1) a.fadeOut = Math.min(1.5, D / 4); addOver(a, s); }
    if (opt.brand && getBrand()) { paintBrand(); placeLogo(logo); } tidyTracks(); if (opt.shape !== 'wide') { const r = await holdPerson(mainClips().filter(c => c.kind === 'video'), f => B.set(.9 + f * .1, 'Keeping people in view…'), () => off).catch(e => (console.warn('follow', e), {})); if (!r) return; } open = false; commit(); S.time = 0; await loadFonts(); redraw(); seek(0);
    toast(`Made a video of ${Math.round(D)} seconds from ${new Set(plan.map(x => x.m.id)).size === 1 ? 'your clip' : new Set(plan.map(x => x.m.id)).size + ' files'}. Change anything you like.`, { label: 'Undo', fn: () => undo() }, 12000); return true;
  } catch (e) { console.error(e); toast(e.message, null, 7000); } finally { if (open) cancelBegin(); B.close(); }
}
export async function quickVideo() {
  const files = () => [...media.values()].filter(m => (m.kind === 'video' || m.kind === 'image') && !m.builtin); if (!files().length) { await chooseFiles(); if (!files().length) return; }
  if (!opt.touched) { opt.touched = true; opt.shape = P().h > P().w * 1.1 ? 'tall' : 'wide'; } pause(); const picked = new Set(files().map(m => m.id)), box = h('div', { class: 'grid picks' }), go = btn('Make my video', 'wand', async () => { const l = files().filter(m => picked.has(m.id)); if (!l.length) return toast('Pick at least one clip.'); stopPreview(); d.close(); if (await make(l, title.value)) play(); }, { class: 'btn main' });
  const draw = () => { const l = files(); box.replaceChildren(...l.map(m => { const cv = canvas(160, 100), g = cv.getContext('2d'), f = m.thumbs[Math.min(1, m.thumbs.length - 1)]; g.fillStyle = '#212327'; g.fillRect(0, 0, 160, 100); if (f) { const k = Math.max(160 / f.width, 100 / f.height); g.drawImage(f, (160 - f.width * k) / 2, (100 - f.height * k) / 2, f.width * k, f.height * k); } const b = h('button', { type: 'button', class: 'tile', 'aria-pressed': String(picked.has(m.id)), title: m.name, onclick: () => { picked.has(m.id) ? picked.delete(m.id) : picked.add(m.id); b.setAttribute('aria-pressed', String(picked.has(m.id))); go.disabled = !picked.size; } }, cv, h('b', {}, m.name)); return b; })); go.disabled = !picked.size; }; draw();
  const sel = (label, opts, v, fn) => { const s = h('select', { 'aria-label': label }, opts); s.value = v; s.onchange = () => fn(s.value); return h('label', { class: 'f two' }, h('span', {}, label), s); };
  const seg = (label, opts, k) => { const b = opts.map(([v, t]) => h('button', { type: 'button', 'aria-pressed': String(opt[k] === v), onclick: () => { opt[k] = v; b.forEach((x, i) => x.setAttribute('aria-pressed', String(opts[i][0] === v))); } }, t)); return h('div', { class: 'f two' }, h('span', {}, label), h('div', { class: 'seg', role: 'group', 'aria-label': label }, b)); };
  const tick = (label, k, note) => { const i = h('input', { type: 'checkbox', role: 'switch', checked: opt[k] }); i.onchange = () => { opt[k] = i.checked; }; return h('label', { class: 'sw' }, i, h('span', {}, label, note && h('small', {}, note))); };
  const note = h('p', { class: 'note' }), style = () => STYLES.find(s => s.id === opt.style), songId = () => opt.song || style().music, say = () => { note.textContent = style().note + '.'; first.textContent = 'Goes with the style: ' + ALL_MUSIC.find(m => m.id === style().music)?.name; }, first = h('option', { value: '' });
  const moods = [...new Set(ALL_MUSIC.map(m => m.mood))], song = sel('Song', [first, ...moods.map(k => h('optgroup', { label: k }, ALL_MUSIC.filter(m => m.mood === k).map(m => h('option', { value: m.id }, m.name))))], opt.song, v => { opt.song = v; stopPreview(); });
  const hear = btn('Listen', 'play', () => { if (previewing()) return stopPreview(); audioCtx(); preview(songId()).catch(e => toast(e.message)); }); let open = true; on('preview', p => { if (open) hear.lastChild.textContent = p ? (p.state === 'loading' ? 'Loading…' : 'Stop') : 'Listen'; });
  const title = h('input', { class: 'txt', placeholder: 'No title', maxLength: 60, value: P().name === 'My video' ? '' : P().name, 'aria-label': 'Title' });
  const d = modal('Make a quick video', [h('div', { class: 'makebox' }, h('div', {}, h('h3', { style: { 'margin-top': 0 } }, 'Clips and photos'), box, btn('Add more', 'plus', async () => { const was = new Set(files().map(m => m.id)); const f = await pickFiles('video/*,image/*,.mkv,.mov', true); if (f.length) { await addFiles(f, false); for (const m of files()) if (!was.has(m.id)) picked.add(m.id); draw(); } }, { class: 'btn wide' })),
    h('div', { class: 'stack' }, sel('Style', STYLES.map(s => h('option', { value: s.id }, s.name)), opt.style, v => { opt.style = v; stopPreview(); say(); }), note, song, h('div', { class: 'row' }, hear), seg('Length', [[15, '15 s'], [30, '30 s'], [60, '1 min'], [120, '2 min']], 'len'), seg('Shape', [['wide', 'Wide'], ['tall', 'Tall'], ['square', 'Square']], 'shape'), h('label', { class: 'f two' }, h('span', {}, 'Title'), title), tick('Keep the sound in my clips', 'talk', 'The song gets quieter when someone talks'), getBrand() && tick('Add my brand', 'brand'))),
    h('div', { class: 'acts' }, h('span', { class: 'note grow' }, P().clips.length ? 'This replaces what is on the timeline. Undo brings it back.' : 'You can change everything afterwards.'), go)], { class: 'maker', onclose: () => { open = false; stopPreview(); } }); say(); song.querySelector('select').value = opt.song;
}
