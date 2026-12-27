// "Follow me": turns a wide video into a tall one and moves the picture so that the person stays in view.
import { P, media, begin, commit, cancelBegin, clamp, clipById, mainClips, poseAt, srcTime } from './state.js';
import { VideoReader, canvas } from './media.js';
import { boxOf } from './render.js';
import { loadCutout, personIn } from './cutout.js';
import { resize } from './actions.js';
import { busy, toast } from './dom.js';
import { pause } from './player.js';

const STEP = .2; // seconds between looks at the person
/** Where to centre a window of `win` (0..1 of the picture) so that it holds as much of the person as it can. */
export function centre(cols, win, near, top) {
  const n = cols.length, w = Math.max(1, Math.min(n, Math.round(win * n))), sum = [0]; for (let i = 0; i < n; i++) sum.push(sum[i] + cols[i]);
  if (top) { let a = 0; while (a < n && cols[a] < 2) a++; return clamp(a / n - win * .12 + win / 2, win / 2, 1 - win / 2); } // up and down: keep the head in, with a little room above it
  let best = -1, at = 0; for (let i = 0; i + w <= n; i++) { const c = (i + w / 2) / n, v = (sum[i + w] - sum[i]) * (near == null ? 1 : 1 - Math.min(.35, Math.abs(c - near) * .5)); if (v > best) { best = v; at = i; } } // two people: stay with the one we were on
  let a = 0, b = 0; for (let i = at; i < at + w; i++) { a += cols[i] * (i + .5); b += cols[i]; } return b ? clamp(a / b / n, win / 2, 1 - win / 2) : null;
}
/** A calm camera: ignores small moves, glides through big ones. */
function calm(v, win) {
  const med = v.map((_, i) => v.slice(Math.max(0, i - 2), i + 3).sort((a, b) => a - b)), m = med.map(l => l[l.length >> 1]), dead = win * .1; let c = m[0]; const held = m.map(x => (c = x > c + dead ? x - dead : x < c - dead ? x + dead : c));
  if (Math.max(...m) - Math.min(...m) < dead * 2) { const mid = (Math.max(...m) + Math.min(...m)) / 2; return m.map(() => mid); }
  const R = 5; return held.map((_, i) => { let a = 0, b = 0; for (let j = -R; j <= R; j++) { const k = Math.exp(-j * j / 9); a += held[clamp(i + j, 0, held.length - 1)] * k; b += k; } return a / b; });
}
const tiny = (g, img) => { g.drawImage(img, 0, 0, 24, 14); const d = g.getImageData(0, 0, 24, 14).data, o = []; for (let i = 0; i < d.length; i += 4) o.push((d[i] + d[i + 1] + d[i + 2]) / 3); return o; };
const differ = (a, b) => a.reduce((s, v, i) => s + Math.abs(v - b[i]), 0) / a.length;

