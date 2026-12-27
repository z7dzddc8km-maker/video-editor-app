// "My brand": a logo, two colours and a font, kept in this browser and added to any video in one press.
import { P, media, edit, baseClip, addOver, duration, uid, removeClips, tidyTracks } from './state.js';
import { FONTS, loadFonts } from './render.js';
import { h, btn, modal, toast, pickFiles } from './dom.js';
import { importFile, canvas } from './media.js';
import { store, keepMedia } from './storage.js';
import { redraw } from './player.js';

let brand = null; export const getBrand = () => brand;
export const loadBrand = async () => { brand = await store.get('kv', 'brand').catch(() => null) || null; return brand; };
const light = c => { const [r, g, b] = [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16) / 255).map(v => (v <= .04 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4)); return .2126 * r + .7152 * g + .0722 * b; };
export const inkOn = c => (light(c) > .36 ? '#16181b' : '#ffffff');
/** The main colours of a logo: used to suggest brand colours. */
function coloursOf(img) {
  const cv = canvas(48, 48), g = cv.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0, 48, 48); const d = g.getImageData(0, 0, 48, 48).data, bin = new Map();
  for (let i = 0; i < d.length; i += 4) { if (d[i + 3] < 200) continue; const [r, gg, b] = [d[i], d[i + 1], d[i + 2]], mx = Math.max(r, gg, b), sat = mx ? (mx - Math.min(r, gg, b)) / mx : 0; if (sat < .25 || mx < 50) continue; const k = [r, gg, b].map(v => v >> 5).join(), e = bin.get(k) || { n: 0, r: 0, g: 0, b: 0 }; e.n += sat; e.r += r * sat; e.g += gg * sat; e.b += b * sat; bin.set(k, e); }
  const l = [...bin.values()].sort((a, b) => b.n - a.n).map(e => [e.r / e.n, e.g / e.n, e.b / e.n]), out = []; for (const c of l) if (out.every(o => Math.hypot(...o.map((v, i) => v - c[i])) > 90)) out.push(c); return out.slice(0, 2).map(c => '#' + c.map(v => Math.round(v).toString(16).padStart(2, '0')).join(''));
}
const CORNERS = { tl: 'Top left', tr: 'Top right', bl: 'Bottom left', br: 'Bottom right' };

