// The project model, undo history, and every edit that changes clip timing.
export const uid = () => Math.random().toString(36).slice(2, 10);
export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const MIN = 0.05;

export const media = new Map(); // id -> runtime media object (see media.js)
export const S = { project: null, sel: new Set(), time: 0, magnet: true, snap: true };

const subs = new Map();
export const on = (ev, fn) => { (subs.get(ev) || subs.set(ev, []).get(ev)).push(fn); };
export const emit = (ev, d) => { for (const f of subs.get(ev) || []) f(d); };

export function newProject(name = 'My video') {
  return { v: 1, id: uid(), name, w: 1920, h: 1080, fps: 30, sized: false, bg: '#000000', markers: [], media: [],
    tracks: [{ id: 'ov1', kind: 'visual' }, { id: 'main', kind: 'visual', main: true }, { id: 'au1', kind: 'audio' }], clips: [] };
}
export const P = () => S.project;
export const clipById = id => P().clips.find(c => c.id === id);
export const trackById = id => P().tracks.find(t => t.id === id);
export const end = c => c.start + c.dur;
export const duration = () => P().clips.reduce((m, c) => Math.max(m, end(c)), 0);
export const onTrack = id => P().clips.filter(c => c.track === id).sort((a, b) => a.start - b.start);
export const selected = () => P().clips.filter(c => S.sel.has(c.id));
export const isVisual = c => c.kind !== 'audio';
export const hasSound = c => c.kind === 'audio' || (c.kind === 'video' && media.get(c.media)?.hasAudio);
export const isTimed = c => c.kind === 'video' || c.kind === 'audio';
export const prevAdjacent = c => P().clips.find(o => o !== c && o.track === c.track && Math.abs(end(o) - c.start) < 0.02);
/** Length of a clip's opening transition, limited by the clips on both sides. */
export function transDur(c) {
  if (!c.trans) return 0;
  const p = prevAdjacent(c);
  return p ? Math.min(c.trans.dur, c.dur * 0.9, p.dur * 0.9) : Math.min(c.trans.dur, c.dur * 0.9);
}

/* ---------- history ---------- */
let past = [], future = [], pending = null;
const snap = () => JSON.stringify(P());
/** Call before a change. Calls with the same key in a row (a slider drag) share one undo step. */
let lastKey = null, lastAt = 0;
export function begin(key = null) {
  const now = performance.now();
  if (key && key === lastKey && now - lastAt < 900) { lastAt = now; return; }
  lastKey = key; lastAt = now;
  past.push(snap()); if (past.length > 150) past.shift();
  future = [];
}
export function cancelBegin() { const s = past.pop(); if (s) S.project = JSON.parse(s); lastKey = null; emit('change'); }
export function commit() { emit('change'); }
export function edit(fn, key) { begin(key); const r = fn(); commit(); return r; }
function restore(s) { S.project = JSON.parse(s); lastKey = null; for (const id of [...S.sel]) if (!clipById(id)) S.sel.delete(id); emit('select'); emit('change'); }
export function undo() { if (!past.length) return false; future.push(snap()); restore(past.pop()); return true; }
export function redo() { if (!future.length) return false; past.push(snap()); restore(future.pop()); return true; }
export const canUndo = () => past.length > 0, canRedo = () => future.length > 0;
export function loadProject(p) { S.project = p; S.sel.clear(); S.time = 0; past = []; future = []; lastKey = null; emit('project'); emit('select'); emit('change'); }
/** Everything grouped with these clips. */
export function withGroup(ids) { const out = new Set(ids), g = new Set(P().clips.filter(c => out.has(c.id) && c.group).map(c => c.group)); if (g.size) for (const c of P().clips) if (g.has(c.group)) out.add(c.id); return [...out]; }
export function select(ids, add = false) { if (!add) S.sel.clear(); for (const i of withGroup([].concat(ids || []))) S.sel.add(i); emit('select'); }

