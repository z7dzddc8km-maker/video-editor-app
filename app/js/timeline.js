// The timeline: drawn on one canvas, only the part you can see, so that long projects stay quick.
import { S, P, media, on, emit, begin, commit, cancelBegin, select, withGroup, clipById, trackById, onTrack, mainClips, main, end, duration, clamp, trimClip, pack, untangle, tidyTracks, isFree, freeTrack, addTrack, isTimed, isVisual, hasSound, srcTime, transDur, prevAdjacent, addToMain, addOver, clipFromMedia, fmt } from './state.js';
import { player, seek } from './player.js';
import { $, h, icon, btn } from './dom.js';
import { grade } from './fx.js';

const RULER = 28, GAP = 4, COL = { video: '#3f6ea8', image: '#5a6fb8', text: '#b3752f', shape: '#8a5aa8', audio: '#2e8577', over: '#476a9e' };
let cv, cx, box, spacer, heads, dpr = 1, dirty = true, drag = null, hover = null; export const view = { pps: 60 };
const X = t => t * view.pps - box.scrollLeft + 8, T = x => (x + box.scrollLeft - 8) / view.pps;
export const rows = () => { let y = RULER + GAP; return P().tracks.map(t => { const list = onTrack(t.id), H = t.main ? 64 : t.kind === 'audio' ? 46 : list.some(c => c.kind === 'video' || c.kind === 'image') ? 46 : 30; const r = { t, y, h: H, list }; y += H + GAP; return r; }); };
export const redrawTL = () => { dirty = true; };

export function setupTimeline(hooks) {
  box = $('#tlbox'); cv = $('#tl'); cx = cv.getContext('2d'); spacer = $('#tlspace'); heads = $('#heads');
  for (const e of ['change', 'select', 'project']) on(e, () => { heads_(); resize(); }); on('time', () => { dirty = true; if (player.playing) follow(); }); on('thumb', () => (dirty = true)); on('media', () => (dirty = true));
  new ResizeObserver(resize).observe(box); box.addEventListener('scroll', () => { dirty = true; heads.firstChild && (heads.style.transform = `translateY(${-box.scrollTop}px)`); });
  box.addEventListener('wheel', e => { if (e.ctrlKey || e.metaKey) { e.preventDefault(); zoomTo(view.pps * Math.exp(-e.deltaY * .0022), e.clientX - box.getBoundingClientRect().left); } else if (e.shiftKey && !e.deltaX) { e.preventDefault(); box.scrollLeft += e.deltaY; } }, { passive: false });
  cv.addEventListener('pointerdown', down); cv.addEventListener('pointermove', move); cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up); cv.addEventListener('pointerleave', () => { if (!drag) { hover = null; dirty = true; } });
  cv.addEventListener('dblclick', e => { const q = hit(e); if (q.clip) hooks.dbl(q.clip); }); cv.addEventListener('contextmenu', e => { e.preventDefault(); const q = hit(e); if (q.clip && !S.sel.has(q.clip.id)) select(q.clip.id); if (q.clip || q.y > RULER) hooks.menu(e.clientX, e.clientY, q.clip); });
  box.addEventListener('dragover', e => { const id = dragging(); if (!id) return; e.preventDefault(); e.stopPropagation(); e.dataTransfer.dropEffect = 'copy'; const m = media.get(id), p = pos(e); drop = { m, ...landing(clipFromMedia(m), snapT(Math.max(0, T(p.x)), []), p.y) }; dirty = true; }); box.addEventListener('dragleave', () => { drop = null; dirty = true; });
  box.addEventListener('drop', e => { if (!drop) return; e.preventDefault(); e.stopPropagation(); const d = drop; drop = null; hooks.drop(d.m, d.row, d.at); });
  hooks_ = hooks; requestAnimationFrame(loop); window.addEventListener('keydown', e => { if (e.key === 'Escape' && drag?.live) { cancelBegin(); drag = null; dirty = true; } });
}
let hooks_, drop = null; let dragId = null; export const dragging = () => dragId, setDragging = v => { dragId = v; };
function loop() { requestAnimationFrame(loop); if (dirty && P()) { dirty = false; draw(); } }
function resize() { if (!P()) return; dpr = Math.min(2, devicePixelRatio || 1); const w = box.clientWidth, r = rows(), H = Math.max(box.clientHeight, r.at(-1).y + r.at(-1).h + 14); if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(H * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(H * dpr); cv.style.width = w + 'px'; cv.style.height = H + 'px'; } spacer.style.width = Math.max(w, duration() * view.pps + w * .6) + 'px'; spacer.style.height = H + 'px'; dirty = true; }
function heads_() {
  heads.replaceChildren(...rows().map(r => { const t = r.t, n = t.main ? 'Main video' : t.kind === 'audio' ? 'Sound' : 'Layer', b = (ic, label, k) => h('button', { class: 'th' + (t[k] ? ' off' : ''), title: label, 'aria-label': `${label} (${n})`, 'aria-pressed': !!t[k], onclick: () => { begin(); t[k] = !t[k]; commit(); } }, icon(ic, 15));
    return h('div', { class: 'head', style: { top: r.y + 'px', height: r.h + 'px' } }, r.h > 38 && h('span', {}, n), h('div', {}, t.kind === 'visual' && b(t.hidden ? 'eyeoff' : 'eye', t.hidden ? 'Show' : 'Hide', 'hidden'), (t.kind === 'audio' || r.list.some(c => c.kind === 'video')) && b(t.muted ? 'mute' : 'vol', t.muted ? 'Unmute' : 'Mute', 'muted'), b(t.locked ? 'lock' : 'unlock', t.locked ? 'Unlock' : 'Lock', 'locked'))); }));
}
export function zoomTo(p, at = box.clientWidth / 2) { const t = T(at); view.pps = clamp(p, 2, 600); resize(); box.scrollLeft = t * view.pps + 8 - at; $('#zoom').value = Math.log(view.pps); dirty = true; }
export function fitAll() { const d = duration(); if (d) { view.pps = clamp((box.clientWidth - 60) / d, 2, 200); resize(); box.scrollLeft = 0; $('#zoom').value = Math.log(view.pps); } }
function follow() { const x = X(S.time), w = box.clientWidth; if (x > w * .9 || x < 0) box.scrollLeft = S.time * view.pps - w * .15; }
export function reveal() { const x = X(S.time), w = box.clientWidth; if (x > w - 30 || x < 0) box.scrollLeft = S.time * view.pps - w * .4; }

