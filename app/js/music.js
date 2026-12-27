// Built-in music and sound effects. Every sound is made here from scratch, so it is free to use anywhere.
const SR = 48000, hz = n => 440 * Math.pow(2, (n - 69) / 12);
import { on, emit } from './state.js';
import { SONGS, EFFECTS } from './library.js';
export const MUSIC = [{ id: 'sunny', name: 'Sunny side', note: 'Upbeat and bright', mood: 'Happy', bpm: 112 }, { id: 'late', name: 'Late bus', note: 'Slow, warm lo-fi', mood: 'Chill', bpm: 78 }, { id: 'wide', name: 'Wide open', note: 'Calm and spacious', mood: 'Calm', bpm: 70 }, { id: 'drive', name: 'Night drive', note: 'Pulsing synths', mood: 'Electronic', bpm: 104 }, { id: 'count', name: 'Countdown', note: 'Tense build', mood: 'Dramatic', bpm: 126 }];
export const SOUNDS = [['whoosh', 'Whoosh', 'Whooshes'], ['swish', 'Fast swish', 'Whooshes'], ['pop', 'Pop', 'Pops and clicks'], ['click', 'Click', 'Pops and clicks'], ['ding', 'Ding', 'Dings and alerts'], ['boom', 'Boom', 'Hits and booms'], ['riser', 'Riser', 'Build-ups'], ['shutter', 'Camera', 'Pops and clicks'], ['coin', 'Coin', 'Money and wins'], ['error', 'Wrong', 'Dings and alerts'], ['tada', 'Ta-da', 'Money and wins'], ['heart', 'Heartbeat', 'Funny and cartoon'], ['scratch', 'Record scratch', 'Funny and cartoon'], ['rain', 'Rain', 'Nature and places'], ['wind', 'Wind', 'Nature and places'], ['waves', 'Ocean waves', 'Nature and places']].map(([id, name, group]) => ({ id, name, group }));
function kit(dur) {
  const ac = new OfflineAudioContext(2, Math.ceil(dur * SR), SR), out = ac.createDynamicsCompressor(); out.threshold.value = -14; out.ratio.value = 4; const mg = ac.createGain(); mg.gain.value = .8; out.connect(mg); mg.connect(ac.destination);
  const nb = ac.createBuffer(1, SR * 2, SR), nd = nb.getChannelData(0); for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;
  const rv = ac.createConvolver(), ib = ac.createBuffer(2, SR * 2.4, SR); for (let c = 0; c < 2; c++) { const d = ib.getChannelData(c); for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / d.length, 3.2); } rv.buffer = ib; const rg = ac.createGain(); rg.gain.value = .22; rv.connect(rg); rg.connect(out);
  const env = (t, a, d, v, to = out, wet = 0) => { const g = ac.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + a); g.gain.exponentialRampToValueAtTime(.0001, t + a + d); g.connect(to); if (wet) { const w = ac.createGain(); w.gain.value = wet; g.connect(w); w.connect(rv); } return g; };
  const osc = (type, f, t, d, g, det = 0) => { const o = ac.createOscillator(); o.type = type; o.frequency.setValueAtTime(f, t); o.detune.value = det; o.connect(g); o.start(t); o.stop(t + d); return o; };
  const flt = (type, f, q, to) => { const b = ac.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; b.connect(to); return b; };
  const noise = (t, d, to) => { const s = ac.createBufferSource(); s.buffer = nb; s.loop = true; s.connect(to); s.start(t, Math.random()); s.stop(t + d); return s; };
  return { ac, out, env, osc, flt, noise, kick(t, v = .9) { const g = env(t, .002, .28, v), o = osc('sine', 150, t, .32, g); o.frequency.exponentialRampToValueAtTime(44, t + .11); }, snare(t, v = .4) { noise(t, .2, flt('highpass', 1500, .6, env(t, .001, .16, v, out, .3))); osc('triangle', 190, t, .1, env(t, .001, .08, v * .7)); }, clap(t, v = .35) { for (const o of [0, .012, .024]) noise(t + o, .16, flt('bandpass', 1700, 1.1, env(t + o, .001, o ? .13 : .02, v, out, .3))); }, hat(t, v = .12, d = .04) { noise(t, d + .02, flt('highpass', 7800, .7, env(t, .001, d, v))); },
    note(type, n, t, d, v, { cut = 6000, wet = .3, a = .006, det = 0 } = {}) { const f = flt('lowpass', cut, .8, env(t, a, d, v, out, wet)); osc(type, hz(n), t, d + a + .05, f, -det); if (det) osc(type, hz(n), t, d + a + .05, f, det); } };
}
function song(id, dur) {
  const k = kit(dur), M = MUSIC.find(m => m.id === id), b = 60 / M.bpm, bars = Math.ceil(dur / (b * 4)); const CH = { sunny: [[60, 64, 67], [67, 71, 74], [69, 72, 76], [65, 69, 72]], late: [[62, 65, 69, 72], [67, 71, 74, 77], [60, 64, 67, 71], [69, 72, 76, 79]], wide: [[57, 64, 69, 73], [54, 61, 66, 69], [62, 66, 69, 74], [52, 59, 64, 68]], drive: [[57, 60, 64], [53, 57, 60], [60, 64, 67], [55, 59, 62]], count: [[50, 53, 57], [50, 53, 57], [46, 50, 53], [48, 52, 55]] }[id];
  let sd = 7; const rnd = () => (sd = (sd * 16807) % 2147483647) / 2147483647, pent = { sunny: [72, 74, 76, 79, 81, 84], late: [69, 72, 74, 76, 79], wide: [73, 76, 78, 81, 85], drive: [69, 72, 74, 76, 79, 81], count: [74, 77, 81] }[id];
  const riff = Array.from({ length: 16 }, () => rnd() < .45 ? pent[Math.floor(rnd() * pent.length)] : 0);
  for (let br = 0; br < bars; br++) { const t = br * b * 4, c = CH[br % 4], full = br >= 2 || bars < 5, last = br >= bars - 1, root = c[0] - (c[0] > 59 ? 24 : 12);
    if (id === 'sunny') { for (let i = 0; i < 8; i++) if (i % 2 || i === 0) c.forEach(n => k.note('triangle', n, t + i * b / 2, .22, .1, { cut: 3800 })); for (const i of [0, 1.5, 2, 3]) k.note('sine', root, t + i * b, b * .8, .34, { wet: 0 }); if (full) { for (let i = 0; i < 4; i++) { k.kick(t + i * b, .75); k.hat(t + i * b + b / 2, .13, .05); if (i % 2) k.clap(t + i * b); } riff.forEach((n, i) => { if (n && (br % 2 === 0 || i < 10)) k.note('sine', n, t + i * b / 4, .35, .12, { wet: .5 }); }); } }
    if (id === 'late') { const sw = .06; for (const x of [0, 2.5]) c.forEach((n, i) => k.note('triangle', n, t + x * b + i * .018, 1.5, .085, { cut: 1500, det: 5, wet: .5 })); k.note('sine', root, t, b * 1.6, .36, { wet: 0 }); k.note('sine', root + 7, t + 2.5 * b, b, .26, { wet: 0 }); if (full) { k.kick(t, .7); k.kick(t + 2.5 * b, .55); k.snare(t + b, .26); k.snare(t + 3 * b, .26); for (let i = 0; i < 8; i++) k.hat(t + i * b / 2 + (i % 2 ? sw : 0), i % 2 ? .05 : .08); riff.forEach((n, i) => { if (n && i % 2 === 0 && br % 2) k.note('sine', n, t + i * b / 4, .7, .09, { wet: .7 }); }); } }
    if (id === 'wide') { c.forEach((n, i) => k.note('sawtooth', n, t, b * 5, .04, { cut: 900, a: 1.1, det: 9, wet: .9 })); k.note('sine', root, t, b * 4, .26, { a: .4, wet: .2 }); for (let i = 0; i < 8; i++) { const n = pent[(i * 2 + br * 3) % pent.length]; if ((i + br) % 3) k.note('sine', n, t + i * b / 2, 1.4, .055, { wet: 1 }); } if (br >= 4) k.kick(t, .3); }
    if (id === 'drive') { for (let i = 0; i < 8; i++) k.note('sawtooth', root + (i % 4 === 3 ? 12 : 0), t + i * b / 2, .2, .2, { cut: 600 + 500 * Math.sin(br * .6) ** 2, wet: .05, det: 6 }); c.forEach(n => k.note('sawtooth', n + 12, t, b * 3.6, .028, { cut: 1800, a: .12, det: 11, wet: .6 })); if (full) { for (let i = 0; i < 4; i++) { k.kick(t + i * b, .8); k.hat(t + i * b + b / 2, .1); if (i % 2) k.snare(t + i * b, .34); } riff.forEach((n, i) => { if (n && br % 4 > 1) k.note('square', n, t + i * b / 4, .2, .045, { cut: 2600, wet: .6 }); }); } }
    if (id === 'count') { for (let i = 0; i < 16; i++) k.note('sawtooth', root + (i % 4 === 2 ? 12 : 0), t + i * b / 4, .09, .17, { cut: 400 + br * 160, wet: .1 }); k.kick(t, .85); k.kick(t + 2 * b, .7); if (br > 1) for (let i = 0; i < 8; i++) k.hat(t + i * b / 2, .05 + br * .006); if (br > 3) { k.clap(t + b, .3); k.clap(t + 3 * b, .3); } c.forEach(n => k.note('triangle', n + 12, t, b * 3.8, .05, { a: .3, det: 8, wet: .7 })); }
  }
  return k.ac.startRendering();
}
function sound(id) {
  const D = { whoosh: .9, swish: .4, pop: .25, click: .12, ding: 1.8, boom: 2.4, riser: 2.6, shutter: .4, coin: .8, error: .7, tada: 2, heart: 2, scratch: .6, rain: 12, wind: 12, waves: 14 }[id], k = kit(D), { ac, env, osc, flt, noise, out } = k;
  const sweep = (a, b, c, d, v, q = 1.2) => { const g = ac.createGain(); g.gain.setValueAtTime(0.0001, 0); g.gain.exponentialRampToValueAtTime(v, d * .45); g.gain.exponentialRampToValueAtTime(.0001, d); g.connect(out); const f = flt('bandpass', a, q, g); f.frequency.exponentialRampToValueAtTime(b, d * .45); f.frequency.exponentialRampToValueAtTime(c, d); noise(0, d, f); };
  switch (id) {
    case 'whoosh': sweep(250, 2600, 380, .85, 1.3); break; case 'swish': sweep(900, 5200, 1400, .36, .9); break;
    case 'pop': { const o = osc('sine', 260, 0, .2, env(0, .002, .1, .9)); o.frequency.exponentialRampToValueAtTime(900, .07); break; } case 'click': noise(0, .03, flt('bandpass', 3200, 1.5, env(0, .0005, .02, 1))); osc('square', 1500, 0, .02, env(0, .0005, .012, .25)); break;
    case 'ding': [[88, .5], [100, .22], [107, .1]].forEach(([n, v]) => osc('sine', hz(n), 0, 1.7, env(0, .002, 1.5, v, out, .4))); break;
    case 'boom': { const o = osc('sine', 110, 0, 2.2, env(0, .003, 1.9, 1.2, out, .5)); o.frequency.exponentialRampToValueAtTime(28, .9); noise(0, .7, flt('lowpass', 420, .8, env(0, .002, .6, .8, out, .6))); break; }
    case 'riser': { const g = ac.createGain(); g.gain.setValueAtTime(.0001, 0); g.gain.exponentialRampToValueAtTime(.55, 2.5); g.gain.linearRampToValueAtTime(0, 2.58); g.connect(out); const f = flt('bandpass', 300, 2, g); f.frequency.exponentialRampToValueAtTime(7000, 2.5); noise(0, 2.6, f); const o = osc('sawtooth', 110, 0, 2.6, flt('lowpass', 2400, 1, env(0, 2.4, .15, .16))); o.frequency.exponentialRampToValueAtTime(880, 2.5); break; }
    case 'shutter': for (const t of [0, .11]) noise(t, .06, flt('bandpass', t ? 2100 : 3400, 1, env(t, .001, .045, 1))); break; case 'coin': osc('square', hz(83), 0, .08, env(0, .002, .07, .2)); osc('square', hz(88), .08, .6, env(.08, .002, .5, .2)); break;
    case 'error': for (const t of [0, .2]) osc('sawtooth', 125, t, .17, flt('lowpass', 900, 1, env(t, .005, .15, .5))); break; case 'tada': [[0, [60, 64, 67]], [.16, [65, 69, 72, 77]]].forEach(([t, c]) => c.forEach(n => k.note('sawtooth', n, t, t ? 1.3 : .12, .13, { cut: 3200, det: 7, wet: .6 }))); break;
    case 'heart': for (const t of [0, .28, 1, 1.28]) { const o = osc('sine', 70, t, .25, env(t, .004, .2, t % 1 ? .8 : 1.1)); o.frequency.exponentialRampToValueAtTime(38, t + .15); } break;
    case 'scratch': { const f = flt('bandpass', 700, 3, env(0, .01, .5, 1.6)); [[0, 700], [.1, 3000], [.2, 600], [.32, 3600], [.5, 300]].forEach(([t, v]) => f.frequency.linearRampToValueAtTime(v, t)); noise(0, .55, f); break; }
    case 'rain': case 'wind': case 'waves': { const g = ac.createGain(), n = noise(0, D, flt(id === 'rain' ? 'highpass' : 'lowpass', id === 'rain' ? 1800 : id === 'wind' ? 520 : 900, .6, g)); g.connect(out); const base = { rain: .13, wind: .4, waves: .3 }[id]; for (let t = 0; t <= D; t += .25) { const w = id === 'rain' ? 1 : id === 'wind' ? .6 + .4 * Math.sin(t * .9) * Math.sin(t * .37 + 1) : .25 + .75 * Math.pow(.5 + .5 * Math.sin(t * 1.0), 2); const ed = Math.min(1, t / 1, (D - t) / 1); g.gain.linearRampToValueAtTime(base * w * ed, t); } if (id === 'rain') for (let i = 0; i < 260; i++) { const t = Math.random() * (D - .1); noise(t, .02, flt('bandpass', 2500 + Math.random() * 4000, 3, env(t, .001, .012, .12 * Math.random()))); } break; }
  }
  return ac.startRendering();
}
export function wav(buf) { const n = buf.length, c = Math.min(2, buf.numberOfChannels), v = new DataView(new ArrayBuffer(44 + n * c * 2)), w = (o, s) => [...s].forEach((x, i) => v.setUint8(o + i, x.charCodeAt(0))); w(0, 'RIFF'); v.setUint32(4, 36 + n * c * 2, true); w(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, c, true); v.setUint32(24, buf.sampleRate, true); v.setUint32(28, buf.sampleRate * c * 2, true); v.setUint16(32, c * 2, true); v.setUint16(34, 16, true); w(36, 'data'); v.setUint32(40, n * c * 2, true); const d = Array.from({ length: c }, (_, i) => buf.getChannelData(i)); for (let i = 0, o = 44; i < n; i++) for (let k = 0; k < c; k++, o += 2) v.setInt16(o, Math.max(-1, Math.min(1, d[k][i])) * 32767, true); return new Blob([v], { type: 'audio/wav' }); }
const memo = {}; const get = (id, dur) => (memo[id + (dur || '')] ||= (MUSIC.some(m => m.id === id) ? song(id, dur || 60) : sound(id)).then(wav));

