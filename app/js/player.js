// Live preview: keeps picture readers warm, schedules sound, and keeps time by the sound clock.
import { S, P, media, on, emit, duration, srcTime, clamp, trackById } from './state.js';
import { VideoReader } from './media.js';
import { needs, drawFrame } from './render.js';
import { Mixer, SR } from './audio.js';
import { cutMask } from './cutout.js';

export const player = { playing: false, cv: null, scale: 1 };
const readers = new Map(); let dirty = true, ac, mixer, gen = 0, t0 = 0, c0 = 0, ctx;
const viewMax = () => Math.max(player.cv.width, player.cv.height);

export function setup(cv) { player.cv = cv; ctx = cv.getContext('2d'); on('change', () => { dirty = true; if (player.playing) restart(); }); on('media', () => (dirty = true)); requestAnimationFrame(tick); }
export const redraw = () => { dirty = true; };
export function sizePreview(boxW, boxH) {
  const p = P(), dpr = Math.min(2, devicePixelRatio || 1), k = Math.min(boxW / p.w, boxH / p.h), css = [p.w * k, p.h * k], q = Math.min(1, k * dpr, 1280 / Math.max(p.w, p.h));
  const w = Math.max(2, Math.round(p.w * q)), h = Math.max(2, Math.round(p.h * q)); if (player.cv.width !== w || player.cv.height !== h) { player.cv.width = w; player.cv.height = h; }
  dirty = true; return css;
}
function reader(c) {
  const m = media.get(c.media), z = Math.max(1, c.scale, ...c.kf.map(k => k.scale)); const max = Math.min(1920, Math.max(640, 1280 * Math.min(1.5, z))); let r = readers.get(c.id);
  if (r && r.m !== (S.light !== false && m.proxy || m)) { r.close(); r = null; } if (!r) { r = new VideoReader(m, max, S.light !== false); readers.set(c.id, r); } r.used = performance.now(); return r;
}
/** Frames for time t, using whatever is decoded; asks for the exact ones in the background. */
function frames(t) {
  const map = new Map();
  for (const { c, l } of needs(t)) {
    const m = media.get(c.media); if (!m) continue; let img;
    if (c.kind === 'video') { const st = srcTime(c, l); img = reader(c).want(st, c.reverse, () => (dirty = true)); } else img = m.image;
    if (img) map.set(c.id, { img, mask: c.cutout ? cutMask(c.id, img) : null });
  }
  return map;
}
function warm(t) { // open upcoming clips a moment early so that cuts don't stutter
  for (const c of P().clips) if (c.kind === 'video' && media.has(c.media) && c.start > t && c.start < t + 1 && !trackById(c.track)?.hidden && !readers.has(c.id)) reader(c).want(srcTime(c, 0), c.reverse);
  const now = performance.now(); for (const [id, r] of readers) if (now - r.used > 3000) { r.close(); readers.delete(id); }
}
function tick() {
  requestAnimationFrame(tick); if (!P() || !player.cv || player.hold) return;
  if (player.playing) {
    if (ac.currentTime > c0) S.time = t0 + (ac.currentTime - c0 - (ac.outputLatency || 0) * .8); S.time = Math.max(t0, S.time);
    const d = duration(); if (S.time >= d) { if (player.loop) { S.time = 0; restart(); } else { pause(); S.time = d; } } emit('time'); dirty = true; warm(S.time);
  }
  if (!dirty) return; dirty = false;
  const t = Math.min(S.time, Math.max(0, duration() - 1e-3));
  S.calm = !player.playing; try { drawFrame(ctx, player.cv.width, player.cv.height, t, frames(t)); } catch (e) { console.error(e); } finally { S.calm = false; }
}
export function seek(t) { S.time = clamp(t, 0, Math.max(duration(), 0)); dirty = true; if (player.playing) restart(); emit('time'); }
export function audioCtx() { ac ||= new AudioContext({ sampleRate: SR, latencyHint: 'interactive' }); if (ac.state === 'suspended') ac.resume(); return ac; }
export async function play() {
  emit('play');
  if (player.playing || !duration()) return; if (S.time >= duration() - .02) S.time = 0;
  audioCtx(); player.playing = true; emit('play'); start();
}
let bus;
async function start() {
  const g = ++gen; if (ac.state !== 'running') { try { await Promise.race([ac.resume(), new Promise(r => setTimeout(r, 500))]); } catch {} if (g !== gen) return; }
  bus?.disconnect(); bus = ac.createGain(); bus.connect(ac.destination); mixer?.close(); const mx = (mixer = new Mixer()); mx.raw = () => S.raw; t0 = S.time; c0 = Infinity; const N = SR / 5; let at = t0, when = 0;
  const step = async () => {
    if (g !== gen) return;
    while (when === 0 || when - ac.currentTime < .7) {
      if (at > duration() + .3) break;
      const [L, R] = await mx.render(at, N); if (g !== gen) return;
      const now = ac.currentTime; if (!when) { when = now + .06; c0 = when; } else if (when < now) { const late = now + .03 - when; when += late; c0 += late; } // fell behind: slip rather than skip
      const b = ac.createBuffer(2, N, SR); b.copyToChannel(L, 0); b.copyToChannel(R, 1); const s = ac.createBufferSource(); s.buffer = b; s.connect(bus); s.start(when); when += N / SR; at += N / SR;
    }
    setTimeout(step, 90);
  }; step();
}
let rt; function restart() { gen++; bus?.gain.setValueAtTime(0, ac.currentTime); c0 = Infinity; t0 = S.time; clearTimeout(rt); rt = setTimeout(() => player.playing && start(), 60); }
export function pause() { if (!player.playing) return; player.playing = false; gen++; clearTimeout(rt); if (bus) { bus.disconnect(); bus = null; } mixer?.close(); mixer = null; dirty = true; emit('play'); }
export const toggle = () => (player.playing ? pause() : play());
export function dropReaders() { for (const r of readers.values()) r.close(); readers.clear(); dirty = true; }
