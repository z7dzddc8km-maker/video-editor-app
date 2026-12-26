// Looks at the picture itself: steadies shaky footage and follows a moving object.
import { P, srcTime, end, clamp, onTrack, media, poseAt } from './state.js';
import { MB, VideoReader, canvas } from './media.js';
import { boxOf } from './render.js';

const gray = (ctx, w, h) => { const d = ctx.getImageData(0, 0, w, h).data, g = new Float32Array(w * h); for (let i = 0; i < g.length; i++) g[i] = d[i * 4] * .3 + d[i * 4 + 1] * .59 + d[i * 4 + 2] * .11; return g; };
/** Measure camera movement through the whole video. Saves the path on the media item. */
export async function analyseShake(m, onProgress) {
  if (m.stab) return m.stab; const w = 160, h = Math.max(16, Math.round(160 * m.h / m.w)), src = m.proxy || m, sink = new MB.CanvasSink(src.v, { width: w, height: h, fit: 'fill', poolSize: 2 });
  const step = 1 / clamp(m.fps || 30, 12, 30), n = Math.max(2, Math.floor(m.dur / step)), cv = canvas(w, h), cx = cv.getContext('2d', { willReadFrequently: true }); let prev = null, X = 0, Y = 0, lx = 0, ly = 0, i = 0; const x = [0], y = [0];
  const ts = (function* () { for (let k = 0; k < n; k++) yield src.t0 + k * step; })();
  for await (const f of sink.canvasesAtTimestamps(ts)) {
    if (f) { cx.drawImage(f.canvas, 0, 0); const g = gray(cx, w, h); if (prev) { const [dx, dy] = shift(prev, g, w, h, lx, ly); lx = dx; ly = dy; X += dx / w; Y += dy / h; x.push(X); y.push(Y); } prev = g; } else if (prev) { x.push(X); y.push(Y); }
    if (i++ % 15 === 0) { onProgress?.(i / n); await new Promise(r => setTimeout(r)); }
  }
  return (m.stab = { t0: src.t0, step, x, y });
}
/** How far b has moved from a, in pixels, by comparing a grid of points and refining below one pixel. */
function shift(a, b, w, h, gx, gy) {
  const R = 10, mx = R + 2; const cost = (dx, dy) => { let s = 0, n = 0; for (let y = mx; y < h - mx; y += 3) for (let x = mx; x < w - mx; x += 3) { const d = Math.abs(a[y * w + x] - b[(y + dy) * w + x + dx]); s += Math.min(d, 40); n++; } return s / n; };
  let bx = clamp(Math.round(gx), -R, R), by = clamp(Math.round(gy), -R, R), best = cost(bx, by); const z = cost(0, 0); if (z <= best) { best = z; bx = by = 0; }
  for (let st = 4; st >= 1; st >>= 1) for (let go = true, k = 0; go && k < 8; k++) { go = false; for (const [ox, oy] of [[st, 0], [-st, 0], [0, st], [0, -st], [st, st], [-st, -st], [st, -st], [-st, st]]) { const nx = bx + ox, ny = by + oy; if (Math.abs(nx) > R || Math.abs(ny) > R) continue; const c = cost(nx, ny); if (c < best) { best = c; bx = nx; by = ny; go = true; } } }
  const par = (l, c, r) => { const d = l - 2 * c + r; return d > 1e-6 ? clamp((l - r) / (2 * d), -.5, .5) : 0; };
  const fx = Math.abs(bx) < R ? par(cost(bx - 1, by), best, cost(bx + 1, by)) : 0, fy = Math.abs(by) < R ? par(cost(bx, by - 1), best, cost(bx, by + 1)) : 0; return [bx + fx, by + fy];
}