// The recorded library: songs are one file each, effects travel together in one small pack
const pull = async f => { let r; try { r = await fetch(new URL('../sounds/' + f, import.meta.url)); } catch { /* offline */ } if (!r?.ok) throw new Error('Couldn’t load that sound. Check your connection and try again.'); return r; };
const once = f => { let p; return () => (p ||= f().catch(e => { p = null; throw e; })); };
const pack = once(async () => (await pull('effects.json')).json()), songFiles = {};
const effect = async id => { const b = atob((await pack())[id]), u = Uint8Array.from(b, c => c.charCodeAt(0)); const a = await new OfflineAudioContext(2, SR, SR).decodeAudioData(u.buffer), ch = Array.from({ length: a.numberOfChannels }, (_, i) => a.getChannelData(i));
  let pk = 0; for (const d of ch) for (const v of d) pk = Math.max(pk, Math.abs(v)); if (pk < .4) for (const d of ch) for (let i = 0; i < d.length; i++) d[i] *= .4 / pk; return wav(a); };
const songFile = m => (songFiles[m.id] ||= once(async () => new Blob([await (await pull(m.file)).arrayBuffer()], { type: 'audio/mpeg' })))();

export const ALL_MUSIC = [...SONGS, ...MUSIC], ALL_SOUNDS = [...EFFECTS, ...SOUNDS];
export function makeSound(id, dur) { const m = SONGS.find(s => s.id === id); return m ? songFile(m) : EFFECTS.some(s => s.id === id) ? (memo[id] ||= effect(id).catch(e => { delete memo[id]; throw e; })) : get(id, dur); }

