// Draws one finished frame. The preview and the export both call drawFrame, so what you see is what you save.
import { P, S, media, onTrack, end, transDur, prevAdjacent, srcTime, poseAt, clamp } from './state.js';
import { process, transition, blurred } from './fx.js';
import { canvas } from './media.js';

/** Which clips show at time t: [{clip, local, trans?}] per track, bottom track first. */
export function visible(t) {
  const out = [];
  for (const tr of [...P().tracks].reverse()) {
    if (tr.kind !== 'visual' || tr.hidden) continue;
    const c = onTrack(tr.id).find(k => t >= k.start - 1e-6 && t < end(k) - 1e-6); if (!c) continue;
    const d = transDur(c);
    if (d && t < c.start + d) { const a = prevAdjacent(c); out.push({ a: a && { c: a, l: t - a.start }, b: { c, l: t - c.start }, p: clamp((t - c.start) / d, 0, 1), type: c.trans.type }); }
    else out.push({ b: { c, l: t - c.start } });
  }
  return out;
}
export const needs = t => visible(t).flatMap(v => [v.a, v.b]).filter(x => x && (x.c.kind === 'video' || x.c.cutout));

const layers = [0, 1].map(() => canvas(2, 2)), tmp = canvas(2, 2);
const BL = { normal: 'source-over', screen: 'screen', multiply: 'multiply', overlay: 'overlay', add: 'lighter', softlight: 'soft-light', difference: 'difference' };
export const BLENDS = { normal: 'Normal', screen: 'Screen', multiply: 'Multiply', overlay: 'Overlay', add: 'Add light', softlight: 'Soft light', difference: 'Difference' };

/** frames: Map clipId -> {img, mask} for videos and cut-outs. */
export function drawFrame(ctx, W, H, t, frames) {
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  ctx.fillStyle = P().bg; ctx.fillRect(0, 0, W, H);
  for (const v of visible(t)) {
    if (!v.type) { drawClip(ctx, W, H, v.b, frames, t); continue; }
    [v.a, v.b].forEach((x, i) => { const L = layers[i]; if (L.width !== W || L.height !== H) { L.width = W; L.height = H; } const g = L.getContext('2d'); g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1; g.clearRect(0, 0, W, H); if (x) drawClip(g, W, H, x, frames, t, true); });
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 1; ctx.globalCompositeOperation = BL[v.b.c.blend] || 'source-over';
    ctx.drawImage(transition(v.type, layers[0], layers[1], v.p), 0, 0, W, H);
  }
  ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1; ctx.setTransform(1, 0, 0, 1, 0, 0);
}

