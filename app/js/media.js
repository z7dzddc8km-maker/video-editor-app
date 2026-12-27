// Bringing files in, decoding pictures and sound. Uses Mediabunny (MPL-2.0) on top of the browser's own codecs.
import * as MB from '../lib/mediabunny.min.mjs';
import { media, uid, emit, srcTime } from './state.js';

const AUDIO_EXT = /\.(mp3|wav|m4a|aac|ogg|oga|opus|flac|weba)$/i, IMAGE_EXT = /\.(png|jpe?g|webp|gif|bmp|svg|avif)$/i;
export const canvas = (w, h) => Object.assign(document.createElement('canvas'), { width: Math.max(1, Math.round(w)), height: Math.max(1, Math.round(h)) });

/** Turn a File/Blob into a usable media item. Throws an Error with a plain message when it can't. */
export async function importFile(blob, { id = uid(), name = blob.name || 'Clip', ...extra } = {}) {
  const m = { id, name, blob, size: blob.size, dur: 0, w: 0, h: 0, thumbs: [], peaks: null, hasAudio: false, ...extra };
  if (/^image\//.test(blob.type) || (!blob.type && IMAGE_EXT.test(name))) {
    m.kind = 'image'; const url = URL.createObjectURL(blob), img = new Image();
    await new Promise((r, j) => { img.onload = r; img.onerror = () => j(new Error(`“${name}” isn't a picture this browser can open. Save it as JPG or PNG and try again.`)); img.src = url; });
    const W = img.naturalWidth || 1024, H = img.naturalHeight || 1024, k = Math.min(1, 4096 / Math.max(W, H));
    m.w = W; m.h = H; m.image = canvas(W * k, H * k); m.image.getContext('2d').drawImage(img, 0, 0, m.image.width, m.image.height); URL.revokeObjectURL(url);
    const t = canvas(160, 160 * H / W); t.getContext('2d').drawImage(m.image, 0, 0, t.width, t.height); m.thumbs = [t]; m.thumbStep = 1;
    media.set(id, m); emit('media', m); return m;
  }
  const input = new MB.Input({ source: new MB.BlobSource(blob), formats: MB.ALL_FORMATS });
  let v, a;
  try { v = await input.getPrimaryVideoTrack(); a = await input.getPrimaryAudioTrack(); }
  catch { throw new Error(`“${name}” isn't a video or sound file this editor can read. MP4, MOV, WebM, MKV, MP3 and WAV work.`); }
  const vOk = v && await v.canDecode(), aOk = a && await a.canDecode();
  if (v && !vOk && !AUDIO_EXT.test(name)) {
    const codec = await v.getCodec();
    throw new Error(codec === 'hevc' ? `“${name}” is in HEVC (H.265), which this browser can't decode here. Try Chrome, Edge or Safari on a newer computer, or set your phone's camera format to “Most compatible”.` : `This browser can't decode the picture in “${name}” (${codec || 'unknown format'}). Convert it to MP4 (H.264) first.`);
  }
  if (!vOk && !aOk) throw new Error(`“${name}” has no picture or sound this browser can play.`);
  m.input = input; m.kind = vOk ? 'video' : 'audio'; if (vOk) m.v = v; if (aOk) { m.a = a; m.hasAudio = true; m.rate = await a.getSampleRate(); }
  m.dur = (await input.getDurationFromMetadata().catch(() => null)) || await input.computeDuration();
  if (vOk) {
    m.w = await v.getDisplayWidth(); m.h = await v.getDisplayHeight(); m.t0 = Math.max(0, await v.getFirstTimestamp());
    m.vEnd = await v.computeDuration().catch(() => m.dur);
    try { m.fps = Math.round((await v.computePacketStats(90)).averagePacketRate * 100) / 100; } catch { m.fps = 30; }
  }
  if (a && !aOk) m.note = 'The sound in this file is in a format this browser can’t play, so it comes in silent.';
  media.set(id, m); emit('media', m);
  m.ready = scan(m); return m;
}