/* ---------- drawing ---------- */
const rr = (x, y, w, h, r) => { cx.beginPath(); cx.roundRect(x, y, w, h, Math.min(r, w / 2, h / 2)); };
function draw() {
  const W = cv.width / dpr, H = cv.height / dpr, R = rows(); cx.setTransform(dpr, 0, 0, dpr, 0, 0); cx.clearRect(0, 0, W, H); cx.font = '500 12px "Instrument Sans",system-ui,sans-serif'; cx.textBaseline = 'middle';
  for (const r of R) { cx.fillStyle = r.t.main ? '#2a2d32' : '#26292d'; cx.fillRect(0, r.y, W, r.h); }
  if (!P().clips.length) { const r = R.find(x => x.t.main); cx.fillStyle = '#9aa0a8'; cx.fillText('Your clips line up here. Drop a video, or press Add videos.', 16, r.y + r.h / 2); }
  for (const r of R) for (const c of r.list) { if (drag?.kind === 'move' && drag.on && S.sel.has(c.id)) { cx.globalAlpha = .28; clip(c, r, W); cx.globalAlpha = 1; } else clip(c, r, W); if (r.t.locked) { const x = Math.max(0, X(c.start)), w = Math.min(W, X(end(c))) - x; if (w > 0) { cx.fillStyle = 'rgba(28,30,33,.55)'; rr(x, r.y, w, r.h, 5); cx.fill(); } } }
  for (const r of R) for (const c of r.list) if (c.trans) joint(c, r); if (hover?.joint) { const r = R.find(x => x.t.id === hover.joint.track); if (r) joint(hover.joint, r, true); }
  ruler(W, R); if (drag?.kind === 'move' && drag.on) ghosts(R); if (drop) { const r = R.find(x => x.t.id === drop.row) || { y: RULER, h: 30 }; mark(drop, r, clipFromMedia(drop.m).dur); }
  if (drag?.kind === 'box') { cx.fillStyle = 'rgba(240,239,236,.12)'; cx.strokeStyle = '#f0efec'; const x = Math.min(drag.x, drag.px), y = Math.min(drag.y, drag.py); cx.fillRect(x, y, Math.abs(drag.x - drag.px), Math.abs(drag.y - drag.py)); cx.strokeRect(x, y, Math.abs(drag.x - drag.px), Math.abs(drag.y - drag.py)); }
  if (drag?.snap != null) { cx.strokeStyle = '#f7c948'; cx.lineWidth = 1; cx.beginPath(); cx.moveTo(X(drag.snap), RULER); cx.lineTo(X(drag.snap), H); cx.stroke(); }
  const x = Math.round(X(S.time)); cx.fillStyle = '#ff5a68'; cx.fillRect(x - 1, 8, 2, H); cx.beginPath(); cx.moveTo(x - 7, 4); cx.lineTo(x + 7, 4); cx.lineTo(x + 7, 13); cx.lineTo(x, 21); cx.lineTo(x - 7, 13); cx.fill();
}
function mark(d, r, dur) { const w = dur * view.pps; if (d.insert != null) { cx.fillStyle = '#f0efec'; cx.fillRect(X(d.insert) - 2, r.y - 2, 4, r.h + 4); } else { cx.strokeStyle = '#f0efec'; cx.lineWidth = 2; cx.setLineDash([5, 4]); rr(X(d.at), r.y + 1, w, r.h - 2, 5); cx.stroke(); cx.setLineDash([]); } }
function ruler(W, R) {
  cx.fillStyle = '#212327'; cx.fillRect(0, 0, W, RULER); const steps = [1 / P().fps, .1, .25, .5, 1, 2, 5, 10, 15, 30, 60, 120, 300, 600], big = steps.find(s => s * view.pps >= 70) || 600, sm = big / (big === .25 ? 5 : big >= 1 && big % 5 === 0 || big === 1 || big === .1 ? 5 : 4); cx.fillStyle = '#6d737b';
  for (let t = Math.max(0, Math.floor(T(0) / sm) * sm); X(t) < W; t += sm) { const B = Math.abs(t / big - Math.round(t / big)) < 1e-4; cx.fillStyle = '#6d737b'; cx.fillRect(X(t), B ? 16 : 22, 1, B ? 12 : 6); if (B) { cx.fillStyle = '#b4b9c0'; cx.fillText(fmt(t, big < 1 ? P().fps : 0), X(t) + 4, 13); } }
  for (const m of P().markers) { const x = X(m.t); if (x < -5 || x > W + 5) continue; cx.fillStyle = m.beat ? '#7fb8ac' : '#f7c948'; if (m.beat) cx.fillRect(x - .75, 19, 1.5, 9); else { cx.beginPath(); cx.moveTo(x - 5, 15); cx.lineTo(x + 5, 15); cx.lineTo(x + 5, 22); cx.lineTo(x, 27); cx.lineTo(x - 5, 22); cx.fill(); } if (!m.beat) { cx.globalAlpha = .35; cx.fillRect(x, RULER, 1, 900); cx.globalAlpha = 1; } }
}
function clip(c, r, W) {
  const x = X(c.start), w = c.dur * view.pps, y = r.y, H = r.h; if (x > W || x + w < 0) return; const sel = S.sel.has(c.id), m = media.get(c.media), pic = c.kind === 'video' || c.kind === 'image'; const x0 = Math.max(-6, x), x1 = Math.min(W + 6, x + w);
  cx.save(); rr(x + .5, y, Math.max(2, w - 1), H, 5); cx.clip(); cx.fillStyle = m || !c.media ? COL[c.kind] : '#7a3340'; cx.fillRect(x0, y, x1 - x0, H);
  const sound = m?.hasAudio && m.peaks && c.kind !== 'image', ph = c.kind === 'audio' ? H - 16 : r.t.main ? 20 : 0;
  if (pic && m?.thumbs?.length) { const th = H - (sound && !c.mute ? ph : 0), tw = Math.max(20, th * (m.w / m.h)); for (let q = Math.max(0, Math.floor((x0 - x) / tw)); x + q * tw < x1; q++) { const st = c.kind === 'image' ? 0 : srcTime(c, Math.min(c.dur, (q + .5) * tw / view.pps)), im = m.thumbs[Math.min(m.thumbs.length - 1, Math.max(0, Math.floor(st / m.thumbStep)))]; if (im) cx.drawImage(im, x + q * tw, y, tw + .5, th); } }
  if (sound && ph && !c.mute) { const by = y + H, dim = Math.min(1.4, c.vol); cx.fillStyle = c.kind === 'audio' ? '#a5dccf' : '#8fb4e2'; if (c.kind === 'video') { cx.save(); cx.fillStyle = '#29486f'; cx.fillRect(x0, by - ph, x1 - x0, ph); cx.restore(); } cx.beginPath(); for (let px = Math.floor(x0); px < x1; px += 2) { const l = (px - x) / view.pps; if (l < 0 || l > c.dur) continue; let a = srcTime(c, l) * 100, b = srcTime(c, Math.min(c.dur, l + 2 / view.pps)) * 100; if (a > b) [a, b] = [b, a]; let v = 0; for (let i = a | 0; i <= Math.max(a | 0, Math.min(b, (a | 0) + 60)); i++) v = Math.max(v, m.peaks[i] || 0); const fd = Math.min(1, c.fadeIn ? l / c.fadeIn : 1, c.fadeOut ? (c.dur - l) / c.fadeOut : 1); const hh = Math.max(1, Math.min(1, v * dim * fd) * (ph - 3)); cx.rect(px, by - hh - 1, 1.4, hh); } cx.fill(); }
  if (w > 26) { const lbl = (c.kind === 'text' ? c.text.str.replace(/\n/g, ' ') : c.name || 'Clip') + (c.speed !== 1 && isTimed(c) ? `  ${+c.speed.toFixed(2)}x` : '') + (c.reverse ? '  reversed' : ''), tx = Math.max(x, 0) + 7, ty = pic || c.kind === 'audio' ? y + 10 : y + H / 2 + .5; if (pic) { const lw = Math.min(cx.measureText(lbl).width + 12, x1 - tx + 6); cx.fillStyle = 'rgba(20,22,25,.62)'; cx.fillRect(tx - 7, y, lw + 2, 19); } cx.fillStyle = '#fff'; cx.fillText(lbl, tx, ty, Math.max(10, x1 - tx)); }
  if (pic && (grade(c) || c.motion || c.stab) && w > 60) { cx.fillStyle = '#f7c948'; cx.beginPath(); cx.arc(Math.min(x + w, W) - 10, y + 10, 3.5, 0, 7); cx.fill(); }
  if (c.kf.length) for (const k of c.tracked ? c.kf.filter((_, i) => i % 15 === 0) : c.kf) { const kx = x + k.t * view.pps, ky = y + H - 8; cx.fillStyle = '#fff'; cx.strokeStyle = '#1c1e21'; cx.beginPath(); cx.moveTo(kx, ky - 5); cx.lineTo(kx + 5, ky); cx.lineTo(kx, ky + 5); cx.lineTo(kx - 5, ky); cx.closePath(); cx.fill(); cx.stroke(); }
  cx.restore();
  if (sel) { cx.strokeStyle = '#fff'; cx.lineWidth = 2; rr(x + 1, y + 1, Math.max(3, w - 2), H - 2, 5); cx.stroke(); if (w > 18) { cx.fillStyle = '#fff'; for (const e of [x + 1, x + w - 7]) { rr(e, y + 1, 6, H - 2, 3); cx.fill(); } cx.fillStyle = '#2a2d32'; for (const e of [x + 3.5, x + w - 4.5]) cx.fillRect(e, y + H / 2 - 6, 1.2, 12); } }
  else if (hover?.clip?.id === c.id && !drag) { cx.strokeStyle = 'rgba(255,255,255,.5)'; cx.lineWidth = 1; rr(x + 1, y + .5, Math.max(3, w - 2), H - 1, 5); cx.stroke(); }
}
function joint(c, r, ghost) { const x = X(c.start), y = r.y + r.h / 2, d = transDur(c) * view.pps; if (d && !ghost) { cx.fillStyle = 'rgba(255,255,255,.25)'; cx.fillRect(x, r.y, d, r.h); } cx.fillStyle = c.trans ? '#fff' : 'rgba(40,43,48,.95)'; cx.strokeStyle = '#fff'; cx.lineWidth = 1.5; rr(x - 10, y - 10, 20, 20, 5); cx.fill(); cx.stroke(); cx.fillStyle = cx.strokeStyle = c.trans ? '#23262a' : '#fff'; if (c.trans) { cx.beginPath(); cx.moveTo(x - 6, y - 5); cx.lineTo(x, y); cx.lineTo(x - 6, y + 5); cx.moveTo(x + 6, y - 5); cx.lineTo(x, y); cx.lineTo(x + 6, y + 5); cx.fill(); } else { cx.fillRect(x - 5, y - .8, 10, 1.6); cx.fillRect(x - .8, y - 5, 1.6, 10); } }
function ghosts(R) { const c = drag.clip, L = drag.land; if (!L) return; const r = R.find(x => x.t.id === L.row) || { y: drag.py - 15, h: 30, t: {} }; cx.globalAlpha = .85; const gx = X(0) + (drag.at) * view.pps, y = clamp(drag.py - drag.oy, RULER, 2000); cx.fillStyle = COL[c.kind]; rr(gx, y, c.dur * view.pps, 34, 5); cx.fill(); cx.strokeStyle = '#fff'; cx.lineWidth = 1.5; cx.stroke(); const m = media.get(c.media); if (m?.thumbs?.[0] && c.kind !== 'audio') cx.drawImage(m.thumbs[Math.floor((c.in || 0) / m.thumbStep)] || m.thumbs[0], gx + 2, y + 2, 30 * m.w / m.h, 30); cx.globalAlpha = 1; mark(L, r, c.dur); }