const out3 = u => 1 - Math.pow(1 - u, 3), back = u => 1 + 2.7 * Math.pow(u - 1, 3) + 1.7 * Math.pow(u - 1, 2);
const bounce = u => { const n = 7.5625, d = 2.75; return u < 1 / d ? n * u * u : u < 2 / d ? n * (u -= 1.5 / d) * u + .75 : u < 2.5 / d ? n * (u -= 2.25 / d) * u + .9375 : n * (u -= 2.625 / d) * u + .984375; };
export const ANIMS = { fade: 'Fade', up: 'Slide up', down: 'Slide down', left: 'Slide left', right: 'Slide right', zoom: 'Zoom', pop: 'Pop', bounce: 'Bounce', spin: 'Spin', flip: 'Flip', type: 'Typewriter', blur: 'Focus' };
export const MOTIONS = { '': 'None', in: 'Slow zoom in', out: 'Slow zoom out', left: 'Pan left', right: 'Pan right', up: 'Pan up', down: 'Pan down', drift: 'Drift' };
/** Position of a clip at local time l, with keyframes, entrance/exit animation, motion and shaky effects all applied. */
export function finalPose(c, l) {
  const p = { ...poseAt(c, l), sx: 1, type: 1, blur: 0 }; const u = clamp(l / c.dur, 0, 1);
  const one = (a, v, sign) => { // v runs 0 (away) .. 1 (in place)
    const e = out3(v);
    switch (a) {
      case 'fade': p.op *= v; break; case 'up': p.y += sign * (1 - e) * .35; p.op *= Math.min(1, v * 2); break; case 'down': p.y -= sign * (1 - e) * .35; p.op *= Math.min(1, v * 2); break;
      case 'left': p.x += sign * (1 - e) * .6; p.op *= Math.min(1, v * 2); break; case 'right': p.x -= sign * (1 - e) * .6; p.op *= Math.min(1, v * 2); break;
      case 'zoom': p.scale *= .3 + .7 * e; p.op *= v; break; case 'pop': p.scale *= Math.max(0, back(v)); break; case 'bounce': p.y -= (1 - bounce(v)) * .6; break;
      case 'spin': p.rot += (1 - e) * -270; p.scale *= Math.max(.001, e); p.op *= v; break; case 'flip': p.sx *= Math.cos((1 - e) * Math.PI / 2); break;
      case 'type': p.type = v; break; case 'blur': p.blur = 1 - v; p.op *= Math.min(1, v * 1.5); break;
    }
  };
  const still = S.calm && S.sel.has(c.id), ai = still ? null : c.animIn, ao = still ? null : c.animOut; // paused and selected: show it fully in place
  if (ai?.type && l < ai.dur) one(ai.type, clamp(l / Math.min(ai.dur, c.dur), 0, 1), 1);
  if (ao?.type && l > c.dur - ao.dur) one(ao.type, clamp((c.dur - l) / Math.min(ao.dur, c.dur), 0, 1), -1);
  const M = .14; switch (c.motion) { case 'in': p.scale *= 1 + M * u; break; case 'out': p.scale *= 1 + M * (1 - u); break; case 'left': p.scale *= 1 + M; p.x += (.5 - u) * M; break; case 'right': p.scale *= 1 + M; p.x -= (.5 - u) * M; break; case 'up': p.scale *= 1 + M; p.y += (.5 - u) * M; break; case 'down': p.scale *= 1 + M; p.y -= (.5 - u) * M; break; case 'drift': p.scale *= 1.08 + .04 * Math.sin(l * .6); p.x += .012 * Math.sin(l * .9); p.y += .012 * Math.cos(l * .7); break; }
  const f = c.fx || {}; if (f.shake) { const s = f.shake * .02; p.x += s * (Math.sin(l * 47) + Math.sin(l * 31.7)) / 2; p.y += s * (Math.cos(l * 41) + Math.sin(l * 53.3)) / 2; p.scale *= 1 + s * 1.5; }
  if (f.zoomp) p.scale *= 1 + f.zoomp * .14 * Math.pow(Math.max(0, 1 - (l * 2 % 1) * 2.2), 2);
  return p;
}
/** Untransformed size of a clip on a W×H frame. */
export function boxOf(c, W, H) {
  if (c.kind === 'text') return textBox(c, W, H);
  if (c.kind === 'shape') { const s = Math.min(W, H) * .3; return { w: s * (c.shape.w || 1), h: s * (c.shape.h || 1) }; }
  const m = media.get(c.media), cr = c.crop || { l: 0, t: 0, r: 0, b: 0 }, mw = (m?.w || 16) * (1 - cr.l - cr.r), mh = (m?.h || 9) * (1 - cr.t - cr.b);
  const k = c.fit === 'fill' ? Math.max(W / mw, H / mh) : Math.min(W / mw, H / mh); return { w: mw * k, h: mh * k };
}
function drawClip(ctx, W, H, { c, l }, frames, t, inTrans) {
  const p = finalPose(c, l), b = boxOf(c, W, H); if (p.op <= .002) return;
  const place = g => { g.setTransform(1, 0, 0, 1, 0, 0); g.translate(W / 2 + p.x * W, H / 2 + p.y * H); g.rotate(p.rot * Math.PI / 180); g.scale(p.scale * p.sx * (c.flipH ? -1 : 1), p.scale * (c.flipV ? -1 : 1)); };
  ctx.globalAlpha = clamp(p.op, 0, 1); ctx.globalCompositeOperation = inTrans ? 'source-over' : BL[c.blend] || 'source-over';
  if (c.kind === 'text') { place(ctx); drawText(ctx, c, W, H, l, p.type, b); return; }
  if (c.kind === 'shape' && c.shape.type.startsWith('hide')) { hideBox(ctx, c, p, b, W, H); return; }
  if (c.kind === 'shape') { place(ctx); drawShape(ctx, c.shape, b.w, b.h); return; }
  const m = media.get(c.media), fr = frames?.get(c.id); let img = m?.kind === 'image' ? m.image : fr?.img;
  if (!img) { if (!m) { place(ctx); ctx.fillStyle = '#4a2430'; ctx.fillRect(-b.w / 2, -b.h / 2, b.w, b.h); ctx.fillStyle = '#fff'; ctx.font = `600 ${H * .035}px Instrument Sans,sans-serif`; ctx.textAlign = 'center'; ctx.fillText('Missing file: ' + (c.name || ''), 0, 0); } return; }
  if (c.bgBlur) { const s = blurred(img, .9), k = Math.max(W / s.width, H / s.height) * 1.1; ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.imageSmoothingQuality = 'high'; ctx.drawImage(s, (W - s.width * k) / 2, (H - s.height * k) / 2, s.width * k, s.height * k); ctx.fillStyle = 'rgba(0,0,0,.22)'; ctx.fillRect(0, 0, W, H); }
  const eff = p.blur ? { ...c, fx: { ...c.fx, blur: Math.max(c.fx?.blur || 0, p.blur) } } : c;
  const s = process(img, eff, l, c.cutout ? fr?.mask : null), cr = c.crop || { l: 0, t: 0, r: 0, b: 0 };
  place(ctx); ctx.imageSmoothingQuality = 'high'; const st = c.stab && m.stab ? stabAt(m, srcTime(c, l), c.stab) : null;
  if (st) { ctx.save(); ctx.beginPath(); ctx.rect(-b.w / 2, -b.h / 2, b.w, b.h); ctx.clip(); ctx.translate(st.x * b.w, st.y * b.h); ctx.scale(st.z, st.z); }
  if (c.round) { const r = Math.min(b.w, b.h) / 2 * c.round; ctx.save(); ctx.beginPath(); ctx.roundRect(-b.w / 2, -b.h / 2, b.w, b.h, r); ctx.clip(); }
  ctx.drawImage(s, cr.l * s.width, cr.t * s.height, s.width * (1 - cr.l - cr.r), s.height * (1 - cr.t - cr.b), -b.w / 2, -b.h / 2, b.w, b.h);
  if (c.round) ctx.restore(); if (st) ctx.restore();
}