/** Follow what is under (px,py) (0..1 of the frame) at project time t. Writes keyframes on clip c. Returns how long it held on. */
export async function follow(c, px, py, t, onProgress) {
  const under = [...P().tracks].reverse().flatMap(tr => (tr.kind === 'visual' && !tr.hidden ? onTrack(tr.id) : [])).filter(k => k.kind === 'video' && k.id !== c.id && t >= k.start && t < end(k)).pop();
  if (!under) throw new Error('Put this over a video first, then pick what to follow in the picture.');
  const m = media.get(under.media), H0 = 180, W0 = Math.round(H0 * m.w / m.h), rd = new VideoReader(m, Math.max(H0, W0), true), cv = canvas(W0, H0), g = cv.getContext('2d', { willReadFrequently: true });
  const toImg = (x, y, l) => { const p = poseAt(under, l), b = boxOf(under, P().w, P().h), dx = (x - .5 - p.x) * P().w, dy = (y - .5 - p.y) * P().h, r = -p.rot * Math.PI / 180, cr = under.crop || { l: 0, t: 0, r: 0, b: 0 }; let u = (dx * Math.cos(r) - dy * Math.sin(r)) / p.scale / b.w, v = (dx * Math.sin(r) + dy * Math.cos(r)) / p.scale / b.h; if (under.flipH) u = -u; if (under.flipV) v = -v; return [cr.l + (u + .5) * (1 - cr.l - cr.r), cr.t + (v + .5) * (1 - cr.t - cr.b)]; };
  const toFrame = (x, y, l) => { const p = poseAt(under, l), b = boxOf(under, P().w, P().h), r = p.rot * Math.PI / 180, cr = under.crop || { l: 0, t: 0, r: 0, b: 0 }; let u = ((x - cr.l) / (1 - cr.l - cr.r) - .5) * b.w * p.scale, v = ((y - cr.t) / (1 - cr.t - cr.b) - .5) * b.h * p.scale; if (under.flipH) u = -u; if (under.flipV) v = -v; return [p.x + (u * Math.cos(r) - v * Math.sin(r)) / P().w, p.y + (u * Math.sin(r) + v * Math.cos(r)) / P().h]; };
  const S = 11, R = 16, grab = async l => { g.drawImage(await rd.frameAt(srcTime(under, l), under.reverse), 0, 0, W0, H0); return gray(g, W0, H0); };
  const patch = (im, x, y) => { const o = new Float32Array((2 * S + 1) ** 2); let k = 0, s = 0; for (let j = -S; j <= S; j++) for (let i = -S; i <= S; i++) { const v = im[clamp(y + j, 0, H0 - 1) * W0 + clamp(x + i, 0, W0 - 1)]; o[k++] = v; s += v; } s /= k; let e = 0; for (let i = 0; i < k; i++) { o[i] -= s; e += o[i] * o[i]; } e = Math.sqrt(e) + 1e-3; for (let i = 0; i < k; i++) o[i] /= e; return o; };
  const run = async (dir) => { const out = []; let l = t - under.start, im = await grab(l), [ix, iy] = toImg(px, py, l), x = Math.round(ix * W0), y = Math.round(iy * H0), T = patch(im, x, y), first = T, vx = 0, vy = 0, bad = 0; const step = 1 / 15, stop = dir > 0 ? Math.min(end(c), end(under)) : Math.max(c.start, under.start), n0 = Math.abs(stop - t) / step;
    for (let i = 1; i <= n0; i++) { const tt = t + dir * i * step; l = tt - under.start; im = await grab(l); let best = -1, bx = x, by = y; const cx = Math.round(x + vx), cy = Math.round(y + vy);
      const score = (nx, ny) => { const q = patch(im, nx, ny); let a = 0, b = 0; for (let k = 0; k < q.length; k++) { a += q[k] * T[k]; b += q[k] * first[k]; } return a * .65 + b * .35; };
      const tryAt = (nx, ny) => { if (nx < 0 || ny < 0 || nx >= W0 || ny >= H0) return; const s = score(nx, ny) - Math.hypot(nx - cx, ny - cy) * .002; if (s > best) { best = s; bx = nx; by = ny; } };
      for (let dy = -R; dy <= R; dy += 3) for (let dx = -R; dx <= R; dx += 3) tryAt(cx + dx, cy + dy); const [ax, ay] = [bx, by]; for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) tryAt(ax + dx, ay + dy);
      if (best < .45) { if (++bad > 6) break; vx *= .8; vy *= .8; continue; } bad = 0; vx = vx * .4 + (bx - x) * .6; vy = vy * .4 + (by - y) * .6; x = bx; y = by; if (best > .75) { const N = patch(im, x, y); T = T.map((v, k) => v * .85 + N[k] * .15); }
      out.push([tt, ...toFrame((x + .5) / W0, (y + .5) / H0, l)]); if (i % 5 === 0) { onProgress?.(i / n0); await new Promise(r => setTimeout(r)); } }
    return out; };
  const fwd = await run(1), bwd = t - c.start > .1 ? await run(-1) : []; rd.close();
  const pts = [...bwd.reverse(), [t, px - .5, py - .5], ...fwd]; if (pts.length < 3) throw new Error('Couldn’t get a grip on that spot. Pick a point with a clear edge or pattern.');
  const base = poseAt(c, clamp(t - c.start, 0, c.dur)), ox = c.kind === 'shape' && c.shape.type.startsWith('hide') ? 0 : base.x - (px - .5), oy = c.kind === 'shape' && c.shape.type.startsWith('hide') ? 0 : base.y - (py - .5);
  const sm = i => { let a = 0, b = 0, w = 0; for (let j = -1; j <= 1; j++) { const q = pts[clamp(i + j, 0, pts.length - 1)], k = j ? .5 : 1; a += q[1] * k; b += q[2] * k; w += k; } return [a / w, b / w]; };
  c.kf = pts.map((q, i) => { const [x, y] = sm(i); return { ...base, x: x + ox, y: y + oy, t: q[0] - c.start }; }); c.tracked = true; return pts.at(-1)[0] - pts[0][0];
}
