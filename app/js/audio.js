// The sound mix. Preview and export share renderAudio(), block by block.
import { P, media, end, onTrack, transDur, srcTime, hasSound, clamp, poseAt } from './state.js';
import { AudioReader, CleanReader } from './media.js';
export const SR = 48000;
const GRAIN = 1920, HOP = 960, SEEK = 480;

class Voice { // one clip being read
  constructor(c) { this.c = c; this.m = media.get(c.media); this.r = c.ai && this.m.clean ? new CleanReader(this.m, () => this.c.ai) : new AudioReader(this.m); this.reset(); }
  reset() { this.pos = null; this.k = null; this.f = null; }
  /** Fill L/R with n samples starting at local clip time l0 (seconds). */
  async read(l0, n, L, R) {
    const c = this.c, stretch = c.pitch !== false && !c.reverse && (Math.abs(c.speed - 1) > .005 || c.curve);
    const a = srcTime(c, l0), b = srcTime(c, l0 + n / SR), pad = stretch ? .12 : .01;
    await this.r.ensure(Math.max(0, Math.min(a, b) - pad), Math.max(a, b) + pad);
    if (!stretch) { const r = this.r; if (!c.curve) { const st = (b - a) / n; for (let i = 0; i < n; i++) { const s = a + st * i; L[i] = r.at(0, s); R[i] = r.at(1, s); } } else for (let i = 0; i < n; i++) { const s = srcTime(c, l0 + i / SR); L[i] = r.at(0, s); R[i] = r.at(1, s); } return; }
    // WSOLA: overlap short grains, each nudged to line up with the last, so speed changes but pitch doesn't
    const first = Math.round(l0 * SR);
    if (this.pos !== first) { this.pos = first; this.k = Math.floor(first / HOP); this.f = null; this.oL = new Float32Array(GRAIN); this.oR = new Float32Array(GRAIN); this.grain(this.k - 1, true); }
    let i = 0;
    while (i < n) {
      const at = first + i, k = Math.floor(at / HOP), off = at - k * HOP; if (k >= this.k) { this.grain(k); this.k = k + 1; }
      const m = Math.min(HOP - off, n - i); for (let j = 0; j < m; j++) { L[i + j] = this.oL[off + j]; R[i + j] = this.oR[off + j]; } i += m;
    }
    this.pos = first + n;
  }
  grain(k, prime) { // after this call oL/oR[0..HOP) is finished output for hop k
    const r = this.r, nom = srcTime(this.c, k * HOP / SR); let best = 0;
    if (this.f != null) { const want = this.f + HOP / SR; let bs = -Infinity;
      const T = []; for (let j = 0; j < HOP; j += 8) T.push(r.at(0, want + j / SR) + r.at(1, want + j / SR));
      for (let o = -SEEK; o <= SEEK; o += 12) { let s = 0, e = 1e-6; const p = nom + o / SR; for (let j = 0, q = 0; j < HOP; j += 8, q++) { const v = r.at(0, p + j / SR) + r.at(1, p + j / SR); s += v * T[q]; e += v * v; } s /= Math.sqrt(e); if (s > bs) { bs = s; best = o; } } }
    const p = nom + best / SR; this.f = p;
    this.oL.copyWithin(0, HOP); this.oR.copyWithin(0, HOP); this.oL.fill(0, HOP); this.oR.fill(0, HOP);
    for (let j = 0; j < GRAIN; j++) { const w = .5 - .5 * Math.cos(2 * Math.PI * (j + .5) / GRAIN); this.oL[j] += r.at(0, p + j / SR) * w; this.oR[j] += r.at(1, p + j / SR) * w; }
  }
  close() { this.r.close(); }
}
const biquad = (type, f, q, dB = 0) => { const w = 2 * Math.PI * f / SR, a = Math.sin(w) / (2 * q), c = Math.cos(w), A = Math.pow(10, dB / 40); let b0, b1, b2, a0, a1, a2;
  if (type === 'hp') { b0 = (1 + c) / 2; b1 = -(1 + c); b2 = b0; a0 = 1 + a; a1 = -2 * c; a2 = 1 - a; } else if (type === 'ls' || type === 'hs') { const s = 2 * Math.sqrt(A) * a, g = type === 'ls' ? 1 : -1; b0 = A * ((A + 1) - g * (A - 1) * c + s); b1 = g * 2 * A * ((A - 1) - g * (A + 1) * c); b2 = A * ((A + 1) - g * (A - 1) * c - s); a0 = (A + 1) + g * (A - 1) * c + s; a1 = -g * 2 * ((A - 1) + g * (A + 1) * c); a2 = (A + 1) + g * (A - 1) * c - s; } else { b0 = 1 + a * A; b1 = -2 * c; b2 = 1 - a * A; a0 = 1 + a / A; a1 = -2 * c; a2 = 1 - a / A; }
  return [b0 / a0, b1 / a0, b2 / a0, a1 / a0, a2 / a0]; };