/** Correction for camera shake at a media time: the smoothed path minus the real one. */
export function stabAt(m, t, amt) {
  const S = m.stab, key = Math.round(amt * 100); S.memo ||= {};
  const k = S.memo[key] ||= (() => { const r = Math.max(2, Math.round((.25 + amt * 1.5) / S.step)), sm = d => d.map((_, i) => { let s = 0, w = 0; for (let j = -r; j <= r; j++) { const q = d[Math.min(d.length - 1, Math.max(0, i + j))], g = Math.exp(-4.5 * j * j / (r * r)); s += q * g; w += g; } return s / w - d[i]; });
    const lim = .02 + amt * .08, x = sm(S.x).map(v => clamp(v, -lim, lim)), y = sm(S.y).map(v => clamp(v, -lim, lim)); const mx = Math.max(...x.map(Math.abs), ...y.map(Math.abs)); return { x, y, z: 1 + mx * 2.05 }; })();
  const f = clamp((t - S.t0) / S.step, 0, k.x.length - 1.001), i = Math.floor(f), u = f - i, at = d => d[i] + ((d[i + 1] ?? d[i]) - d[i]) * u; return { x: at(k.x), y: at(k.y), z: k.z };
}
const hc = [canvas(2, 2), canvas(2, 2)];
function hideBox(g, c, p, b, W, H) { // blur or pixelate whatever is underneath
  const w = b.w * p.scale, h = b.h * p.scale, cx = W / 2 + p.x * W, cy = H / 2 + p.y * H, R = Math.hypot(w, h) / 2 + 2, x0 = Math.max(0, Math.floor(cx - R)), y0 = Math.max(0, Math.floor(cy - R)), x1 = Math.min(W, Math.ceil(cx + R)), y1 = Math.min(H, Math.ceil(cy + R)); if (x1 - x0 < 2 || y1 - y0 < 2) return;
  const S0 = hc[0], amt = c.shape.amt ?? .6, bw = x1 - x0, bh = y1 - y0; let src;
  if (c.shape.type === 'hidepixel') { const cell = Math.max(2, Math.min(W, H) * (.008 + amt * .05)); const nw = Math.max(1, Math.round(bw / cell)), nh = Math.max(1, Math.round(bh / cell)); S0.width = nw; S0.height = nh; const q = S0.getContext('2d'); q.imageSmoothingQuality = 'high'; q.drawImage(g.canvas, x0, y0, bw, bh, 0, 0, nw, nh); src = S0; }
  else { S0.width = bw; S0.height = bh; S0.getContext('2d').drawImage(g.canvas, x0, y0, bw, bh, 0, 0, bw, bh); src = blurred(S0, .15 + amt * .85 * Math.min(1, 400 / Math.min(bw, bh) + .4)); }
  g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.translate(cx, cy); g.rotate(p.rot * Math.PI / 180); g.beginPath(); if (c.shape.oval) g.ellipse(0, 0, w / 2, h / 2, 0, 0, 7); else g.rect(-w / 2, -h / 2, w, h); g.clip(); g.setTransform(1, 0, 0, 1, 0, 0); g.imageSmoothingEnabled = c.shape.type !== 'hidepixel'; g.drawImage(src, x0, y0, bw, bh); g.restore(); g.imageSmoothingEnabled = true;
}

