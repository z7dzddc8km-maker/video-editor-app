// Thumbnail maker: a frame from the video (or any picture) with big words on it, saved as a picture for YouTube and others.
import { S, P, clamp, duration, baseClip, main } from './state.js';
import { textStyle, paintText, textBox, loadFonts } from './render.js';
import { process } from './fx.js';
import { h, btn, modal, toast, pickFiles } from './dom.js';
import { canvas } from './media.js';
import { snapshot, save } from './export.js';
import { player, pause, redraw } from './player.js';
import { loadCutout, personIn } from './cutout.js';
import { centre } from './reframe.js';
import { getBrand, logoMedia, inkOn } from './brand.js';

const LOOKS = [
  { id: 'bold', name: 'Bold white', t: { font: 'Anton', bold: false, caps: true, color: '#ffffff', stroke: '#000000', strokeW: 9, shadow: .6, line: 1.02 } }, { id: 'yellow', name: 'Yellow pop', t: { font: 'Archivo Black', bold: false, caps: true, color: '#ffe11f', stroke: '#000000', strokeW: 10, shadow: .5, line: 1 } },
  { id: 'red', name: 'Red box', t: { font: 'Montserrat', caps: true, color: '#ffffff', box: '#d8212f', boxOp: 1, boxR: .1, shadow: 0 } }, { id: 'white', name: 'White box', t: { font: 'Poppins', color: '#16181b', box: '#ffffff', boxOp: 1, boxR: .16, shadow: 0 } },
  { id: 'fun', name: 'Playful', t: { font: 'Bangers', bold: false, color: '#ffffff', stroke: '#e0367c', strokeW: 10, shadow: .4, line: 1 } }, { id: 'calm', name: 'Quiet', t: { font: 'Playfair Display', color: '#ffffff', shadow: .7 } }];
const last = { look: 'bold', size: 190, x: 0, y: .24, pop: true, str: '' }; // remembered while the editor is open