/* ---------- speed curves ---------- */
export const CURVES = {
  none: { label: 'Steady', f: () => 1 },
  up: { label: 'Ramp up', f: u => 0.4 + 2 * u * u },
  down: { label: 'Ramp down', f: u => 0.4 + 2 * (1 - u) * (1 - u) },
  hero: { label: 'Hero', f: u => 0.35 + 2.2 * Math.pow(Math.abs(2 * u - 1), 2.5) },
  bullet: { label: 'Bullet', f: u => 0.2 + 2.6 / (1 + Math.exp(-28 * (Math.abs(u - 0.5) - 0.24))) },
  flash: { label: 'Flash', f: u => 0.45 + 2.4 * Math.exp(-Math.pow((u - 0.5) * 5, 2)) },
  montage: { label: 'Montage', f: u => 1.25 + 0.95 * Math.cos(u * Math.PI * 4) },
};
const tables = {};
function table(type) {
  if (tables[type]) return tables[type];
  const N = 256, t = new Float64Array(N + 1), f = CURVES[type].f;
  for (let i = 0; i < N; i++) t[i + 1] = t[i] + f((i + 0.5) / N) / N;
  return (tables[type] = t);
}
const integ = (type, u) => { const t = table(type), x = clamp(u, 0, 1) * 256, i = Math.min(255, x | 0); return t[i] + (t[i + 1] - t[i]) * (x - i); };
/** Fraction of the source span shown after fraction u of the clip. */
export function curveAt(c, u) {
  const k = c.curve; if (!k || k.type === 'none') return u;
  const a = integ(k.type, k.a), b = integ(k.type, k.b);
  return (integ(k.type, k.a + (k.b - k.a) * u) - a) / (b - a);
}
/** Media time for a point `local` seconds into the clip. */
export function srcTime(c, local) {
  const span = c.dur * c.speed;
  const past = local > c.dur ? (local - c.dur) * c.speed : local < 0 ? local * c.speed : 0;
  const f = curveAt(c, clamp(local / c.dur, 0, 1)) * span + past;
  return c.reverse ? c.in + span - f : c.in + f;
}

/* ---------- making clips ---------- */
export function baseClip(kind, extra) {
  return { id: uid(), track: 'main', kind, start: 0, dur: 3, in: 0, speed: 1, vol: 1, x: 0, y: 0, scale: 1, rot: 0, op: 1,
    fit: 'fit', blend: 'normal', adj: {}, fx: {}, look: '', lookAmt: 1, kf: [], animIn: null, animOut: null, motion: '', trans: null, ...extra };
}
export function clipFromMedia(m) {
  if (m.kind === 'image') return baseClip('image', { media: m.id, dur: 4, name: m.name });
  return baseClip(m.kind, { media: m.id, dur: Math.max(MIN, m.dur), name: m.name, pitch: true, ...(m.linked ? { linked: true } : {}) });
}

/* ---------- placement ---------- */
export const main = () => P().tracks.find(t => t.main);
export const isFree = (track, start, dur, ignore = new Set()) =>
  !P().clips.some(c => c.track === track && !ignore.has(c.id) && c.start < start + dur - 1e-3 && end(c) > start + 1e-3);