/** Keyframes that hold the person in view in clip c. Null if nobody was found. */
async function track(c, onProgress, stop) {
  const m = media.get(c.media), W = P().w, H = P().h, cr = c.crop || { l: 0, t: 0, r: 0, b: 0 }, base = poseAt(c, 0), b = boxOf({ ...c, fit: 'fill' }, W, H), zoom = Math.max(1, base.scale), bw = b.w * zoom, bh = b.h * zoom, across = bw / W >= bh / H - .001;
  if (Math.max(bw / W, bh / H) < 1.02) return { fits: true };
  const win = across ? W / bw : H / bh, lo = across ? cr.l : cr.t, size = across ? 1 - cr.l - cr.r : 1 - cr.t - cr.b, k = 256 / Math.max(m.w, m.h), cv = canvas(m.w * k, m.h * k), g = cv.getContext('2d', { willReadFrequently: true }), sg = canvas(24, 14).getContext('2d', { willReadFrequently: true });
  const still = c.kind === 'image', rd = still ? null : new VideoReader(m, 256, true), n = still ? 1 : Math.max(2, Math.ceil(c.dur / STEP) + 1), pts = []; let was = null, near = null, seen = 0;
  try {
    for (let i = 0; i < n; i++) {
      if (stop()) return null; const l = Math.min(i * STEP, c.dur - .001), img = still ? m.image : await rd.frameAt(srcTime(c, l), c.reverse); if (img) g.drawImage(img, 0, 0, cv.width, cv.height);
      const now = tiny(sg, cv), cut = was && differ(was, now) > 34; was = now; if (cut) near = null;
      const p = personIn(cv); let v = null; if (p) { const all = across ? p.cols : p.rows, a = Math.floor(lo * all.length), part = all.slice(a, a + Math.round(size * all.length)); v = centre(part, win, near, !across); if (v != null) { near = v; seen++; } }
      pts.push({ l, v, cut }); if (i % 3 === 0) { onProgress(i / n); await new Promise(r => setTimeout(r)); }
    }
  } finally { rd?.close(); }
  if (!seen) return null;
  const parts = []; for (const p of pts) (p.cut || !parts.length ? parts[parts.push([]) - 1] : parts.at(-1)).push(p);
  const kf = [], put = (l, v) => { const u = (c.flipH && across) || (c.flipV && !across) ? 1 - v : v, d = clamp(-(u - .5) * (across ? bw / W : bh / H), -(across ? bw / W - 1 : bh / H - 1) / 2, (across ? bw / W - 1 : bh / H - 1) / 2); kf.push({ ...poseAt(c, l), scale: zoom, x: across ? d : 0, y: across ? 0 : d, t: l }); };
  let last = .5; for (const part of parts) {
    const known = part.filter(p => p.v != null); if (!known.length) { put(part[0].l, last); if (part.length > 1) put(part.at(-1).l, last); continue; }
    let q = known[0].v; const v = calm(part.map(p => (q = p.v ?? q)), win); last = v.at(-1);
    const keep = new Set([0, v.length - 1]), thin = (a, z) => { let far = 0, at = 0; for (let i = a + 1; i < z; i++) { const d = Math.abs(v[a] + (v[z] - v[a]) * (i - a) / (z - a) - v[i]); if (d > far) { far = d; at = i; } } if (far > .003) { keep.add(at); thin(a, at); thin(at, z); } }; thin(0, v.length - 1); // only the points that matter
    for (const i of [...keep].sort((a, b) => a - b)) put(part[i].l, v[i]); if (part !== parts.at(-1)) put(parts[parts.indexOf(part) + 1][0].l - .02, v.at(-1));
  }
  return { kf: kf.every(k => Math.abs(k.x - kf[0].x) + Math.abs(k.y - kf[0].y) < .004) ? kf.slice(0, 1) : kf };
}
/** Finds the person in each clip and moves the picture to them. Call between begin and commit. Null when stopped. */
export async function holdPerson(l, onProgress, stop) {
  await loadCutout(); const total = l.reduce((s, c) => s + c.dur, 0), out = { done: 0, none: 0, fits: 0 }, made = []; let past = 0;
  for (const [i, c] of l.entries()) { const r = await track(c, f => onProgress((past + f * c.dur) / total, i), stop); if (stop()) return null; past += c.dur; if (r?.kf) { made.push([c, r.kf]); out.done++; } else if (r?.fits) out.fits++; else out.none++; }
  for (const [c, kf] of made) { c.fit = 'fill'; c.bgBlur = false; if (c.kind === 'image') c.motion = ''; if (kf.length > 1) { c.kf = kf; c.tracked = true; } else { c.kf = []; delete c.tracked; Object.assign(c, { x: kf[0].x, y: kf[0].y, scale: kf[0].scale }); } }
  return out;
}
/** Keep the person in view in these clips. With a shape, the video changes to that shape first. All one undo step. */
export async function followMe(ids, shape) {
  pause(); const todo = () => (ids ? ids.map(clipById) : mainClips()).filter(c => c && (c.kind === 'video' || c.kind === 'image') && media.get(c.media)); if (!todo().length) return toast('Add a video with a person in it first.');
  let off = false, open = false; const B = busy('Keeping the person in view', 'Getting ready…', () => { off = true; });
  try {
    await loadCutout(); if (off) return; begin(); open = true; if (shape) resize(...shape); const l = todo(), r = await holdPerson(l, (f, i) => B.set(f, l.length > 1 ? `Watching clip ${i + 1} of ${l.length}` : 'Watching for the person…'), () => off); if (!r) return; open = false; commit(); const { done, none, fits } = r;
    toast(done ? (none ? `The person stays in view in ${done} of ${done + none} clips. Nobody was found in the rest, so they stay centred.` : 'Done. The person now stays in view.') : fits && !none ? 'The whole picture already fits this shape, so there is nothing to follow.' : 'Couldn’t see a person in this video, so the picture stays centred.', null, 6000);
  } catch (e) { console.error(e); toast('Couldn’t follow the person: ' + e.message, null, 7000); } finally { if (open) cancelBegin(); B.close(); }
}
