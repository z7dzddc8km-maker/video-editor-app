// Writes the finished file: decode → draw → encode, frame by frame, on this computer.
import { P, S, media, duration, srcTime } from './state.js';
import { VideoReader, canvas, MB } from './media.js';
import { needs, drawFrame, loadFonts } from './render.js';
import { Mixer, SR } from './audio.js';
import { cutMask, loadCutout, forgetMasks } from './cutout.js';

export const SIZES = { 720: '720p', 1080: '1080p (HD)', 1440: '1440p', 2160: '4K' };
export const outSize = short => { const p = P(), k = short / Math.min(p.w, p.h), e = v => Math.max(2, Math.round(v * k / 2) * 2); return [e(p.w), e(p.h)]; };
const BPP = { small: .045, good: .09, best: .17 };
export const bitrate = (w, h, fps, q) => Math.round(Math.max(6e5, w * h * Math.min(fps, 60) * BPP[q] * (fps > 40 ? .8 : 1)));
const ACTX = () => new OfflineAudioContext(2, 1, SR);
export async function frameNow(t, W, H, rs = new Map()) { // exact frames for a time
  const map = new Map(), used = new Set();
  for (const { c, l } of needs(t)) { const m = media.get(c.media); if (!m) continue; used.add(c.id); let img = m.image;
    if (c.kind === 'video') { let r = rs.get(c.id); if (!r) { r = new VideoReader(m, Math.max(W, H) * Math.max(1, Math.min(3, Math.max(c.scale, ...c.kf.map(k => k.scale)))) * (c.fit === 'fill' ? 2 : 1)); rs.set(c.id, r); } img = await r.frameAt(srcTime(c, l), c.reverse); }
    if (img) map.set(c.id, { img, mask: c.cutout ? cutMask('x' + c.id, img, true) : null }); }
  for (const [id, r] of rs) if (!used.has(id)) { r.close(); rs.delete(id); } return map;
}
/** opts: {short, fps, quality, format:'mp4'|'webm'|'m4a', from, to}. Resolves {blob, name, silent}. */
export async function exportVideo(opts, onProgress, signal) {
  const { fps, format } = opts, [W, H] = outSize(opts.short), from = opts.from || 0, to = opts.to || duration(), total = to - from, only = format === 'm4a';
  if (!(total > 0)) throw new Error('There is nothing on the timeline to export yet.');
  await loadFonts(); if (P().clips.some(c => c.cutout)) await loadCutout(); forgetMasks();
  const out = new MB.Output({ format: format === 'webm' ? new MB.WebMOutputFormat() : new MB.Mp4OutputFormat({ fastStart: 'in-memory' }), target: new MB.BufferTarget({}) });
  const cv = canvas(W, H), ctx = cv.getContext('2d', { alpha: false }); let vs, as; const rate = bitrate(W, H, fps, opts.quality);
  if (!only) {
    const codec = await MB.getFirstEncodableVideoCodec(format === 'webm' ? ['vp9', 'vp8'] : ['avc'], { width: W, height: H, bitrate: rate });
    if (!codec) throw new Error(format === 'webm' ? 'This browser can’t make WebM files at this size.' : 'This browser can’t make MP4 files at this size. Try 1080p or 720p, choose WebM, or use the latest Chrome or Edge.');
    vs = new MB.CanvasSource(cv, { codec, bitrate: rate, keyFrameInterval: 2, latencyMode: 'quality' }); out.addVideoTrack(vs, { frameRate: fps });
  }
  const wants = format === 'webm' ? 'opus' : 'aac', br = 192000;
  if (wants === 'aac' && !(await MB.canEncodeAudio('aac', { numberOfChannels: 2, sampleRate: SR, bitrate: br }))) { const { registerAacEncoder } = await import('../lib/aac-encoder.min.mjs'); registerAacEncoder(); }
  as = new MB.AudioBufferSource({ codec: wants, bitrate: br }); out.addAudioTrack(as);
  const mix = new Mixer(), rs = new Map(), ab = ACTX(), n = only ? 0 : Math.max(1, Math.round(total * fps)), began = performance.now(); let aT = 0;
  const audioTo = async t => { while (aT < Math.min(t, total) - 1e-6) { const len = Math.min(SR, Math.round((total - aT) * SR)); if (len <= 0) break; const [L, R] = await mix.render(from + aT, len), b = ab.createBuffer(2, len, SR); b.copyToChannel(L, 0); b.copyToChannel(R, 1); await as.add(b); aT += len / SR; } };
  const stop = () => { if (signal?.aborted) throw new DOMException('Stopped', 'AbortError'); };
  try {
    await out.start();
    const say = f => { const el = (performance.now() - began) / 1000; onProgress?.(f, f > .02 ? el / f - el : null, cv); };
    if (only) while (aT < total - 1e-6) { stop(); await audioTo(aT + 1); say(aT / total); await new Promise(r => setTimeout(r)); }
    else for (let i = 0; i < n; i++) {
      stop(); const t = from + i / fps; if (i % fps === 0) await audioTo(i / fps + 1);
      drawFrame(ctx, W, H, Math.min(t + 1e-5, to - 1e-4), await frameNow(t + 1e-5, W, H, rs)); await vs.add(i / fps, 1 / fps);
      if (i % 5 === 0) { say(i / n); await yieldNow(); }
    }
    await audioTo(total); stop(); await out.finalize(); onProgress?.(1, 0, cv);
    const type = format === 'webm' ? 'video/webm' : only ? 'audio/mp4' : 'video/mp4';
    return { blob: new Blob([out.target.buffer], { type }), ext: format, secs: (performance.now() - began) / 1000 };
  } catch (e) { try { if (out.state !== 'finalized') await out.cancel(); } catch {} throw e; }
  finally { mix.close(); for (const r of rs.values()) r.close(); forgetMasks(); }
}
const ch = new MessageChannel(), q = []; ch.port1.onmessage = () => q.shift()?.(); // not slowed down in background tabs, unlike setTimeout
const yieldNow = () => new Promise(r => { q.push(r); ch.port2.postMessage(0); });
export async function snapshot(t, W, H) { const cv = canvas(W, H), rs = new Map(); await loadFonts(); drawFrame(cv.getContext('2d'), W, H, t, await frameNow(t, W, H, rs)); for (const r of rs.values()) r.close(); return cv; }

let saver; export const saverReady = (async () => { try { saver = window.claude?.use ? await window.claude.use('downloads') : null; } catch { saver = null; } })();
/** Hand a file to the person. Must be called from a click. Returns 'saved', 'declined' or throws. */
export async function save(blob, name) {
  if (window.claude?.use) await Promise.race([saverReady, new Promise(r => setTimeout(r, 4000))]);
  if (saver) { try { await saver.save({ filename: name, data: blob }); return 'saved'; } catch (e) { if (e.code === 'declined') return 'declined'; if (e.code === 'rate_limited') throw new Error('A save prompt is already open. Answer it, or wait a moment and try again.'); if (e.code === 'too_large') throw new Error('This file is too large to save here. Export at a smaller size.'); if (e.code === 'host_unavailable') throw new Error('This app can’t save files. Open the editor in a web browser on a computer to save your video.'); throw new Error('The file couldn’t be saved here. Try again, or open the editor in Chrome on a computer.'); } }
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); return 'saved';
}