export function addTrack(kind) {
  const t = { id: uid(), kind }, ts = P().tracks;
  if (kind === 'visual') ts.unshift(t); else ts.push(t);
  return t;
}
/** A track of this kind with room at that time; made if there is none. */
export function freeTrack(kind, start, dur, ignore, prefer) {
  if (prefer && !trackById(prefer)?.locked && isFree(prefer, start, dur, ignore)) return prefer;
  let ts = P().tracks.filter(t => t.kind === kind && !t.main && !t.locked);
  if (kind === 'visual') ts = ts.reverse(); // lowest overlay first
  return (ts.find(t => isFree(t.id, start, dur, ignore)) || addTrack(kind)).id;
}
export const mainClips = () => onTrack(main().id);
/** Pack the main track with no gaps, carrying overlays, captions and linked sound along with the picture under them. */
export function pack(order = mainClips()) {
  if (!S.magnet) return;
  const old = order.map(c => ({ s: c.start, e: end(c) })); let t = 0; const map = [];
  order.forEach((c, i) => { map.push({ ...old[i], d: t - c.start, n: t }); c.start = t; t += c.dur; });
  if (!map.length || map.every(m => Math.abs(m.d) < 1e-6)) return;
  const byOld = [...map].sort((a, b) => a.s - b.s);
  const mid = main().id;
  for (const c of P().clips) {
    if (c.track === mid || (c.kind === 'audio' && !c.linked)) continue;
    const hit = byOld.find(m => c.start >= m.s - 1e-3 && c.start < m.e - 1e-3);
    if (hit) c.start = Math.max(0, c.start + hit.d);
    else { // it sat in a gap, or after the last clip
      const before = byOld.filter(m => m.e <= c.start + 1e-3).pop(), after = byOld.find(m => m.s > c.start);
      if (before) c.start = Math.max(0, Math.max(before.n + (before.e - before.s), Math.min(c.start + before.d, after ? after.n : Infinity)));
      else if (after) c.start = Math.max(0, Math.min(c.start, after.n));
    }
  }
  untangle();
}
/** After clips have shifted, move any that now collide to another track. */
export function untangle() {
  const mid = main().id;
  for (const t of [...P().tracks]) {
    if (t.id === mid) continue;
    let last = null;
    for (const c of onTrack(t.id)) {
      if (last && c.start < end(last) - 1e-3) {
        const over = end(last) - c.start;
        if (over < 0.12 && c.dur - over > 0.1) { if (isTimed(c)) c.in += over * c.speed; c.start += over; c.dur -= over; last = c; }
        else c.track = freeTrack(t.kind, c.start, c.dur, new Set([c.id]));
      } else last = c;
    }
  }
}
export function addToMain(c, at = null) {
  const m = main(), list = mainClips(); c.track = m.id;
  if (at == null || at >= (list.length ? end(list.at(-1)) : 0)) { c.start = list.length ? end(list.at(-1)) : 0; P().clips.push(c); if (!S.magnet && at != null) c.start = at; return; }
  if (!S.magnet) { if (isFree(m.id, at, c.dur)) { c.start = at; P().clips.push(c); } else addOver(c, at); return; }
  let i = list.findIndex(o => at < o.start + o.dur / 2); if (i < 0) i = list.length;
  c.start = -1e6; P().clips.push(c); list.splice(i, 0, c); pack(list);
}
export function addOver(c, at, prefer) {
  c.start = Math.max(0, at); c.track = freeTrack(c.kind === 'audio' ? 'audio' : 'visual', c.start, c.dur, undefined, prefer); P().clips.push(c);
}
/** Overlays keep empty tracks tidy: drop unused extra tracks. */
export function tidyTracks() {
  const used = new Set(P().clips.map(c => c.track)); let vis = 0, aud = 0;
  const keep = [...P().tracks].reverse().filter(t => {
    if (t.main) return true;
    const n = t.kind === 'visual' ? vis++ : 0;
    return used.has(t.id) || (t.kind === 'visual' && n === 0);
  }).reverse();
  if (!keep.some(t => t.kind === 'audio')) keep.push(P().tracks.find(t => t.kind === 'audio') || { id: 'au1', kind: 'audio' });
  P().tracks = keep;
}

/* ---------- edits ---------- */
export function splitClip(c, t) {
  const l = t - c.start; if (l < MIN || l > c.dur - MIN) return null;
  const u = l / c.dur, span = c.dur * c.speed, f = curveAt(c, u), b = structuredClone(c);
  b.id = uid(); b.start = t; b.dur = c.dur - l; b.trans = null; b.animIn = null; b.fadeIn = 0; c.animOut = null; c.fadeOut = 0;
  if (isTimed(c)) {
    const s1 = f * span, s2 = span - s1;
    if (c.reverse) { c.in += s2; } else { b.in += s1; }
    c.speed = s1 / l; b.speed = s2 / b.dur;
    if (c.curve) { const m = c.curve.a + (c.curve.b - c.curve.a) * u; b.curve = { ...c.curve, a: m }; c.curve = { ...c.curve, b: m }; }
  }
  if (c.kf.length) { const mid = poseAt(c, l); b.kf = [{ ...mid, t: 0 }, ...c.kf.filter(k => k.t > l).map(k => ({ ...k, t: k.t - l }))]; c.kf = [...c.kf.filter(k => k.t < l), { ...mid, t: l }]; }
  if (c.words) { b.words = c.words.filter(w => w.t >= l).map(w => ({ ...w, t: w.t - l, e: w.e - l })); c.words = c.words.filter(w => w.t < l);
    if (b.words.length && c.words.length) { b.text = { ...b.text, str: b.words.map(w => w.w).join(' ') }; c.text = { ...c.text, str: c.words.map(w => w.w).join(' ') }; } else { delete b.words; delete c.words; } }
  c.dur = l; P().clips.push(b); return b;
}
export function removeClips(ids) {
  const set = new Set(ids); P().clips = P().clips.filter(c => !set.has(c.id)); for (const i of set) S.sel.delete(i); pack(); tidyTracks();
}
/** Move a clip's left or right edge to time t, within what the media and neighbours allow. */
export function trimClip(c, side, t) {
  const m = media.get(c.media), timed = isTimed(c), isMain = c.track === main().id && S.magnet;
  const sibs = onTrack(c.track).filter(o => o !== c);
  if (side === 'l') {
    const prev = sibs.filter(o => end(o) <= c.start + 1e-3).pop();
    let lo = isMain ? -Infinity : prev ? end(prev) : 0;
    if (timed) lo = Math.max(lo, c.start - (c.reverse ? (m.dur - c.in) / c.speed - c.dur : c.in / c.speed));
    const s = clamp(t, lo, end(c) - MIN), d = s - c.start;
    if (timed && !c.reverse) c.in = Math.max(0, c.in + d * c.speed);
    c.start = s; c.dur -= d;
    c.kf = c.kf.map(k => ({ ...k, t: k.t - d })).filter(k => k.t >= -1e-3);
    if (c.words) c.words = c.words.map(w => ({ ...w, t: w.t - d, e: w.e - d }));
  } else {
    const next = sibs.find(o => o.start >= end(c) - 1e-3);
    let hi = isMain ? Infinity : next ? next.start : Infinity;
    if (timed) hi = Math.min(hi, c.start + (c.reverse ? c.dur + c.in / c.speed : (m.dur - c.in) / c.speed));
    const e = clamp(t, c.start + MIN, hi), d = e - end(c);
    if (timed && c.reverse) c.in = Math.max(0, c.in - d * c.speed);
    c.dur = e - c.start;
  }
}
/** Change speed and keep the same part of the source. */
export function setSpeed(c, speed) {
  const span = c.dur * c.speed, k = c.speed / speed; c.speed = speed; c.dur = Math.max(MIN, span / speed);
  c.kf = c.kf.map(f => ({ ...f, t: f.t * k }));
  if (c.track === main().id && S.magnet) pack(); else untangle();
}
/** Cut source ranges [[a,b],…] (media seconds) out of a clip. Returns the pieces kept. */
export function cutRanges(c, ranges) {
  let cur = c; const drop = [];
  for (const [a, b] of ranges) {
    const at = s => cur.start + (s - cur.in) / cur.speed;
    const ta = at(a); if (ta > cur.start + MIN && ta < end(cur) - MIN) { const r = splitClip(cur, ta); if (r) cur = r; }
    const tb = at(b);
    if (tb >= end(cur) - MIN) { drop.push(cur.id); cur = null; break; }
    const r = splitClip(cur, tb); if (r) { drop.push(cur.id); cur = r; }
  }
  return drop;
}