class Filters { constructor(list) { this.f = list; this.z = list.map(() => [0, 0, 0, 0]); }
  run(L, R, n) { [L, R].forEach((d, ch) => this.f.forEach(([b0, b1, b2, a1, a2], k) => { const z = this.z[k]; let x1 = z[ch * 2], x2 = z[ch * 2 + 1]; for (let i = 0; i < n; i++) { const x = d[i], y = b0 * x + x1; x1 = b1 * x - a1 * y + x2; x2 = b2 * x - a2 * y; d[i] = y; } z[ch * 2] = x1; z[ch * 2 + 1] = x2; })); } }
const eqOf = e => new Filters([biquad('ls', 160, .7, e.lo || 0), biquad('pk', 1200, .8, e.mid || 0), biquad('hs', 5500, .7, e.hi || 0)]);

/* ---- hiss and hum removal: learn the steady noise, then turn each frequency down when only noise is there ---- */
const NF = 1024, NH = 256, TW = Array.from({ length: NF / 2 }, (_, i) => [Math.cos(2 * Math.PI * i / NF), Math.sin(2 * Math.PI * i / NF)]), REV = Uint16Array.from({ length: NF }, (_, i) => { let r = 0; for (let b = 0; b < 10; b++) r = r << 1 | (i >> b & 1); return r; }), WIN = Float32Array.from({ length: NF }, (_, i) => Math.sqrt(.5 - .5 * Math.cos(2 * Math.PI * i / NF)));
function fft(re, im, inv) { for (let i = 0; i < NF; i++) { const j = REV[i]; if (j > i) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; } }
  for (let s = 2; s <= NF; s *= 2) { const h = s / 2, st = NF / s; for (let i = 0; i < NF; i += s) for (let k = 0; k < h; k++) { const [c, q] = TW[k * st], sn = inv ? q : -q, a = i + k, b = a + h, x = re[b] * c - im[b] * sn, y = re[b] * sn + im[b] * c; re[b] = re[a] - x; im[b] = im[a] - y; re[a] += x; im[a] += y; } } }