/* ---------- pointer ---------- */
const pos = e => { const b = cv.getBoundingClientRect(); return { x: e.clientX - b.left, y: e.clientY - b.top }; };
function hit(e) {
  const { x, y } = pos(e), t = T(x); if (y < RULER + (box.scrollTop || 0) && y < RULER) return { x, y, t, ruler: true };
  const r = rows().find(q => y >= q.y - GAP / 2 && y < q.y + q.h + GAP / 2); if (!r) return { x, y, t };
  if (Math.abs(x - X(S.time)) < 5 && !r.list.some(c => S.sel.has(c.id) && (Math.abs(X(c.start) - x) < 8 || Math.abs(X(end(c)) - x) < 8))) { if (!r.list.length) return { x, y, t, ruler: true }; }
  if (!r.t.locked && r.t.kind === 'visual') { const mid = r.y + r.h / 2; const j = r.list.find(c => Math.abs(X(c.start) - x) < 11 && Math.abs(y - mid) < 11 && (c.trans || (r.t.main && prevAdjacent(c) && c.dur * view.pps > 40 && !S.sel.has(c.id) && !S.sel.has(prevAdjacent(c).id)))); if (j) return { x, y, t, row: r, joint: j }; }
  const z = [...r.list].reverse().sort((a, b) => S.sel.has(b.id) - S.sel.has(a.id)); for (const c of z) { const a = X(c.start), b = X(end(c)), g = Math.min(8, (b - a) / 4); if (x >= a - 3 && x <= b + 3) return { x, y, t, row: r, clip: c, edge: r.t.locked ? null : x < a + g ? 'l' : x > b - g ? 'r' : null }; } return { x, y, t, row: r };
}
function snapT(t, skip, dur) { // nearest edge, playhead or marker
  if (!S.snap) { return t; } const pts = [0, S.time, ...P().markers.map(m => m.t)]; const sk = new Set(skip); for (const c of P().clips) if (!sk.has(c.id)) pts.push(c.start, end(c)); let best = 9 / view.pps, r = t, hitP = null; for (const p of pts) { for (const o of dur ? [0, dur] : [0]) { const d = Math.abs(t + o - p); if (d < best) { best = d; r = p - o; hitP = p; } } } if (drag) drag.snap = hitP; return r;
}
/** Where a dragged clip would land. */
function landing(c, at, y) {
  const R = rows(), kind = c.kind === 'audio' ? 'audio' : 'visual', ig = new Set(S.sel); let r = R.find(q => y >= q.y - 2 && y < q.y + q.h + 2);
  if (!r || r.t.kind !== kind || r.t.locked) { const c2 = R.filter(q => q.t.kind === kind && !q.t.locked); if (kind === 'visual' && y < R[0].y) r = null; else r = c2.sort((a, b) => Math.abs(a.y - y) - Math.abs(b.y - y))[0]; }
  if (r?.t.main && (c.kind === 'text' || c.kind === 'shape')) { const over = R.filter(q => q.t.kind === 'visual' && !q.t.main && !q.t.locked).pop(); r = over || null; }
  if (r?.t.main && S.magnet) { const l = r.list.filter(k => k.id !== c.id || !drag), half = k => k.start + k.dur / 2, from = drag && c.track === r.t.id; let i; if (from && at >= c.start) i = l.filter(k => at + c.dur > half(k)).length; else { const m = from ? at : at + (drag ? c.dur / 2 : 0); i = l.findIndex(k => m < half(k)); if (i < 0) i = l.length; } return { row: r.t.id, index: i, insert: i < l.length ? l[i].start : l.length ? end(l.at(-1)) : 0, at }; }
  return { row: r ? r.t.id : null, at };
}
function down(e) {
  if (e.button > 0) return; $('.menu')?.remove(); const q = hit(e); cv.setPointerCapture(e.pointerId); if (document.activeElement?.matches('input,textarea')) document.activeElement.blur();
  if (q.ruler) { drag = { kind: 'seek' }; player.pauseOnScrub?.(); seek(snapSeek(q.t)); return; }
  if (q.joint) { select(q.joint.id); hooks_.joint(q.joint); return; }
  if (q.clip) { const c = q.clip, m = e.shiftKey || e.ctrlKey || e.metaKey; if (m) { if (S.sel.has(c.id)) { for (const i of withGroup([c.id])) S.sel.delete(i); emit('select'); } else select(c.id, true); return; } if (!S.sel.has(c.id)) select(c.id); if (q.row.t.locked) return; drag = q.edge ? { kind: 'trim', side: q.edge, id: c.id, x: q.x, t: q.edge === 'l' ? c.start : end(c) } : { kind: 'move', clip: c, x: q.x, y: q.y, px: q.x, py: q.y, oy: Math.min(30, q.y - q.row.y), off: q.t - c.start }; return; }
  drag = { kind: 'box', x: q.x, y: q.y, px: q.x, py: q.y, t: q.t };
}
const snapSeek = t => { const f = P().fps; return Math.max(0, Math.round(t * f) / f); };
let auto; 
function move(e) {
  if (!drag) { const q = hit(e), was = hover; hover = q; cv.style.cursor = q.ruler ? 'pointer' : q.joint ? 'pointer' : q.edge ? 'ew-resize' : q.clip ? 'grab' : 'default'; if (was?.clip !== q.clip || was?.joint !== q.joint) dirty = true; return; }
  const { x, y } = pos(e); drag.px = x; drag.py = y; drag.ev = e; dirty = true; const w = box.clientWidth, sp = x < 24 ? -12 : x > w - 24 ? 12 : 0; clearInterval(auto); if (sp && drag.kind !== 'box') auto = setInterval(() => { if (!drag) return clearInterval(auto); box.scrollLeft += sp; step(); }, 16); step();
}
function step() {
  const x = drag.px, y = drag.py; dirty = true;
  if (drag.kind === 'seek') { drag.snap = null; seek(snapSeek(T(x))); }
  if (drag.kind === 'trim') { if (!drag.live) { if (Math.abs(x - drag.x) < 3) return; begin(); drag.live = true; drag.orig = JSON.stringify(P()); } S.project = JSON.parse(drag.orig); const c = clipById(drag.id); drag.snap = null; const t = snapT(drag.t + (x - drag.x) / view.pps, [drag.id]); trimClip(c, drag.side, t); const f = drag.side === 'l' ? 0 : c.dur - 1 / P().fps, on = trackById(c.track).main; if (on) pack(); drag.tip = fmt(c.dur); S.time = Math.max(0, clipById(drag.id).start + f); emit('time'); commit(); hooks_.tip(drag.tip, drag.ev); }
  if (drag.kind === 'move') { if (!drag.on && Math.hypot(x - drag.x, y - drag.y) < 5) return; drag.on = true; cv.style.cursor = 'grabbing'; drag.snap = null; const c = drag.clip, at = Math.max(0, T(x) - drag.off); drag.at = snapT(at, S.sel, c.dur); drag.land = landing(c, drag.at, y); if (drag.land.insert != null) drag.snap = null; }
}
function up(e) {
  clearInterval(auto); hooks_.tip(null); const d = drag; drag = null; dirty = true; cv.style.cursor = 'default'; if (!d) return;
  if (d.kind === 'trim' && d.live) { untangle(); commit(); }
  if (d.kind === 'box') { if (Math.hypot(d.px - d.x, d.py - d.y) < 5) { select([]); seek(snapSeek(d.t)); return; } const a = T(Math.min(d.x, d.px)), b = T(Math.max(d.x, d.px)), y0 = Math.min(d.y, d.py), y1 = Math.max(d.y, d.py); select(rows().filter(r => r.y < y1 && r.y + r.h > y0 && !r.t.locked).flatMap(r => r.list.filter(c => c.start < b && end(c) > a).map(c => c.id))); }
  if (d.kind === 'move' && !d.on) { if (S.sel.size > 1 && !e.shiftKey) select(d.clip.id); return; }
  if (d.kind === 'move' && d.land) { begin(); drop_(d); commit(); }
}
function drop_(d) {
  const c = clipById(d.clip.id), L = d.land, mid = main().id, sel = P().clips.filter(k => S.sel.has(k.id) && !trackById(k.track).locked);
  if (sel.length > 1) { let dx = d.at - c.start; const mains = S.magnet ? sel.filter(k => k.track === mid).sort((a, b) => a.start - b.start) : [], rest = sel.filter(k => !mains.includes(k)); dx = Math.max(dx, -Math.min(...sel.map(k => k.start)));
    if (mains.length) { const at = c.start + dx + (dx > 0 ? c.dur : 0), others = mainClips().filter(k => !mains.includes(k)); let i = others.findIndex(k => at < k.start + k.dur / 2); if (i < 0) i = others.length; others.splice(i, 0, ...mains); pack(others); } else { for (const k of rest) k.start += dx; untangle(); } return; }
  if (L.insert != null) { const l = mainClips().filter(k => k !== c); if (c.track === mid) { l.splice(L.index, 0, c); pack(l); } else { c.track = mid; c.x = c.y = 0; if (c.scale < .8 && !c.kf.length) c.scale = 1; c.start = -1e6; l.splice(L.index, 0, c); pack(l); } }
  else { const was = c.track, ig = new Set([c.id]); c.start = L.at; c.trans = was === L.row ? c.trans : null; if (L.row == null) c.track = addTrack(c.kind === 'audio' ? 'audio' : 'visual').id; else c.track = isFree(L.row, L.at, c.dur, ig) ? L.row : freeTrack(c.kind === 'audio' ? 'audio' : 'visual', L.at, c.dur, ig); if (was === mid) pack(); }
  tidyTracks();
}
