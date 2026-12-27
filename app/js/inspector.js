// The right-hand settings for whatever is selected.
import { followMe } from './reframe.js';
import { S, P, media, on, edit, commit, begin, selected, clipById, isTimed, hasSound, poseAt, setPose, toggleKf, kfNear, setSpeed, CURVES, prevAdjacent, pack, clamp, end, uid, main, trackById, untangle } from './state.js';
import { h, btn, icon, $, toast, busy, pickFiles, modal } from './dom.js';
import { ADJUST, EFFECTS, LOOKS, TRANSITIONS, luts, parseCube } from './fx.js';
import { ANIMS, MOTIONS, BLENDS, FONTS, SHAPES, loadFonts, boxOf } from './render.js';
import { redraw, dropReaders, player, play, pause, seek } from './player.js';
import { learnNoise } from './audio.js';
import { loadCutout, forgetMasks } from './cutout.js';
import { analyseShake, follow } from './vision.js';
import * as A from './actions.js';
import { setStr, capClips } from './captions.js';
import { store } from './storage.js';
import { cleanVoice } from './voice.js';

let syncs = [], tab = 'look', root, sig = ''; export const hooks = {};
const sel = () => selected(); const one = () => sel()[0];
const each = (f, key) => edit(() => sel().forEach(f), key);
/* controls */
export function slider(label, get, set, min, max, step, o = {}) {
  const k = o.k || 1, show = v => (o.fmt ? o.fmt(v) : Math.round(v * k * 100) / 100 + (o.unit || '')); const r = h('input', { type: 'range', min, max, step, id: 's' + uid(), 'aria-label': label }), n = h('input', { class: 'num', 'aria-label': label + ' value', inputMode: 'decimal' }); const key = label + uid();
  r.oninput = () => set(+r.value, key); r.ondblclick = () => o.def != null && set(o.def, uid()); n.onchange = () => { const v = parseFloat(n.value); if (!isNaN(v)) set(clamp(v / k, o.min ?? min, o.max ?? max), uid()); sync(); }; n.onfocus = () => n.select(); n.onkeydown = e => { if (e.key === 'Enter') n.blur(); };
  const sync = () => { const v = get(); if (v == null) return; if (document.activeElement !== r || Math.abs(r.value - v) > step) r.value = v; if (document.activeElement !== n) n.value = show(v); }; syncs.push(sync); sync(); return h('div', { class: 'f' }, h('label', { htmlFor: r.id }, label), r, n);
}
export function toggle(label, get, set, note) { const i = h('input', { type: 'checkbox', role: 'switch' }); i.onchange = () => set(i.checked); const sync = () => { i.checked = !!get(); }; syncs.push(sync); sync(); return h('label', { class: 'sw' }, i, h('span', {}, label, note && h('small', {}, note))); }
export function choose(label, opts, get, set) { const s = h('select', { 'aria-label': label, id: 'c' + uid() }, Object.entries(opts).map(([v, t]) => h('option', { value: v }, t))); s.onchange = () => set(s.value); const sync = () => { s.value = get() ?? ''; }; syncs.push(sync); sync(); return h('div', { class: 'f two' }, h('label', { htmlFor: s.id }, label), s); }
export function seg(label, opts, get, set) { const b = Object.entries(opts).map(([v, t]) => h('button', { type: 'button', onclick: () => { set(v); sync(); }, 'data-v': v, title: t.title }, t.icon ? icon(t.icon, 16) : t)); const sync = () => { const g = String(get() ?? ''); b.forEach(x => x.setAttribute('aria-pressed', x.dataset.v === g)); }; syncs.push(sync); sync(); return h('div', { class: 'seg', role: 'group', 'aria-label': label }, b); }
export function colour(label, get, set) { const i = h('input', { type: 'color', 'aria-label': label }), key = uid(); i.oninput = () => set(i.value, key); const sync = () => { if (document.activeElement !== i) i.value = get() || '#000000'; }; syncs.push(sync); sync(); return h('div', { class: 'f two' }, h('label', {}, label), i); }
const more = (title, ...k) => h('details', { open: opened.has(title), ontoggle: e => (e.target.open ? opened.add(title) : opened.delete(title)) }, h('summary', {}, title), h('div', { class: 'stack' }, k)); const opened = new Set(); const extra = (...k) => more('More', ...k); // the settings most people never need
const prop = (k, f) => [() => one()?.[k], (v, key) => each(c => { c[k] = v; f?.(c); }, key)];
const sub = (o, k, d = 0) => [() => one()?.[o]?.[k] ?? d, (v, key) => each(c => { c[o] = { ...(c[o] || {}), [k]: v }; }, key)];