/** Colours and font on everything written or drawn. Call inside an edit. */
export function paintBrand(b = brand) {
  for (const c of P().clips) {
    if (c.kind === 'text' && !c.sticker) { const t = c.text; t.font = b.font; if (c.cap) { if (t.hl && t.hlMode !== 'build') { t.hl = b.main; } if (t.box) { t.box = b.main; t.color = inkOn(b.main); } } else if (t.box || light(b.main) < .16) { t.box = b.main; t.boxOp = 1; t.color = inkOn(b.main); } else t.color = b.main; }
    if (c.kind === 'shape' && !c.shape.type.startsWith('hide')) c.shape = { ...c.shape, fill: b.second };
  }
}
export async function logoMedia(b = brand) { if (!b?.logo) return null; const id = 'brand-' + b.logoId; let m = media.get(id); if (!m) { m = await importFile(b.logo, { id, name: 'My logo', builtin: 'brand' }); keepMedia(m); } return m; }
/** The logo in its corner for the whole video. Call inside an edit. */
export function placeLogo(m, b = brand) {
  removeClips(P().clips.filter(c => c.brand).map(c => c.id)); if (!m) return; const { w: W, h: H } = P(), k = Math.min(W / m.w, H / m.h), short = Math.min(W, H), want = Math.min(short * b.size / m.w * Math.sqrt(m.w / m.h), short * .5 / m.w, short * .3 / m.h), w = m.w * want / W, hh = m.h * want / H, pad = short * .045, tall = H > W * 1.4;
  addOver(baseClip('image', { media: m.id, name: 'My logo', brand: true, dur: duration(), scale: want / k, x: (b.corner[1] === 'l' ? -1 : 1) * (.5 - w / 2 - pad / W), y: (b.corner[0] === 't' ? -1 : 1) * (.5 - hh / 2 - (tall ? H * (b.corner[0] === 't' ? .07 : .17) : pad) / H) }), 0); tidyTracks(); // tall videos: clear of the buttons that apps draw on top
}
export async function applyBrand() {
  if (!brand) return editBrand(); if (!P().clips.length) return toast('Add some clips first, then add your brand.');
  try { const m = await logoMedia(); edit(() => { paintBrand(); placeLogo(m); }); await loadFonts(); redraw(); toast(m ? 'Your logo, colours and font are on this video.' : 'Your colours and font are on this video.'); } catch (e) { toast(e.message); }
}
export function editBrand(after = () => {}) {
  const b = { main: '#ffd23e', second: '#e8344e', font: 'Montserrat', corner: 'tr', size: .17, logo: null, ...brand }; let url;
  const face = h('div', { class: 'logoface' }), see = h('div', { class: 'brandsee' }), show = () => { URL.revokeObjectURL(url); url = b.logo && URL.createObjectURL(b.logo); face.replaceChildren(url ? h('img', { src: url, alt: 'Your logo' }) : h('span', { class: 'note' }, 'No logo yet')); drop.hidden = !b.logo; see.replaceChildren(h('b', { style: { 'font-family': `"${b.font}"`, ...(light(b.main) < .16 ? { background: b.main, color: inkOn(b.main) } : { color: b.main }) } }, 'Your title'), h('i', { style: { background: b.second } })); };
  const col = (label, k) => { const i = h('input', { type: 'color', value: b[k], 'aria-label': label }); i.oninput = () => { b[k] = i.value; show(); }; ins[k] = i; return h('label', { class: 'f two' }, h('span', {}, label), i); }, ins = {};
  const drop = btn('Remove', 'trash', () => { b.logo = null; show(); });
  const pick = btn('Choose a logo', 'image', async () => { const [f] = await pickFiles('image/*'); if (!f) return; try { const img = await createImageBitmap(f); if (Math.max(img.width, img.height) > 1200) { const k = 1200 / Math.max(img.width, img.height), cv = canvas(img.width * k, img.height * k); cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height); b.logo = await new Promise(r => cv.toBlob(r, 'image/png')); } else b.logo = f; b.logoId = uid(); const c = coloursOf(img); if (!brand && c.length) { b.main = c[0]; b.second = c[1] || b.second; ins.main.value = b.main; ins.second.value = b.second; } show(); } catch { toast('That picture couldn’t be opened. Use a PNG or JPG.'); } });
  const font = h('select', { 'aria-label': 'Font' }, FONTS.map(f => h('option', { value: f, selected: f === b.font }, f))); font.onchange = () => { b.font = font.value; document.fonts.load(`40px "${b.font}"`).finally(show); show(); };
  const corner = h('select', { 'aria-label': 'Logo corner' }, Object.entries(CORNERS).map(([k, v]) => h('option', { value: k, selected: k === b.corner }, v))); corner.onchange = () => { b.corner = corner.value; };
  const size = h('select', { 'aria-label': 'Logo size' }, [[.11, 'Small'], [.17, 'Medium'], [.26, 'Large']].map(([k, v]) => h('option', { value: k, selected: k === b.size }, v))); size.onchange = () => { b.size = +size.value; };
  const keep = async () => { brand = b; try { await store.put('kv', b, 'brand'); } catch { toast('Your brand works now, but this browser couldn’t keep it for next time.'); } d.close(); after(); };
  const d = modal('My brand', [h('div', { class: 'stack' }, h('div', { class: 'brandtop' }, face, h('div', { class: 'stack' }, pick, drop)), h('p', { class: 'note' }, 'A PNG with a see-through background looks best.'), col('Titles and highlights', 'main'), col('Shapes and arrows', 'second'), h('label', { class: 'f two' }, h('span', {}, 'Font'), font), h('label', { class: 'f two' }, h('span', {}, 'Logo corner'), corner), h('label', { class: 'f two' }, h('span', {}, 'Logo size'), size), see),
    h('div', { class: 'acts' }, btn('Save', 'check', () => keep().then(() => toast('Your brand is saved. Find it in the Styles panel.'))), P().clips.length && btn('Save and add to this video', 'wand', () => keep().then(applyBrand), { class: 'btn main' }))], { onclose: () => URL.revokeObjectURL(url), class: 'brand' }); show();
}
/** The part of the Styles panel about the brand. */
export const brandP = redrawPanel => [h('h3', {}, 'My brand'), h('div', { class: 'stack' }, brand ? h('div', { class: 'row' }, btn('Add my brand', 'wand', applyBrand, { title: 'Put your logo, colours and font on this video' }), btn('Change', 'image', () => editBrand(redrawPanel))) : [h('p', { class: 'note' }, 'Save your logo, colours and font once, then add them to any video in one press.'), btn('Set up my brand', 'image', () => editBrand(redrawPanel), { class: 'btn wide' })])];