/** Background pass: filmstrip pictures and the sound waveform. */
async function scan(m) {
  if (m.v) try {
    const n = Math.min(90, Math.max(2, Math.ceil(m.dur / 0.75))), step = m.dur / n, h = 72, w = Math.max(8, Math.round(h * m.w / m.h));
    const sink = new MB.CanvasSink(m.v, { width: w, height: h, fit: 'fill' }); m.thumbStep = step;
    const ts = Array.from({ length: n }, (_, i) => Math.max(m.t0, i * step + Math.min(step / 2, 0.2))); let i = 0;
    for await (const f of sink.canvasesAtTimestamps(ts)) { if (!media.has(m.id)) return; m.thumbs[i] = f?.canvas || m.thumbs[i - 1]; if (i++ % 8 === 0) emit('thumb', m); }
    emit('thumb', m);
  } catch (e) { console.warn('filmstrip', e); }
  if (m.a) try {
    const R = PEAK_RATE, len = Math.ceil(m.dur * R) + 2, pk = new Float32Array(len), en = new Float32Array(len), ct = new Uint32Array(len); let k = 0;
    for await (const { buffer: b, timestamp } of new MB.AudioBufferSink(m.a).buffers()) {
      if (!media.has(m.id)) return;
      const d = b.getChannelData(0), e = b.numberOfChannels > 1 ? b.getChannelData(1) : d, sr = b.sampleRate;
      for (let i = 0; i < d.length; i++) { const x = ((timestamp + i / sr) * R) | 0; if (x < 0 || x >= len) continue; const s = (d[i] + e[i]) / 2, q = Math.abs(s); if (q > pk[x]) pk[x] = q; en[x] += s * s; ct[x]++; }
      if (k++ % 400 === 0) { m.peaks = pk; emit('thumb', m); await new Promise(r => setTimeout(r)); }
    }
    for (let i = 0; i < len; i++) en[i] = ct[i] ? Math.sqrt(en[i] / ct[i]) : 0;
    m.peaks = pk; m.rms = en; m.scanned = true; emit('thumb', m);
  } catch (e) { console.warn('waveform', e); }
}
export const PEAK_RATE = 100;

/** A small copy of a big video, so that the preview stays smooth. Exports always use the original. */
export async function makeProxy(m, onProgress) {
  if (m.proxy || !m.v) return m.proxy; const k = Math.min(1, 960 / Math.max(m.w, m.h)), w = Math.round(m.w * k / 2) * 2, h = Math.round(m.h * k / 2) * 2;
  const input = new MB.Input({ source: new MB.BlobSource(m.blob), formats: MB.ALL_FORMATS }), output = new MB.Output({ format: new MB.Mp4OutputFormat({ fastStart: 'in-memory' }), target: new MB.BufferTarget({}) });
  const codec = await MB.getFirstEncodableVideoCodec(['avc', 'vp9'], { width: w, height: h });
  const cv = await MB.Conversion.init({ input, output, video: { width: w, height: h, fit: 'fill', codec, bitrate: 2.2e6, keyFrameInterval: .5, forceTranscode: true }, audio: { discard: true }, showWarnings: false });
  cv.onProgress = p => { m.proxyPct = p; onProgress?.(p); if (!media.has(m.id)) cv.cancel(); }; await cv.execute();
  await setProxy(m, new Blob([output.target.buffer], { type: 'video/mp4' })); emit('media', m); return m.proxy;
}
export async function setProxy(m, blob) { const input = new MB.Input({ source: new MB.BlobSource(blob), formats: MB.ALL_FORMATS }), v = await input.getPrimaryVideoTrack(); m.proxy = { v, blob, w: await v.getDisplayWidth(), h: await v.getDisplayHeight(), t0: await v.getFirstTimestamp(), vEnd: await v.computeDuration() }; }

export function dropMedia(id) { const m = media.get(id); if (!m) return; media.delete(id); try { m.input?.dispose(); } catch {} }

/** Steps through one clip's frames. frameAt() is exact; want() returns at once with the best frame so far. */
export class VideoReader {
  constructor(m, maxDim = Infinity, light = false) {
    if (light && m.proxy) m = m.proxy; // same timing, fewer pixels
    this.m = m; const k = Math.min(1, maxDim / Math.max(m.w, m.h)); this.k = k;
    this.opt = { width: Math.max(2, Math.round(m.w * k)), height: Math.max(2, Math.round(m.h * k)), fit: 'fill' };
    this.sink = new MB.CanvasSink(m.v, { ...this.opt, poolSize: 4 }); this.cur = null; this.next = null; this.it = null; this.chain = Promise.resolve(); this.busy = false; this.rev = null; this.last = m.vEnd || m.dur;
  }
  frameAt(t, reverse) { const p = this.chain.then(() => this.dead ? null : reverse ? this._back(t) : this._get(t)); this.chain = p.catch(() => {}); return p; }
  async _get(t) {
    t = Math.min(Math.max(t, this.m.t0), this.last - 0.001);
    if (this.cur && t >= this.cur.timestamp - 1e-4 && (!this.next ? this.done : t < this.next.timestamp - 1e-4)) return this.cur.canvas;
    if (!this.it || !this.cur || t < this.cur.timestamp - 1e-4 || t > this.cur.timestamp + 2) {
      await this.it?.return(); this.it = this.sink.canvases(t); this.done = false; this.next = null;
      const f = (await this.it.next()).value;
      if (!f) { this.it = null; const g = await this.sink.getCanvas(t); if (g) { this.cur = g; this.done = true; } return this.cur?.canvas; }
      this.cur = f; await this._pull();
    }
    while (this.next && this.next.timestamp <= t + 1e-4) { this.cur = this.next; await this._pull(); if (this.dead) return null; }
    return this.cur.canvas;
  }
  async _pull() { const n = await this.it.next(); this.next = n.value || null; if (n.done) this.done = true; }
  async _back(t) { // decode half a second at a time, then hand frames out backwards
    t = Math.min(Math.max(t, this.m.t0), this.last - 0.001);
    if (!this.rev || t < this.rev.a || t >= this.rev.b) {
      const b = t + 0.06, a = Math.max(this.m.t0, t - 0.5), fr = [];
      this.rs ||= new MB.CanvasSink(this.m.v, this.opt);
      for await (const f of this.rs.canvases(a, b)) fr.push(f);
      this.rev = { a, b, fr };
    }
    const fr = this.rev.fr; let i = fr.length - 1; while (i > 0 && fr[i].timestamp > t + 1e-4) i--;
    if (fr[i]) this.cur = fr[i]; return this.cur?.canvas;
  }
  want(t, reverse, done) {
    this.goal = [t, reverse];
    if (!this.busy) { this.busy = true; (async () => {
      try { while (this.goal && !this.dead) { const g = this.goal; this.goal = null; const was = this.cur; await this.frameAt(...g); if (this.cur !== was) done?.(); } }
      catch (e) { if (!this.dead) console.warn('frame', e); } finally { this.busy = false; }
    })(); }
    return this.cur?.canvas;
  }
  close() { this.dead = true; this.goal = null; this.chain.finally(() => { this.it?.return?.().catch?.(() => {}); this.cur = this.next = this.rev = null; }); }
}