/** Average noise level per frequency, from the quietest tenth of the recording. */
export async function learnNoise(m) {
  await m.ready;
  if (m.noise) return m.noise; const r = m.rms, step = 5, w = []; for (let i = 0; i + step < r.length; i += step) { let s = 0; for (let j = 0; j < step; j++) s += r[i + j]; if (s > 1e-6) w.push([s, i / 100]); } w.sort((a, b) => a[0] - b[0]);
  const pick = w.slice(0, Math.max(6, Math.min(50, Math.ceil(w.length * .1)))).sort((a, b) => a[1] - b[1]), rd = new AudioReader(m), P = new Float32Array(NF / 2 + 1), re = new Float32Array(NF), im = new Float32Array(NF); let n = 0;
  for (const [, t] of pick) { await rd.ensure(t, t + .06); for (const o of [0, .02]) { for (let i = 0; i < NF; i++) { re[i] = (rd.at(0, t + o + i / SR) + rd.at(1, t + o + i / SR)) / 2 * WIN[i]; im[i] = 0; } fft(re, im); for (let k = 0; k <= NF / 2; k++) P[k] += re[k] * re[k] + im[k] * im[k]; n++; } }
  rd.close(); for (let k = 0; k <= NF / 2; k++) P[k] /= n || 1; return (m.noise = P);
}
class Denoise { constructor(v, amt) { this.v = v; this.amt = amt; this.pos = null; }
  async read(l0, n, L, R) { const s0 = Math.round(l0 * SR), P = this.v.m.noise;
    if (!P) return this.v.read(l0, n, L, R);
    if (this.pos !== s0) { this.pos = s0; this.h = Math.floor(s0 / NH) - 3; this.in = [new Float32Array(NF), new Float32Array(NF)]; this.o = [new Float32Array(NF), new Float32Array(NF)]; this.g = new Float32Array(NF / 2 + 1).fill(1); await this.feed(this.h * NH, NF); this.hop(); }
    let i = 0; while (i < n) { const at = s0 + i, h = Math.floor(at / NH), off = at - h * NH; while (this.h < h) { this.h++; for (const d of this.in) d.copyWithin(0, NH); await this.feed(this.h * NH + NF - NH, NH); for (const d of this.o) { d.copyWithin(0, NH); d.fill(0, NF - NH); } this.hop(); } const m = Math.min(NH - off, n - i); L.set(this.o[0].subarray(off, off + m), i); R.set(this.o[1].subarray(off, off + m), i); i += m; } this.pos = s0 + n; }
  async feed(s, n) { const a = new Float32Array(n), b = new Float32Array(n), neg = Math.min(n, Math.max(0, -s)); if (neg < n) await this.v.read((s + neg) / SR, n - neg, a.subarray(neg), b.subarray(neg)); this.in[0].set(a, NF - n); this.in[1].set(b, NF - n); }
  hop() { const re = Float32Array.from(this.in[0], (x, i) => x * WIN[i]), im = Float32Array.from(this.in[1], (x, i) => x * WIN[i]), P = this.v.m.noise, G = this.g, fl = Math.pow(10, -1.5 * this.amt), th = 1.5 + this.amt * 4.5; fft(re, im); // left in re, right in im: one transform for both
    let prev = 1; const g = new Float32Array(NF / 2 + 1); for (let k = 0; k <= NF / 2; k++) { const q = (NF - k) % NF, e = (re[k] * re[k] + im[k] * im[k] + re[q] * re[q] + im[q] * im[q]) / 4, r = e / (P[k] * th + 1e-12), w = r > 1 ? 1 : Math.max(fl, r * r); G[k] = w > G[k] ? G[k] + (w - G[k]) * .7 : G[k] + (w - G[k]) * .25; g[k] = G[k]; }
    for (let k = 0; k <= NF / 2; k++) { const w = (g[Math.max(0, k - 1)] + 2 * g[k] + g[Math.min(NF / 2, k + 1)]) / 4, q = (NF - k) % NF; re[k] *= w; im[k] *= w; if (q !== k) { re[q] *= w; im[q] *= w; } }
    fft(re, im, true); const s = 1 / NF / 2; for (let i = 0; i < NF; i++) { this.o[0][i] += re[i] * WIN[i] * s; this.o[1][i] += im[i] * WIN[i] * s; } }
}
/** Gain that brings a quiet or loud recording to a normal talking level. */
function lift(m) { if (m.lift) return m.lift; if (!m.scanned) return 1; const s = [...m.rms].filter(v => v > .001).sort((a, b) => a - b), r = s.length ? s[Math.floor(s.length * .85)] : 0; return (m.lift = r ? clamp(.16 / r, 1, 12) : 1); }
class Enhance { // clearer speech: cut rumble, lift presence, quieten the gaps, even out the level
  constructor() { this.f = [biquad('hp', 85, .7), biquad('pk', 250, 1, -2.5), biquad('pk', 3400, .9, 4), biquad('hs', 8500, .7, 3)]; this.z = this.f.map(() => [0, 0, 0, 0]); this.env = 0; this.slow = 0; this.g = 1; }
  run(L, R, n, pre = 1) {
    if (pre !== 1) for (let i = 0; i < n; i++) { L[i] *= pre; R[i] *= pre; }
    [L, R].forEach((d, ch) => this.f.forEach(([b0, b1, b2, a1, a2], k) => { const z = this.z[k]; let x1 = z[ch * 2], x2 = z[ch * 2 + 1]; for (let i = 0; i < n; i++) { const x = d[i], y = b0 * x + x1; x1 = b1 * x - a1 * y + x2; x2 = b2 * x - a2 * y; d[i] = y; } z[ch * 2] = x1; z[ch * 2 + 1] = x2; }));
    for (let i = 0; i < n; i++) { const v = Math.max(Math.abs(L[i]), Math.abs(R[i])); this.env = v > this.env ? this.env + (v - this.env) * .02 : this.env * .9997;
      const e = this.env; let g = e < .012 ? Math.max(.12, Math.pow(e / .012, 1.3)) : e > .18 ? Math.pow(.18 / e, .62) : 1; this.g += (g - this.g) * .003; const q = this.g * 1.75; L[i] *= q; R[i] *= q; }
  }
}