/** Fills W×H with this picture. What has to be cut off is chosen so that a person stays in. */
async function fill(img, W, H) {
  const out = canvas(W, H), k = Math.max(W / img.width, H / img.height), w = img.width * k, hh = img.height * k; let x = (W - w) / 2, y = (H - hh) / 2;
  if (w > W * 1.05 || hh > H * 1.05) try { await loadCutout(); const s = canvas(256 * Math.min(1, w / hh), 256 * Math.min(1, hh / w)); s.getContext('2d').drawImage(img, 0, 0, s.width, s.height); const p = personIn(s), wide = w / W > hh / H; if (p) { const c = centre(wide ? p.cols : p.rows, wide ? W / w : H / hh, null, !wide); if (c != null) wide ? (x = W / 2 - c * w) : (y = H / 2 - c * hh); } } catch (e) { console.warn('person', e); }
  out.getContext('2d').drawImage(img, x, y, w, hh); return out;
}
/** The picture at time t without words, stickers or the logo. */
async function cleanFrame(t, W, H) {
  const p = P(), keep = { clips: p.clips, tracks: p.tracks }, id = main().id, k = Math.max(W / p.w, H / p.h), show = p.clips.filter(c => (c.kind === 'video' || c.kind === 'image') && !c.brand && c.track === id).map(c => ({ ...c, trans: null, animIn: null, animOut: null }));
  try { player.hold = S.frozen = true; Object.assign(p, { clips: show, tracks: p.tracks.filter(k => k.id === id) }); return await snapshot(t, Math.round(p.w * k), Math.round(p.h * k)); } finally { Object.assign(p, keep); player.hold = S.frozen = false; redraw(); }
}
export function coverMaker() {
  pause(); const brand = getBrand(), looks = brand ? [{ id: 'mine', name: 'My brand', t: { font: brand.font, color: inkOn(brand.main), box: brand.main, boxOp: 1, boxR: .12, shadow: 0 } }, ...LOOKS] : LOOKS;
  const o = { ...last, t: S.time, tall: false, own: null, logo: false }; if (!looks.some(l => l.id === o.look)) o.look = 'bold'; const D = duration(); if (!D) return toast('Add a video or a picture first.');
  if (o.t >= D) o.t = D - .05; if (o.t < .02) o.t = Math.min(D * .25, 2); // the very first moment is often black
  let W = 1280, H = 720, base = null, popped = null, clip, busyNow = false, again = false, closed = false, logo = null; const cv = canvas(W, H), g = cv.getContext('2d');
  cv.tabIndex = 0; cv.setAttribute('role', 'img'); cv.setAttribute('aria-label', 'Your thumbnail. Drag the words, or use the arrow keys, to move them.');
  const make = () => { const l = looks.find(x => x.id === o.look); clip = baseClip('text', { text: textStyle({ ...l.t, str: o.str || 'Your words here', size: o.size, wrap: .94 }), x: o.x, y: o.y }); };
  const paint = () => { if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; } g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.fillStyle = '#2c2f34'; g.fillRect(0, 0, W, H); const b = o.pop ? popped : base; if (b) g.drawImage(b, 0, 0, W, H); make(); const s = textBox(clip, W, H), mx = Math.max(0, .5 - s.w / 2 / W - .015), my = Math.max(0, .5 - s.h / 2 / H - .015); clip.x = o.x = clamp(o.x, -mx, mx); clip.y = o.y = clamp(o.y, -my, my); if (o.logo && logo) { const k = Math.min(W * .16 / logo.width, H * .2 / logo.height); g.drawImage(logo, W - logo.width * k - W * .03, W * .03, logo.width * k, logo.height * k); } if (o.str.trim() || !cv.saving) { g.globalAlpha = o.str.trim() ? 1 : .55; paintText(g, clip, W, H); g.globalAlpha = 1; } };
  const settle = src => { base = src; const f = process(base, { adj: { con: .16, sat: .3, sharp: .25, vig: .28 } }, 0), c = canvas(W, H); c.getContext('2d').drawImage(f, 0, 0, W, H); popped = c; paint(); };
  const frame = async () => { if (busyNow) { again = true; return; } busyNow = true; try { do { again = false; const w = W, hh = H; const src = await fill(o.own || await cleanFrame(o.t, W, H), W, H); if (closed) return; if (w === W && hh === H) settle(src); else again = true; } while (again); } catch (e) { console.error(e); toast('Couldn’t read that moment. Try another one.'); } finally { busyNow = false; } };
  const words = h('textarea', { class: 'txt', rows: 2, value: o.str, placeholder: 'Your words here', 'aria-label': 'Words on the thumbnail', maxLength: 90 }); words.oninput = () => { o.str = words.value; paint(); };
  const range = (label, v, a, b, s, fn) => { const i = h('input', { type: 'range', min: a, max: b, step: s, value: v, 'aria-label': label }); i.oninput = () => fn(+i.value); return h('label', { class: 'f two' }, h('span', {}, label), i); };
  const time = range('Moment', o.t, 0, Math.max(.05, D - .04), .04, v => { o.t = v; o.own = null; frame(); });
  const chips = (label, opts, get, set) => { const b = Object.entries(opts).map(([k, v]) => h('button', { type: 'button', onclick: () => { set(k); sync(); } , 'data-v': k }, v)), sync = () => b.forEach(x => x.setAttribute('aria-pressed', String(x.dataset.v === get()))); sync(); return h('div', { class: 'seg', role: 'group', 'aria-label': label }, b); };
  const tick = (label, get, set) => { const i = h('input', { type: 'checkbox', role: 'switch', checked: get() }); i.onchange = () => { set(i.checked); paint(); }; return h('label', { class: 'sw' }, i, h('span', {}, label)); };
  cv.onpointerdown = e => { cv.setPointerCapture(e.pointerId); const r = cv.getBoundingClientRect(), x = o.x, y = o.y; cv.onpointermove = m => { o.x = x + (m.clientX - e.clientX) / r.width; o.y = y + (m.clientY - e.clientY) / r.height; paint(); }; }; cv.onpointerup = cv.onpointercancel = () => { cv.onpointermove = null; };
  cv.onkeydown = e => { const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]; if (!d) return; e.preventDefault(); e.stopPropagation(); o.x += d[0] * .02; o.y += d[1] * .03; paint(); };
  const own = btn('Use my own picture', 'image', async () => { const [f] = await pickFiles('image/*'); if (!f) return; try { o.own = await createImageBitmap(f); frame(); } catch { toast('That picture couldn’t be opened. Use a PNG or JPG.'); } });
  const go = btn('Save thumbnail', 'download', async () => { go.disabled = true; try { cv.saving = true; paint(); cv.saving = false; let q = .93, b; do { b = await new Promise(r => cv.toBlob(r, 'image/jpeg', q)); q -= .1; } while (b.size > 2e6 && q > .4); /* YouTube takes up to 2 MB */ const r = await save(b, P().name + ' thumbnail.jpg'); if (r === 'saved') toast('Thumbnail saved. Look in your Downloads folder.'); } catch (e) { toast(e.message, null, 7000); } finally { go.disabled = false; paint(); } }, { class: 'btn main' });
  const d = modal('Make a thumbnail', [h('div', { class: 'coverbox' }, h('div', { class: 'coverpic' }, cv), h('div', { class: 'stack' },
    h('label', { class: 'fld' }, h('span', {}, 'Words'), words), chips('Style of the words', Object.fromEntries(looks.map(l => [l.id, l.name])), () => o.look, v => { o.look = v; paint(); loadFonts([clip]).then(paint); }), range('Size', o.size, 60, 420, 2, v => { o.size = v; paint(); }), h('p', { class: 'note' }, 'Drag the words on the picture to move them.'),
    time, h('div', { class: 'row' }, own), chips('Shape', { wide: 'YouTube, wide', tall: 'Shorts, tall' }, () => (o.tall ? 'tall' : 'wide'), v => { o.tall = v === 'tall'; [W, H] = o.tall ? [1080, 1920] : [1280, 720]; frame(); }), tick('Stronger colours', () => o.pop, v => { o.pop = v; }), brand?.logo && tick('My logo', () => o.logo, v => { o.logo = v; }))),
    h('div', { class: 'acts' }, h('span', { class: 'note grow' }, 'Saves as a JPG that YouTube accepts.'), go)], { class: 'cover', onclose: () => { closed = true; Object.assign(last, { look: o.look, size: o.size, x: o.x, y: o.y, pop: o.pop, str: o.str }); } });
  if (brand?.logo) logoMedia().then(m => { logo = m?.image; paint(); }).catch(() => {});
  paint(); loadFonts([clip]).then(paint); frame(); return d;
}