/* ---------- text ---------- */
export const FONTS = ['Instrument Sans', 'Anton', 'Bebas Neue', 'Montserrat', 'Poppins', 'Oswald', 'Archivo Black', 'Playfair Display', 'DM Serif Display', 'Lobster', 'Pacifico', 'Caveat', 'Permanent Marker', 'Bangers', 'Press Start 2P', 'Special Elite', 'Georgia', 'Arial'];
export const textStyle = o => ({ str: 'Your text', font: 'Montserrat', size: 90, bold: true, italic: false, align: 'center', color: '#ffffff', stroke: '', strokeW: 0, shadow: .5, box: '', boxOp: .8, boxR: .25, line: 1.12, space: 0, wrap: .86, hl: '', hlMode: '', caps: false, ...o });
const mctx = canvas(4, 4).getContext('2d'), cache = new WeakMap();
const fontOf = (s, px) => `${s.italic ? 'italic ' : ''}${s.bold ? 800 : 400} ${px}px "${s.font}", "Instrument Sans", "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif`;
let fontTick = 0; export const fontsChanged = () => { fontTick++; };
export async function loadFonts(list = P().clips.filter(c => c.kind === 'text')) {
  await Promise.all(list.map(c => document.fonts.load(fontOf(c.text, 40), c.text.str).catch(() => {}))); fontsChanged();
}
function layout(c, W, H) {
  const s = c.text, key = [JSON.stringify(s), W, H, fontTick, c.words?.length].join(), hit = cache.get(c); if (hit?.key === key) return hit;
  const px = s.size * Math.min(W, H) / 1080, max = W * s.wrap; mctx.font = fontOf(s, px); mctx.letterSpacing = s.space * px / 100 + 'px';
  const str = s.caps ? s.str.toUpperCase() : s.str, lines = []; let wi = 0;
  for (const para of str.split('\n')) { let row = [], w = 0; const sp = mctx.measureText(' ').width;
    for (const word of para.split(/ +/).filter(Boolean)) { const ww = mctx.measureText(word).width; if (row.length && w + sp + ww > max) { lines.push({ row, w }); row = []; w = 0; } row.push({ s: word, x: row.length ? w + sp : 0, w: ww, i: wi++ }); w = row.at(-1).x + ww; }
    lines.push({ row, w }); }
  const bw = Math.max(px * .5, ...lines.map(l => l.w)), lh = px * s.line, pad = s.box ? px * .32 : px * .12;
  const r = { key, px, lines, bw, lh, pad, w: bw + pad * 2, h: lh * lines.length + pad * (s.box ? 1.3 : 1) * 2 * .8, n: str.replace(/\s/g, '').length, words: wi }; cache.set(c, r); return r;
}
export function textBox(c, W, H) { const l = layout(c, W, H); return { w: l.w, h: l.h }; }
const rgba = (h, a) => `rgba(${parseInt(h.slice(1, 3), 16)},${parseInt(h.slice(3, 5), 16)},${parseInt(h.slice(5, 7), 16)},${a})`;
function drawText(g, c, W, H, l, typed, b) {
  const s = c.text, L = layout(c, W, H), px = L.px; g.font = fontOf(s, px); g.letterSpacing = s.space * px / 100 + 'px'; g.textBaseline = 'middle'; g.textAlign = 'left'; g.lineJoin = 'round';
  if (s.box) { g.fillStyle = rgba(s.box, s.boxOp); g.beginPath(); g.roundRect(-L.w / 2, -L.h / 2, L.w, L.h, s.boxR * Math.min(L.h, px * 1.6)); g.fill(); }
  let left = typed < 1 ? Math.floor(L.n * typed) : Infinity; const top = -L.lh * L.lines.length / 2;
  let active = -1; if (s.hl && c.words?.length) for (let i = 0; i < c.words.length; i++) if (l >= c.words[i].t - .02) active = i;
  L.lines.forEach((ln, li) => { const x0 = s.align === 'left' ? -L.bw / 2 : s.align === 'right' ? L.bw / 2 - ln.w : -ln.w / 2, y = top + L.lh * (li + .5);
    for (const pass of [0, 1]) { let rem = left;
      for (const w of ln.row) { if (rem <= 0) break; const chars = [...w.s], str = chars.length > rem ? chars.slice(0, rem).join('') : w.s; const x = x0 + w.x, isA = w.i === active, was = active >= 0 && w.i <= active;
        if (c.words && s.hlMode === 'build' && !was) { rem -= chars.length; continue; }
        if (pass === 0) {
          if (isA && s.hlMode === 'box') { g.shadowColor = 'transparent'; g.fillStyle = s.hl; g.beginPath(); g.roundRect(x - px * .12, y - px * .56, w.w + px * .24, px * 1.12, px * .18); g.fill(); }
          if (s.shadow) { g.shadowColor = `rgba(0,0,0,${s.shadow})`; g.shadowBlur = px * .16; g.shadowOffsetY = px * .05; }
          if (s.stroke && s.strokeW) { g.strokeStyle = s.stroke; g.lineWidth = px * s.strokeW * .02; g.strokeText(str, x, y); } else if (s.shadow) { g.fillStyle = s.color; g.fillText(str, x, y); }
          g.shadowColor = 'transparent'; g.shadowBlur = 0; g.shadowOffsetY = 0;
        } else { g.fillStyle = (s.hlMode === 'color' && isA) || (s.hlMode === 'fill' && was) ? s.hl : s.color; g.fillText(str, x, y); }
        rem -= chars.length; }
      if (pass) left = left === Infinity ? left : Math.max(0, left - ln.row.reduce((n, w) => n + [...w.s].length, 0)); }
  });
  g.letterSpacing = '0px';
}