export class Mixer {
  constructor(only) { this.only = only; this.v = new Map(); this.duck = 1; this.env = 0; }
  /** Mix n samples from project time t. Returns [left, right]. Quiet when nothing plays. */
  async render(t, n) {
    const L = new Float32Array(n), R = new Float32Array(n), dL = new Float32Array(n), dR = new Float32Array(n), t1 = t + n / SR; let anyDuck = false; const live = new Set();
    for (const tr of P().tracks) {
      if (tr.muted) continue; const list = onTrack(tr.id);
      for (let i = 0; i < list.length; i++) {
        let c = list[i]; if (!hasSound(c) || (this.only && !this.only(c)) || c.mute || (!c.vol && !c.kf.length)) continue; const m = media.get(c.media); if (!m?.a) continue;
        const nx = list[i + 1], tail = nx?.trans && Math.abs(nx.start - end(c)) < .02 ? transDur(nx) : 0, head = transDur(c), e = end(c) + tail;
        if (e <= t || c.start >= t1) continue;
        const i0 = Math.max(0, Math.round((c.start - t) * SR)), i1 = Math.min(n, Math.round((e - t) * SR)), len = i1 - i0; if (len <= 0) continue;
        if (this.raw?.() === c.id) c = { ...c, ai: 0, enhance: false, denoise: 0, eq: null }; // the "before" side of before and after
        let v = this.v.get(c.id); const sig = [!!(c.ai && m.clean), c.in, c.speed, c.reverse, c.dur, c.curve?.type, c.curve?.a, c.pitch, c.media].join();
        if (!v || v.sig !== sig) { v?.close(); v = new Voice(c); v.sig = sig; v.en = new Enhance(); this.v.set(c.id, v); } v.c = c; live.add(c.id);
        const l0 = t + i0 / SR - c.start, a = new Float32Array(len), b = new Float32Array(len);
        if (c.denoise && m.noise) { if (v.dnA !== c.denoise) { v.dn = new Denoise(v, c.denoise); v.dnA = c.denoise; } } else v.dn = v.dnA = null;
        try { await (v.dn || v).read(Math.max(0, l0), len, a, b); } catch (er) { console.warn('sound', er); continue; }
        if (c.eq && (c.eq.lo || c.eq.mid || c.eq.hi)) { const k = JSON.stringify(c.eq); if (v.eqK !== k) { v.eq = eqOf(c.eq); v.eqK = k; } v.eq.run(a, b, len); }
        if (c.enhance) v.en.run(a, b, len, lift(m));
        const kv = c.kf.length > 0; let kg = 1;
        const fi = c.fadeIn || 0, fo = c.fadeOut || 0, to = c.duck ? [dL, dR] : [L, R]; if (c.duck) anyDuck = true;
        for (let j = 0; j < len; j++) { const l = l0 + j / SR; if (kv && j % 64 === 0) kg = poseAt(c, l).vol; let g = kv ? kg : c.vol;
          if (fi && l < fi) g *= l / fi; if (fo && l > c.dur - fo) g *= Math.max(0, (c.dur - l) / fo);
          if (head && l < head) g *= Math.sin(Math.PI / 2 * clamp(l / head, 0, 1)); if (tail && l > c.dur) g *= Math.cos(Math.PI / 2 * clamp((l - c.dur) / tail, 0, 1));
          if (l < .004) g *= Math.max(0, l / .004); // no clicks on hard cuts
          to[0][i0 + j] += a[j] * g; to[1][i0 + j] += b[j] * g; }
      }
    }
    for (const [id, v] of this.v) if (!live.has(id)) { v.close(); this.v.delete(id); }
    for (let i = 0; i < n; i++) {
      if (anyDuck) { const s = Math.max(Math.abs(L[i]), Math.abs(R[i])); this.env = s > this.env ? this.env + (s - this.env) * .01 : this.env * .99994; const want = this.env > .025 ? .22 : 1; this.duck += (want - this.duck) * (want < this.duck ? .0004 : .00006); L[i] += dL[i] * this.duck; R[i] += dR[i] * this.duck; }
      L[i] = lim(L[i]); R[i] = lim(R[i]);
    }
    return [L, R];
  }
  close() { for (const v of this.v.values()) v.close(); this.v.clear(); }
}
const lim = x => { const a = Math.abs(x); return a < .85 ? x : Math.sign(x) * (.85 + .15 * Math.tanh((a - .85) / .15)); };