/* ---------- keyframes ---------- */
export const POSE = ['x', 'y', 'scale', 'rot', 'op', 'vol'];
const ease = u => u * u * (3 - 2 * u);
export function poseAt(c, l) {
  const k = c.kf; if (!k?.length) return { x: c.x, y: c.y, scale: c.scale, rot: c.rot, op: c.op, vol: c.vol };
  if (l <= k[0].t) return pick(k[0]); const z = k[k.length - 1]; if (l >= z.t) return pick(z);
  let i = 0; while (k[i + 1].t < l) i++;
  const a = k[i], b = k[i + 1], r = (l - a.t) / (b.t - a.t || 1), u = c.tracked ? r : ease(r), o = {};
  for (const p of POSE) o[p] = a[p] + (b[p] - a[p]) * u; return o;
}
const pick = k => { const o = {}; for (const p of POSE) o[p] = k[p]; return o; };
export const kfNear = (c, l) => c.kf.find(k => Math.abs(k.t - l) < 0.04);
/** Set position/size/etc. On a clip with keyframes this edits (or adds) the keyframe at the playhead. */
export function setPose(c, patch) {
  if (!c.kf.length) { Object.assign(c, patch); return; }
  const l = clamp(S.time - c.start, 0, c.dur); let k = kfNear(c, l);
  if (!k) { k = { ...poseAt(c, l), t: l }; c.kf.push(k); c.kf.sort((a, b) => a.t - b.t); }
  Object.assign(k, patch);
}
export function toggleKf(c) {
  const l = clamp(S.time - c.start, 0, c.dur), k = kfNear(c, l);
  if (k) { c.kf = c.kf.filter(x => x !== k); if (!c.kf.length) Object.assign(c, pick(k)); }
  else { c.kf.push({ ...poseAt(c, l), t: l }); c.kf.sort((a, b) => a.t - b.t); }
}
export const fmt = (t, f = P()?.fps || 30) => { t = Math.max(0, t + 1e-6); const m = Math.floor(t / 60), s = Math.floor(t % 60), h = Math.floor(m / 60);
  return (h ? h + ':' + String(m % 60).padStart(2, '0') : m) + ':' + String(s).padStart(2, '0') + (f ? '.' + String(Math.floor((t % 1) * f)).padStart(2, '0') : ''); };