// Previews: one at a time, and they end by themselves. `now` tells the Sound panel what to show.
const LENGTH = 20, FADE = 1.5; let au = null, tick = 0, turn = 0, now = null;
export const previewing = () => now;
const tell = v => { now = v; emit('preview', v); };
export function stopPreview() { turn++; clearInterval(tick); if (au) { au.pause(); URL.revokeObjectURL(au.src); au = null; } if (now) tell(null); }
export async function preview(id) {
  stopPreview(); const me = turn; tell({ id, state: 'loading' });
  try {
    const b = await makeSound(id, MUSIC.some(m => m.id === id) ? 60 : undefined); if (me !== turn) return;
    const a = au = new Audio(URL.createObjectURL(b)); a.volume = .8; a.onended = () => au === a && stopPreview();
    await a.play(); if (me !== turn) return; const len = Math.min(LENGTH, isFinite(a.duration) ? a.duration : LENGTH); tell({ id, state: 'playing', left: len });
    tick = setInterval(() => { const left = len - a.currentTime; if (left <= .05) return stopPreview(); if (len === LENGTH) a.volume = .8 * Math.min(1, left / FADE); tell({ id, state: 'playing', left }); }, 100);
  } catch (e) { if (me === turn) { stopPreview(); throw e; } }
}
on('play', stopPreview); addEventListener('dialog', stopPreview);