/* ---------- finding silence and beats ---------- */
/** Quiet stretches between source seconds a..b, as [[start,end],…]. */
export function silences(m, a, b, { level = .5, min = .5, pad = .12 } = {}) {
  const R = 100, r = m.rms; if (!r) return []; const i0 = Math.floor(a * R), i1 = Math.min(r.length, Math.ceil(b * R));
  const s = [...r.subarray(i0, i1)].sort((x, y) => x - y); if (!s.length) return [];
  const floor = s[Math.floor(s.length * .1)], loud = s[Math.floor(s.length * .92)]; if (loud < .001) return [];
  const th = Math.max(floor * 1.6, floor + (loud - floor) * (.04 + level * .2)), out = []; let st = null;
  for (let i = i0; i <= i1; i++) { const q = i < i1 && r[i] < th; if (q && st == null) st = i; if (!q && st != null) { let x = st / R, y = i / R; if (y - x >= min) { x = st === i0 ? x : x + pad; y = i >= i1 ? y : y - pad; if (y - x > .1) out.push([x, y]); } st = null; } }
  return out;
}
/** Beat times (media seconds) from energy jumps, on a steady grid. */
export async function beats(m, a, b) {
  const rd = new AudioReader(m), FR = 100, n = Math.floor(Math.min(b - a, 600) * FR), on = new Float32Array(n), hop = Math.floor(m.rate / FR); let lp = 0, prevLow = 0, prevAll = 0;
  for (let i = 0; i < n; i++) { const t0 = a + i / FR; if (i % 200 === 0) await rd.ensure(t0, t0 + 2.05); let lo = 0, al = 0; for (let j = 0; j < hop; j += 2) { const x = rd.at(0, t0 + j / m.rate) + rd.at(1, t0 + j / m.rate); lp += (x - lp) * .045; lo += lp * lp; al += x * x; } lo = Math.log1p(lo * 40); al = Math.log1p(al * 10); on[i] = Math.max(0, lo - prevLow) * 1.4 + Math.max(0, al - prevAll); prevLow = lo; prevAll = al; }
  rd.close(); if (n < FR * 2) return [];
  let best = 0, bl = 50; for (let lag = 30; lag <= 100; lag++) { let s = 0; for (let i = lag; i < n; i++) s += on[i] * on[i - lag]; for (let i = lag * 2; i < n; i++) s += .5 * on[i] * on[i - lag * 2]; s /= (n - lag); s *= Math.exp(-.5 * Math.pow(Math.log2(lag / 50) / .9, 2)); if (s > best) { best = s; bl = lag; } }
  if (!best) return []; let ph = 0, bp = -1; for (let p = 0; p < bl; p++) { let s = 0; for (let i = p; i < n; i += bl) s += on[i]; if (s > bp) { bp = s; ph = p; } }
  const out = []; let pos = ph, lag = bl; while (pos < n) { let bi = Math.round(pos), bv = -1; for (let q = Math.max(0, bi - 6); q <= Math.min(n - 1, bi + 6); q++) { const v = on[q] * (1 - Math.abs(q - pos) / 14); if (v > bv) { bv = v; bi = q; } } if (bv > .02) pos = pos * .6 + bi * .4; out.push(a + pos / FR); pos += lag; }
  return out;
}