/** Text on a picture that is not part of the video, such as a cover. */
export function paintText(g, c, W, H) { const b = textBox(c, W, H); g.setTransform(1, 0, 0, 1, W / 2 + c.x * W, H / 2 + c.y * H); g.rotate(c.rot * Math.PI / 180); drawText(g, c, W, H, 1e6, 1, b); g.setTransform(1, 0, 0, 1, 0, 0); return b; }

/* ---------- shapes ---------- */
export const SHAPES = { rect: 'Rectangle', round: 'Rounded box', circle: 'Circle', ring: 'Ring', arrow: 'Arrow', line: 'Line', star: 'Star', heart: 'Heart', bubble: 'Speech bubble', burst: 'Burst', check: 'Tick', cross: 'Cross' };
export function shapePath(g, type, w, h) {
  const p = new Path2D(), a = w / 2, b = h / 2, poly = (n, f) => { for (let i = 0; i < n; i++) { const [r, th] = f(i); p[i ? 'lineTo' : 'moveTo'](Math.cos(th) * a * r, Math.sin(th) * b * r); } p.closePath(); };
  switch (type) {
    case 'rect': p.rect(-a, -b, w, h); break; case 'round': p.roundRect(-a, -b, w, h, Math.min(w, h) * .22); break; case 'circle': p.ellipse(0, 0, a, b, 0, 0, 7); break;
    case 'ring': p.ellipse(0, 0, a, b, 0, 0, 7); p.ellipse(0, 0, a * .82, b * .82, 0, 7, 0, true); break; case 'line': p.roundRect(-a, -b * .08, w, h * .08, h * .04); break;
    case 'arrow': [[-1, -.22], [.25, -.22], [.25, -.7], [1, 0], [.25, .7], [.25, .22], [-1, .22]].forEach(([x, y], i) => p[i ? 'lineTo' : 'moveTo'](x * a, y * b)); p.closePath(); break;
    case 'star': poly(10, i => [i % 2 ? .45 : 1, -Math.PI / 2 + i * Math.PI / 5]); break; case 'burst': poly(28, i => [i % 2 ? .78 : 1, i * Math.PI / 14]); break;
    case 'heart': p.moveTo(0, b * .95); p.bezierCurveTo(-a * 1.9, -b * .2, -a * .75, -b * 1.5, 0, -b * .45); p.bezierCurveTo(a * .75, -b * 1.5, a * 1.9, -b * .2, 0, b * .95); break;
    case 'bubble': p.roundRect(-a, -b, w, h * .8, h * .2); p.moveTo(-a * .05, b * .55); p.lineTo(-a * .6, b); p.lineTo(-a * .5, b * .55); p.closePath(); break;
    case 'check': [[-.9, .05], [-.6, -.25], [-.25, .15], [.6, -.75], [.9, -.45], [-.25, .8]].forEach(([x, y], i) => p[i ? 'lineTo' : 'moveTo'](x * a, y * b)); p.closePath(); break;
    case 'cross': [[-.3, 0], [-.9, -.6], [-.6, -.9], [0, -.3], [.6, -.9], [.9, -.6], [.3, 0], [.9, .6], [.6, .9], [0, .3], [-.6, .9], [-.9, .6]].forEach(([x, y], i) => p[i ? 'lineTo' : 'moveTo'](x * a, y * b)); p.closePath(); break;
  }
  return p;
}
function drawShape(g, s, w, h) { const p = shapePath(g, s.type, w, h); if (s.fill) { g.fillStyle = s.fill; g.fill(p); } if (s.stroke && s.strokeW) { g.strokeStyle = s.stroke; g.lineWidth = Math.min(w, h) * s.strokeW * .01; g.lineJoin = 'round'; g.stroke(p); } }