/** Random-ish access to a clip's sound, streamed so that long files don't fill memory. */
export class AudioReader {
  constructor(m) { this.m = m; this.sr = m.rate; this.sink = new MB.AudioBufferSink(m.a); this.base = 0; this.len = 0; this.L = new Float32Array(0); this.R = this.L; }
  /** Make source seconds [a,b] available to at(). */
  async ensure(a, b) {
    const sr = this.sr, lo = Math.max(0, Math.floor(a * sr) - 4), hi = Math.ceil(b * sr) + 4;
    if (!this.it || lo < this.base || lo > this.base + this.len + sr) {
      await this.it?.return(); this.it = this.sink.buffers(lo / sr); this.base = lo; this.len = 0; this.done = false;
    }
    const drop = Math.min(this.len, lo - this.base - sr); // keep a second behind
    if (drop > sr * 2) { this.L.copyWithin(0, drop, this.len); this.R.copyWithin(0, drop, this.len); this.base += drop; this.len -= drop; }
    while (!this.done && this.base + this.len < hi) {
      const { value, done } = await this.it.next(); if (done) { this.done = true; break; }
      const buf = value.buffer; let at = Math.round(value.timestamp * sr) - this.base; if (Math.abs(at - this.len) < 64 && this.len) at = this.len;
      let skip = 0; if (at < 0) { skip = -at; at = 0; } if (skip >= buf.length) continue;
      const need = at + buf.length - skip;
      if (need > this.L.length) { const g = n => { const x = new Float32Array(Math.max(need * 1.5 | 0, sr * 4)); x.set(n.subarray(0, this.len)); return x; }; this.L = g(this.L); this.R = g(this.R); }
      if (at > this.len) { this.L.fill(0, this.len, at); this.R.fill(0, this.len, at); }
      const l = buf.getChannelData(0), n = buf.numberOfChannels;
      this.L.set(skip ? l.subarray(skip) : l, at); const r = n > 1 ? buf.getChannelData(1) : l; this.R.set(skip ? r.subarray(skip) : r, at);
      if (n >= 6) { const c = buf.getChannelData(2); for (let i = skip; i < c.length; i++) { this.L[at + i - skip] += c[i] * 0.7; this.R[at + i - skip] += c[i] * 0.7; } } // 5.1: fold the centre (speech) in
      this.len = need;
    }
  }
  at(ch, sec) { const x = sec * this.sr - this.base, i = Math.floor(x), d = ch ? this.R : this.L; if (i < 0 || i + 1 >= this.len) return 0; const f = x - i; return d[i] + (d[i + 1] - d[i]) * f; }
  close() { this.it?.return?.().catch?.(() => {}); this.it = null; }
}
/** Hook a cleaned copy of the sound onto its file. */
export async function attachClean(m, blob) { const input = new MB.Input({ source: new MB.BlobSource(blob), formats: MB.ALL_FORMATS }), a = await input.getPrimaryAudioTrack(); m.clean = { a, blob, rate: await a.getSampleRate() }; }
/** Original and cleaned sound together; `amount()` says how much of the cleaned one to use. */
export class CleanReader {
  constructor(m, amount) { this.o = new AudioReader(m); this.c = new AudioReader(m.clean); this.amount = amount; this.k = 1; }
  async ensure(a, b) { this.k = this.amount(); await Promise.all([this.k < 1 && this.o.ensure(a, b), this.c.ensure(a, b)]); }
  at(ch, s) { return this.k < 1 ? this.c.at(ch, s) * this.k + this.o.at(ch, s) * (1 - this.k) : this.c.at(ch, s); }
  close() { this.o.close(); this.c.close(); }
}
export { MB };
