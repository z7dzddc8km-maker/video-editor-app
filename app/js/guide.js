// Four short tips for a first edit. Each one moves on when you do what it says, or when you press Next.
import { S, P, on, duration } from './state.js';
import { $, h, btn } from './dom.js';
import { player } from './player.js';
import { store } from './storage.js';

const tool = label => () => [...document.querySelectorAll('#tools .btn')].find(b => b.textContent.trim() === label);
const TIPS = [
  { at: () => $('#tlbox'), line: true, title: 'This red line is where you are', text: 'Drag it along the top of the timeline to find a moment in your video.', done: s => !player.playing && Math.abs(S.time - s.time) > .2 },
  { at: tool('Split'), title: 'Split cuts a clip in two', text: 'It cuts at the red line. Nothing is deleted, you just get two pieces.', done: s => P().clips.length > s.clips },
  { at: tool('Delete'), title: 'Delete removes a piece', text: 'Click the piece you don’t want, then press Delete. The gap closes by itself. Undo brings it back.', done: s => P().clips.length < s.clips },
  { at: () => $('#export'), title: 'Export makes your finished video', text: 'Press it when you’re happy, then save the video to your computer.' },
];
let box = null, n = 0, was = null, wait = 0;
const stop = () => { box?.remove(); box = null; clearTimeout(wait); wait = 0; store.put('kv', true, 'guide').catch(() => {}); };
const go = i => { clearTimeout(wait); wait = 0; if (i >= TIPS.length) return stop(); n = i; show(); };
const snap = () => ({ time: S.time, clips: P().clips.length });
function place() {
  if (!box) return; const t = TIPS[n].at()?.getBoundingClientRect(); if (!t) return;
  let x = t.left + t.width / 2; if (TIPS[n].line) x = Math.min(t.right - 20, Math.max(t.left, t.left + (S.time / (duration() || 1)) * t.width * .5 + 8));
  const w = box.offsetWidth, k = box.offsetHeight, up = t.top > innerHeight / 2, l = Math.max(8, Math.min(innerWidth - w - 8, x - 40));
  const over = up ? Math.min(t.top, $('#time').getBoundingClientRect().top) : 0; // stay above the toolbar, so its buttons can be pressed
  box.style.left = l + 'px'; box.style.top = (up ? over - k - 12 : t.bottom + 12) + 'px'; box.style.setProperty('--stem', Math.max(0, t.top - over + 8) + 'px'); box.classList.toggle('far', up && t.top - over > 20); box.classList.toggle('up', up); box.style.setProperty('--at', Math.max(14, Math.min(w - 26, x - l - 6)) + 'px');
}
function show() {
  was = snap(); const t = TIPS[n], last = n === TIPS.length - 1; box?.remove();
  box = h('div', { id: 'guide', role: 'dialog', 'aria-label': `Tip ${n + 1} of ${TIPS.length}` }, h('b', {}, t.title), h('p', {}, t.text), h('div', { class: 'row' }, h('span', { class: 'grow' }, `${n + 1} of ${TIPS.length}`), !last && btn('Skip', null, stop, { class: 'btn skip' }), btn(last ? 'Got it' : 'Next', null, () => go(n + 1), { class: 'btn next' })));
  document.body.append(box); place();
}
const check = () => { if (box && !wait && TIPS[n].done?.(was)) wait = setTimeout(() => go(n + 1), 700); };
export async function startGuide(again) { if (box || !P().clips.length) return; if (!again && await store.get('kv', 'guide').catch(() => false)) return; if (!box && P().clips.length) go(0); }
export function setupGuide() {
  on('time', check); on('change', () => { if (box && !P().clips.length) return stop(); check(); setTimeout(place, 50); }); on('first', () => setTimeout(startGuide, 500));
  addEventListener('resize', () => setTimeout(place, 50)); addEventListener('pointerdown', e => box && e.target.closest?.('#panel,#rail,#insp') && stop(), true); // busy with something else addEventListener('dialog', () => box && (n === TIPS.length - 1 ? stop() : box.remove(), box = null)); addEventListener('keydown', e => { if (e.key === 'Escape' && box) stop(); });
}