export function setupInspector(el) { root = el; on('select', () => { S.raw = null; build(); }); on('project', () => { sig = ''; build(); }); on('change', () => { const s = sign(); if (s !== sig) build(); else syncs.forEach(f => f()); }); on('time', () => { if (one()?.kf?.length) syncs.forEach(f => f()); }); on('thumb', () => {}); }
let kind = '', want = '';
export const showTab = t => { tab = want = t; sig = ''; build(); };
const sign = () => sel().map(c => [c.id, c.kind, !!c.mute, !!c.key?.on, !!c.mask?.type, !!c.trans, c.shape?.type, !!c.text?.stroke, !!c.text?.box, !!c.text?.hl, c.cap, !!c.lut, !!c.stab, !!c.ai, luts.size].join()).join('|') + tab;
function build() {
  const s = sel(); document.body.classList.toggle('sel', s.length > 0); sig = sign(); syncs = []; const y = root.scrollTop;
  if (!s.length) { root.replaceChildren(...blank()); return; }
  const c = s[0], same = s.every(x => x.kind === c.kind), vis = s.every(x => x.kind !== 'audio'), snd = s.every(hasSound), timed = s.every(isTimed), pic = s.every(x => x.kind === 'video' || x.kind === 'image');
  const tabs = {}; if (same && c.kind === 'text') tabs.text = 'Text'; if (vis) tabs.look = 'Picture'; if (pic) tabs.colour = 'Colour'; if (snd) tabs.sound = 'Sound'; if (timed) tabs.speed = 'Speed'; if (vis) tabs.move = 'Motion'; if (!tabs[tab] || c.kind !== kind) tab = tabs[want] ? want : Object.keys(tabs)[0]; kind = c.kind; want = '';
  const T = h('div', { class: 'tabs', role: 'tablist' }, Object.entries(tabs).map(([k, v]) => h('button', { role: 'tab', 'aria-selected': k === tab, onclick: () => { tab = k; build(); root.scrollTop = 0; } }, v)));
  const title = s.length > 1 ? `${s.length} clips` : c.kind === 'text' ? (c.cap ? 'Caption' : c.sticker ? 'Sticker' : 'Text') : c.name || 'Clip';
  root.replaceChildren(h('div', { class: 'row', style: { 'flex-wrap': 'nowrap', 'margin-bottom': '8px' } }, h('h2', { class: 'grow', style: { margin: 0, overflow: 'hidden', 'text-overflow': 'ellipsis', 'white-space': 'nowrap' }, title }, title), h('button', { class: 'ib', 'aria-label': 'Close', title: 'Close', onclick: () => hooks.deselect() }, icon('x'))), T, h('div', { class: 'stack' }, ({ text: textTab, look: lookTab, colour: colourTab, sound: soundTab, speed: speedTab, move: moveTab })[tab](c, s))); root.scrollTop = y;
}
function blank() {
  const p = P(); return [h('h2', {}, 'Project'), h('p', { class: 'note' }, 'Click a clip to change it. These settings are for the whole video.'), h('div', { class: 'stack', style: { 'margin-top': '14px' } },
    choose('Frame rate', { 24: '24 (film)', 25: '25', 30: '30 (usual)', 50: '50', 60: '60 (smooth)' }, () => P().fps, v => edit(() => { P().fps = +v; })), colour('Background', () => P().bg, (v, k) => edit(() => { P().bg = v; }, k)),
    toggle('Close gaps by itself', () => S.magnet, v => { S.magnet = v; if (v) edit(() => pack()); store.put('kv', v, 'magnet').catch(() => {}); }, 'Main clips always sit end to end'), toggle('Smooth preview', () => S.light !== false, v => { S.light = v; dropReaders(); }, 'Plays light copies of big videos. Exports use the originals.'))];
}
const poseS = (label, k, min, max, step, o) => slider(label, () => { const c = one(); return c && poseAt(c, S.time - c.start)[k]; }, (v, key) => each(c => setPose(c, { [k]: v }), key), min, max, step, o);
const kfBtn = () => { const b = btn('Keyframe', 'diamond', () => each(toggleKf), { title: 'Remember the position, size, rotation, opacity and volume at the red line. Add another later and it moves between them.' }); const f = () => { const c = one(); if (!c) return; const on = c.kf.length && kfNear(c, S.time - c.start); b.classList.toggle('on', !!on); b.lastChild.textContent = on ? 'Remove keyframe' : 'Add keyframe'; }; syncs.push(f); f(); return b; };
function lookTab(c, s) {
  const pic = c.kind !== 'text' && c.kind !== 'shape', hide = c.shape?.type.startsWith('hide');
  return [
    c.kind === 'shape' && (hide ? [seg('Style', { hideblur: 'Blur', hidepixel: 'Mosaic' }, () => one()?.shape.type, v => each(x => { x.shape = { ...x.shape, type: v }; })), seg('Outline', { true: 'Oval', false: 'Box' }, () => !!one()?.shape.oval, v => each(x => { x.shape = { ...x.shape, oval: v === 'true' }; })), slider('Strength', ...sub('shape', 'amt', .6), .05, 1, .01, { k: 100 })] : [colour('Fill', ...sub('shape', 'fill', '#ffffff')), colour('Outline', ...sub('shape', 'stroke', '#000000')), slider('Outline width', ...sub('shape', 'strokeW', 0), 0, 20, .5)]),
    c.kind === 'shape' && [slider('Width', ...sub('shape', 'w', 1), .1, 6, .05), slider('Height', ...sub('shape', 'h', 1), .1, 6, .05)],
    pic && seg('Fit', { fit: 'Fit inside', fill: 'Fill frame' }, () => one()?.fit, v => each(x => { x.fit = v; x.bgBlur = false; })),
    pic && !c.brand && c.track === main().id && btn('Keep the person in view', 'person', () => followMe(s.map(x => x.id)), { class: 'btn wide', title: 'For tall or square videos: the picture moves so the person is never cut off' }),
    poseS('Size', 'scale', .05, 4, .01, { k: 100, unit: '%', def: 1, max: 20 }),
    pic && h('div', { class: 'row' }, btn('Flip', 'flipv', () => each(x => { x.flipH = !x.flipH; })), btn('Flip up', 'flip', () => each(x => { x.flipV = !x.flipV; })), btn('Reset', 'reset', () => each(x => Object.assign(x, { x: 0, y: 0, scale: 1, rot: 0, op: 1, kf: [], flipH: false, flipV: false, crop: null })))),
    pic && toggle('Blurred background', () => one()?.bgBlur, v => each(x => { x.bgBlur = v; if (v) x.fit = 'fit'; }), 'Fills empty bars with a soft copy'),
    pic && [more('Remove background', cutTools(c)), more('Crop', ['l', 'r', 't', 'b'].map((k, i) => slider(['From left', 'From right', 'From top', 'From bottom'][i], () => one()?.crop?.[k] ?? 0, (v, key) => each(x => { const q = { l: 0, r: 0, t: 0, b: 0, ...x.crop }, op = { l: 'r', r: 'l', t: 'b', b: 't' }[k]; q[k] = Math.min(v, .95 - q[op]); x.crop = q; }, key), 0, .9, .005, { k: 100, unit: '%', def: 0 })), slider('Round corners', () => one()?.round || 0, (v, key) => each(x => { x.round = v; }, key), 0, 1, .01, { k: 100, def: 0 }))],
    extra(poseS('Left / right', 'x', -1, 1, .002, { k: 100, def: 0, max: 5, min: -5 }), poseS('Up / down', 'y', -1, 1, .002, { k: 100, def: 0, max: 5, min: -5 }), poseS('Rotate', 'rot', -180, 180, .5, { unit: '°', def: 0, max: 3600, min: -3600 }), poseS('Opacity', 'op', 0, 1, .01, { k: 100, unit: '%', def: 1 }), h('div', { class: 'row' }, kfBtn(), c.kf.length > 1 && btn('Clear all', null, () => each(x => { Object.assign(x, poseAt(x, S.time - x.start)); x.kf = []; delete x.tracked; }))),
      pic && more('Mask', maskTools(c)),
      c.kind === 'video' && more('Steady shaky video', stabTools(c)),
    (c.kind !== 'video' || c.track !== main().id) && s.length === 1 && more('Follow something', h('p', { class: 'note' }, 'Makes this stick to a moving thing in the video below it, such as a face.'), btn('Pick what to follow', 'person', () => doFollow(one().id), { class: 'btn wide' })),
    more('Blend', choose('Blend', BLENDS, ...prop('blend')))),
  ];
}
async function doFollow(id) { const t = S.time, c0 = clipById(id); if (t < c0.start || t >= end(c0)) return toast('Drag the red line to a moment where this clip is showing.'); hooks.pick('Click the thing to follow', async (x, y) => { const B = busy('Following', 'Watching the video…'); try { const c = clipById(id); const J = structuredClone(c), n = await follow(J, x, y, t, f => B.set(f)); edit(() => { const k = clipById(id); k.kf = J.kf; k.tracked = true; }); toast(`Followed it for ${n.toFixed(1)} seconds.`); } catch (e) { toast(e.message, null, 6000); } finally { B.close(); } }, id); }
function cutTools() {
  const m = () => media.get(one().media); return [toggle('Cut out the person', () => one()?.cutout, async v => { if (v) { const B = busy('Getting the cut-out tool ready', 'This happens once.'); B.set(.5); try { await loadCutout(); } catch (e) { console.error(e); B.close(); toast('The cut-out tool couldn’t start in this browser. Try the latest Chrome or Edge.'); return build(); } B.close(); } forgetMasks(); each(x => { x.cutout = v; }); }, 'No green screen needed'),
    toggle('Green screen', () => one()?.key?.on, v => { each(x => { x.key = { color: '#00d000', tol: .4, soft: .25, ...x.key, on: v }; }); if (v) pickKey(); }, 'Removes one solid colour'),
    one()?.key?.on && [h('div', { class: 'row' }, btn('Pick the colour', 'image', pickKey)), colour('Colour', ...sub('key', 'color', '#00ff00')), slider('Amount', ...sub('key', 'tol', .4), .02, 1, .01, { k: 100 }), slider('Soft edge', ...sub('key', 'soft', .25), 0, 1, .01, { k: 100 })]];
}
function pickKey() { const id = one()?.id; if (!id) return; hooks.pickColour('Click the background colour to remove', id, col => edit(() => { const c = clipById(id); c.key = { ...c.key, on: true, color: col }; })); }
const M0 = { x: .5, y: .5, w: .6, h: .7, rot: 0, feather: .1, inv: false };
function maskTools(c) { return [seg('Mask', { '': 'None', circle: 'Circle', box: 'Box', split: 'Split', band: 'Band' }, () => one()?.mask?.type || '', v => each(x => { x.mask = v ? { ...M0, ...x.mask, type: v } : null; })), c.mask?.type && [slider('Left / right', ...sub('mask', 'x'), 0, 1, .005, { k: 100 }), slider('Up / down', ...sub('mask', 'y'), 0, 1, .005, { k: 100 }), c.mask.type !== 'split' && c.mask.type !== 'band' && slider('Width', ...sub('mask', 'w'), .02, 1.5, .01, { k: 100 }), c.mask.type !== 'split' && slider('Height', ...sub('mask', 'h'), .02, 1.5, .01, { k: 100 }), slider('Rotate', ...sub('mask', 'rot'), -180, 180, 1, { unit: '°', def: 0 }), slider('Soft edge', ...sub('mask', 'feather'), 0, 1, .01, { k: 100 }), toggle('Hide the inside instead', ...sub('mask', 'inv', false))]]; }
function stabTools(c) { return [toggle('Steady this clip', () => !!one()?.stab, async v => { if (v) { const m = media.get(c.media), B = busy('Steadying', 'Measuring the camera shake…'); try { await analyseShake(m, f => B.set(f)); } catch (e) { console.error(e); toast('Couldn’t measure the shake in this clip.'); return build(); } finally { B.close(); } } each(x => { if (x.kind === 'video' && x.media === c.media) x.stab = v ? .5 : 0; }); }, 'Zooms in slightly to hide the edges'), c.stab && slider('Strength', ...prop('stab'), .05, 1, .05, { k: 100 })]; }
function colourTab(c) {
  const adj = ([k, l]) => slider(l, ...sub('adj', k), k === 'fade' || k === 'sharp' ? 0 : -1, 1, .01, { k: 100, def: 0 });
  return [slider('Filter strength', () => one()?.lookAmt ?? 1, (v, k) => each(x => { x.lookAmt = v; }, k), 0, 1.5, .01, { k: 100, unit: '%', def: 1 }), h('p', { class: 'note' }, 'Pick filters in the Filters panel on the left.'), ...ADJUST.slice(0, 4).map(adj),
    h('div', { class: 'row' }, btn('Reset colour', 'reset', () => each(x => Object.assign(x, { adj: {}, look: '', lookAmt: 1, lut: null }))), btn('Use on all clips', 'copy', () => { const s = one(); edit(() => { for (const x of P().clips) if (x.kind === 'video' || x.kind === 'image') Object.assign(x, structuredClone({ adj: s.adj, look: s.look, lookAmt: s.lookAmt, lut: s.lut, lutAmt: s.lutAmt })); }); toast('Applied to every clip.'); })),
    more('Effects', EFFECTS.map(([k, l]) => slider(l, ...sub('fx', k), 0, 1, .01, { k: 100, def: 0 }))),
    extra(...ADJUST.slice(4).map(adj), more('Colour file (LUT)', luts.size > 0 && choose('LUT', { '': 'None', ...Object.fromEntries([...luts.values()].map(l => [l.id, l.name])) }, () => one()?.lut || '', v => each(x => { x.lut = v || null; })), c.lut && slider('Strength', () => one()?.lutAmt ?? 1, (v, k) => each(x => { x.lutAmt = v; }, k), 0, 1, .01, { k: 100 }), btn('Load a .cube file', 'folder', async () => { const [f] = await pickFiles('.cube'); if (!f) return; try { const l = parseCube(uid(), f.name.replace(/\.cube$/i, ''), await f.text()); store.put('kv', [...luts.values()].map(({ id, name, text }) => ({ id, name, text })), 'luts').catch(() => {}); each(x => { x.lut = l.id; }); } catch (e) { toast(e.message); } }, { class: 'btn wide' })))];
}
/* ---------- hearing sound changes ---------- */
let hearing = 0, hearEnd = 0;
/** Play a few seconds of this clip, so that a change is heard straight away. */
export function hear(c = one(), secs = 5) {
  if (!c) return; clearTimeout(hearing); hearing = setTimeout(() => {
    const k = clipById(c.id); if (!k) return; const out = S.time < k.start || S.time > end(k) - .4; if (out) seek(k.start); if (player.playing && !hearEnd) return; // already listening
    const from = S.time; hearEnd = Math.min(end(k) - .05, from + secs); if (!player.playing) play();
    const stop = () => { if (!hearEnd) return; if (!player.playing) { hearEnd = 0; return; } if (S.time >= hearEnd || S.time < from - .1) { hearEnd = 0; pause(); seek(from); return; } requestAnimationFrame(stop); }; setTimeout(stop, 150);
  }, 300);
}
const heard = (k, f) => { const [g, set] = prop(k, f); return [g, (v, key) => { set(v, key); hear(); }]; };
const heardEq = k => { const [g, set] = sub('eq', k); return [g, (v, key) => { set(v, key); hear(); }]; };
function voiceBox(c) {
  const on = !!c.ai, compare = raw => { S.raw = raw ? c.id : null; if (player.playing) seek(S.time); hear(c, 8); sync(); };
  const b1 = h('button', { type: 'button', onclick: () => compare(true) }, 'Before'), b2 = h('button', { type: 'button', onclick: () => compare(false) }, 'After'), sync = () => { b1.setAttribute('aria-pressed', S.raw === c.id); b2.setAttribute('aria-pressed', S.raw !== c.id); }; sync();
  return h('div', { class: 'voice' }, h('h3', {}, 'AI voice cleaner'), !on && h('p', { class: 'note' }, 'Takes out fans, traffic, hiss and room noise, then makes your voice clear and even.'),
    on ? [h('div', { class: 'seg', role: 'group', 'aria-label': 'Listen to' }, b1, b2), slider('Strength', () => one()?.ai || 0, (v, k) => { each(x => { x.ai = Math.max(.01, v); }, k); hear(); }, 0, 1, .05, { k: 100, unit: '%', def: 1 }), btn('Turn off', 'reset', () => { S.raw = null; each(x => { x.ai = 0; x.enhance = false; }); hear(); }, { class: 'btn wide' })]
      : btn('Clean up my voice', 'wand', async () => { pause(); if (await cleanVoice(sel())) { S.raw = null; sig = ''; build(); toast('Voice cleaned. Switch between Before and After to hear the difference.', null, 7000); hear(clipById(c.id), 8); } }, { class: 'btn main wide' }));
}
function soundTab(c, s) {
  const dn = async (v, k) => { const go = async x => { const m = media.get(x.media); if (!m.noise) { const B = busy('Learning the noise', 'Listening for the hiss between words…'); try { await m.ready; await learnNoise(m); } finally { B.close(); } } }; if (v) for (const x of sel()) await go(x); each(x => { x.denoise = v; }, k); hear(); };
  const music = media.get(c.media)?.music; return [c.mute && h('p', { class: 'note' }, 'This clip is muted.'), !c.mute && !music && voiceBox(c), slider('Volume', () => { const x = one(); return x && (x.kf.length ? poseAt(x, S.time - x.start).vol : x.vol); }, (v, k) => each(x => setPose(x, { vol: v }), k), 0, 3, .01, { k: 100, unit: '%', def: 1, max: 6 }), toggle('Mute', ...prop('mute')), slider('Fade in', () => one()?.fadeIn || 0, (v, k) => each(x => { x.fadeIn = Math.min(v, x.dur); }, k), 0, 5, .1, { unit: ' s', def: 0 }), slider('Fade out', () => one()?.fadeOut || 0, (v, k) => each(x => { x.fadeOut = Math.min(v, x.dur); }, k), 0, 5, .1, { unit: ' s', def: 0 }),
    c.kind === 'audio' && toggle('Lower under talking', ...prop('duck'), 'For music: dips when someone speaks'), !music && btn('Cut out silences', 'wand', () => hooks.silence(sel()), { class: 'btn wide' }),
    extra(c.kind !== 'audio' && toggle('Lower under talking', ...prop('duck'), 'For music: dips when someone speaks'), toggle('Clearer voice', ...heard('enhance'), 'Evens out and sharpens speech'), !c.ai && slider('Remove steady hiss', () => one()?.denoise || 0, dn, 0, 1, .05, { k: 100, unit: '%', def: 0 }),
      h('div', { class: 'row' }, btn('Even out volume', 'vol', () => A.normalise(sel())), c.kind === 'audio' && btn('Find beats', 'audio', () => A.findBeats(one()))), c.kind === 'video' && btn('Separate the sound', 'detach', A.detach, { class: 'btn wide' }), kfBtn(),
      more('Equaliser', slider('Bass', ...heardEq('lo'), -15, 15, .5, { unit: ' dB', def: 0 }), slider('Middle', ...heardEq('mid'), -15, 15, .5, { unit: ' dB', def: 0 }), slider('Treble', ...heardEq('hi'), -15, 15, .5, { unit: ' dB', def: 0 })))];
}
function speedTab(c) {
  const sp = v => each(x => setSpeed(x, clamp(v, .1, 16)));
  return [seg('Speed', { 'x0.25': '¼x', 'x0.5': '½x', x1: '1x', 'x1.5': '1.5x', x2: '2x', x4: '4x' }, () => 'x' + +one()?.speed.toFixed(2), v => sp(+v.slice(1))),
    toggle('Keep voices natural', () => one()?.pitch !== false, v => each(x => { x.pitch = v; }), 'Speed changes, pitch doesn’t'), toggle('Play backwards', ...prop('reverse')), extra(slider('Exact speed', () => Math.log2(one()?.speed || 1), (v, k) => each(x => setSpeed(x, Math.abs(v) < .04 ? 1 : Math.pow(2, v)), k), -3.3, 4, .01, { fmt: v => +Math.pow(2, v).toFixed(2) + 'x', def: 0 }), h('h3', {}, 'Speed ramp'), h('div', { class: 'grid' }, Object.entries(CURVES).map(([k, v]) => { const cv = h('canvas', { width: 120, height: 70 }), g = cv.getContext('2d'); g.strokeStyle = '#f0efec'; g.lineWidth = 4; g.beginPath(); for (let i = 0; i <= 60; i++) { const y = 62 - v.f(i / 60) * (k === 'none' ? 28 : 19); g[i ? 'lineTo' : 'moveTo'](8 + i * 1.73, y); } g.stroke(); const b = h('button', { class: 'tile', onclick: () => each(x => { x.curve = k === 'none' ? null : { type: k, a: 0, b: 1 }; }) }, cv, v.label); const f = () => b.classList.toggle('on', (one()?.curve?.type || 'none') === k); syncs.push(f); f(); return b; })), h('p', { class: 'note' }, 'A ramp speeds parts up and slows others down. The clip stays the same length.'))];
}
function moveTab(c) {
  const an = (k, l) => [choose(l, { '': 'None', ...Object.fromEntries(Object.entries(ANIMS).filter(([a]) => a !== 'type' || c.kind === 'text')) }, () => one()?.[k]?.type || '', v => each(x => { x[k] = v ? { type: v, dur: x[k]?.dur || .5 } : null; })), slider('Length', () => one()?.[k]?.dur || .5, (v, key) => each(x => { if (x[k]) x[k] = { ...x[k], dur: v }; }, key), .1, 3, .1, { unit: ' s' })];
  return [h('h3', { style: { 'margin-top': 0 } }, 'Coming in'), an('animIn', 'Style'), h('h3', {}, 'Going out'), an('animOut', 'Style'), h('h3', {}, 'All the way through'), choose('Movement', MOTIONS, ...prop('motion')), (c.trans || prevAdjacent(c)) && [h('h3', {}, 'Transition from the clip before'), choose('Style', { '': 'None', ...Object.fromEntries(TRANSITIONS.map(t => [t.id, t.label])) }, () => one()?.trans?.type || '', v => each(x => { x.trans = v ? { type: v, dur: x.trans?.dur || .6 } : null; })), c.trans && slider('Length', () => one()?.trans?.dur, (v, k) => each(x => { if (x.trans) x.trans = { ...x.trans, dur: v }; }, k), .1, 3, .1, { unit: ' s' })]];
}
function textTab(c) {
  const all = c.cap, tx = (k, d) => [() => one()?.text[k] ?? d, (v, key) => { edit(() => { const l = all && S.capAll !== false ? capClips() : sel(); for (const x of l) x.text = { ...x.text, [k]: v }; }, key); if (k === 'font' || k === 'bold' || k === 'italic') loadFonts().then(redraw); }];
  const ta = h('textarea', { id: 'textin', 'aria-label': 'Text', rows: 2, value: c.text.str }), key = uid(); ta.oninput = () => edit(() => sel().forEach(x => setStr(x, ta.value)), key); syncs.push(() => { if (document.activeElement !== ta) ta.value = one()?.text.str ?? ''; });
  return [ta, all && toggle('Style all captions together', () => S.capAll !== false, v => { S.capAll = v; }), c.sticker ? null : choose('Font', Object.fromEntries(FONTS.map(f => [f, f])), ...tx('font')), slider('Size', ...tx('size'), 16, 400, 1), !c.sticker && [colour('Colour', ...tx('color')), h('div', { class: 'row' }, seg('Line up', { left: 'Left', center: 'Centre', right: 'Right' }, ...tx('align'))), h('div', { class: 'row' }, ['bold', 'italic', 'caps'].map((k, i) => { const b = h('button', { class: 'btn', onclick: () => tx(k)[1](!one().text[k]) }, ['Bold', 'Italic', 'CAPS'][i]); const f = () => { b.classList.toggle('on', !!one()?.text[k]); b.setAttribute('aria-pressed', !!one()?.text[k]); }; syncs.push(f); f(); return b; })),
    more('Outline, shadow and box', toggle('Outline', () => !!one()?.text.stroke, v => { tx('stroke')[1](v ? '#000000' : '', 'o'); if (v && !one().text.strokeW) tx('strokeW')[1](6, 'o'); }), c.text.stroke && [colour('Outline colour', ...tx('stroke')), slider('Outline width', ...tx('strokeW', 0), 0, 20, .5)], slider('Shadow', ...tx('shadow', 0), 0, 1, .01, { k: 100 }), toggle('Box behind', () => !!one()?.text.box, v => tx('box')[1](v ? '#000000' : '')), c.text.box && [colour('Box colour', ...tx('box')), slider('Box strength', ...tx('boxOp'), 0, 1, .01, { k: 100 }), slider('Box corners', ...tx('boxR'), 0, 1, .01, { k: 100 })]),
    more('Spacing', slider('Letters', ...tx('space', 0), -10, 60, 1), slider('Lines', ...tx('line'), .7, 2.2, .01, { k: 100 }), slider('Widest line', ...tx('wrap'), .15, 1.2, .01, { k: 100, unit: '%' })), c.words && more('Word highlight', choose('Style', { '': 'None', color: 'Colour the word', fill: 'Fill as spoken', box: 'Box the word', build: 'Show word by word' }, ...tx('hlMode', '')), colour('Highlight', ...tx('hl', '#ffe14a'))), btn('Save as my text style', 'plus', () => hooks.saveText(one()), { class: 'btn wide' })]];
}
