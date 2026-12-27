// Small helpers for building the page.
import { ICONS } from './icons.js';
export const $ = s => document.querySelector(s);
export function h(tag, props = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) { if (v == null) continue; if (k.startsWith('aria-')) { e.setAttribute(k, String(v)); continue; } if (v === false) continue; if (k === 'class') e.className = v; else if (k === 'style' && typeof v === 'object') for (const [a, b] of Object.entries(v)) e.style.setProperty(a, b); else if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (k in e && !/^(list|form|aria|data)/.test(k)) e[k] = v; else e.setAttribute(k, v === true ? '' : v); }
  e.append(...kids.flat(9).filter(x => x != null && x !== false)); return e;
}
export function icon(n, s = 18) { const t = document.createElement('template'); t.innerHTML = `<svg viewBox="0 0 24 24" width="${s}" height="${s}" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[n] || ''}</svg>`; return t.content.firstChild; }
export const btn = (label, ic, onclick, o = {}) => h('button', { type: 'button', onclick, title: o.title || (o.bare ? label : null), 'aria-label': o.bare ? label : null, class: o.class || 'btn', disabled: o.disabled, id: o.id }, ic && icon(ic, o.size), !o.bare && h('span', {}, label));
// A hint asks for something first, and goes away as soon as the video changes
export const hint = msg => { toast(msg); $('#toast').dataset.hint = '1'; };
export const endHint = () => { const t = $('#toast'); if (t.dataset.hint) t.classList.remove('on'); };
let tt; export function toast(msg, act, ms = 4200) { const t = $('#toast'); delete t.dataset.hint; t.replaceChildren(h('span', {}, msg), act ? h('button', { onclick: () => { t.classList.remove('on'); act.fn(); } }, act.label) : ''); t.classList.add('on'); clearTimeout(tt); tt = setTimeout(() => t.classList.remove('on'), ms); }
/** Sticky boxes ignore Escape. The key press is stopped too, because a second Escape would close the box anyway. */
export function modal(title, body, o = {}) {
  dispatchEvent(new Event('dialog'));
  const d = h('dialog', { class: 'modal ' + (o.class || ''), 'aria-label': title }, h('header', {}, h('h2', {}, title), h('button', { class: 'ib', 'aria-label': 'Close', onclick: () => d.close() }, icon('x'))), h('div', { class: 'mbody' }, body));
  d.addEventListener('close', () => { d.remove(); o.onclose?.(); }); d.addEventListener('pointerdown', e => { if (e.target === d && !o.sticky) d.close(); }); d.addEventListener('cancel', e => { if (o.sticky) e.preventDefault(); }); if (o.sticky) d.addEventListener('keydown', e => { if (e.key === 'Escape') e.preventDefault(); }); document.body.append(d); d.showModal(); return d;
}
export function menu(x, y, items) {
  $('.menu')?.remove(); const m = h('div', { class: 'menu', role: 'menu' }, items.filter(Boolean).map(i => i === '-' ? h('hr') : h('button', { role: 'menuitem', disabled: i.off, onclick: () => { m.remove(); i.fn(); } }, icon(i.icon || '', 16), h('span', {}, i.label), i.key && h('kbd', {}, i.key))));
  document.body.append(m); const r = m.getBoundingClientRect(); m.style.left = Math.max(6, Math.min(x, innerWidth - r.width - 6)) + 'px'; m.style.top = Math.max(6, y + r.height > innerHeight - 6 ? y - r.height : y) + 'px'; m.querySelector('button:not(:disabled)')?.focus();
  const off = e => { if (!m.contains(e.target)) { m.remove(); document.removeEventListener('pointerdown', off, true); } }; setTimeout(() => document.addEventListener('pointerdown', off, true));
  m.addEventListener('keydown', e => { const b = [...m.querySelectorAll('button:not(:disabled)')], i = b.indexOf(document.activeElement); if (e.key === 'Escape') { e.stopPropagation(); m.remove(); } if (e.key === 'ArrowDown') { e.preventDefault(); b[(i + 1) % b.length].focus(); } if (e.key === 'ArrowUp') { e.preventDefault(); b[(i - 1 + b.length) % b.length].focus(); } }); return m;
}
/** A progress box for longer jobs. Returns {set, close, stopped}. */
export function busy(title, note, onStop) {
  const bar = h('i'), txt = h('p', { class: 'note', 'aria-live': 'polite' }, note || ''), o = { stopped: false };
  const d = modal(title, [h('div', { class: 'bar' }, bar), txt, onStop && h('div', { class: 'acts' }, h('button', { class: 'btn', onclick: () => { o.stopped = true; onStop(); d.close(); } }, 'Stop'))], { sticky: true, class: 'busy' });
  o.set = (f, n) => { bar.style.width = Math.round(f * 100) + '%'; if (n) txt.textContent = n; }; o.close = () => d.close(); return o;
}
export const pickFiles = (accept, multiple) => new Promise(r => { const i = h('input', { type: 'file', accept, multiple }); i.onchange = () => r([...i.files]); i.addEventListener('cancel', () => r([])); i.click(); });
export const clock = s => s == null || !isFinite(s) ? '' : s < 60 ? `${Math.max(1, Math.round(s))} s` : `${Math.floor(s / 60)} min ${Math.round(s % 60)} s`;
export const bytes = n => n > 1e9 ? (n / 1e9).toFixed(1) + ' GB' : n > 1e6 ? Math.round(n / 1e6) + ' MB' : Math.max(1, Math.round(n / 1e3)) + ' KB';
