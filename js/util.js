export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];
export const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
export const say = t => { const l = $('#live'); if (l) { l.textContent = ''; setTimeout(() => (l.textContent = t), 60); } };
export const img = n => `assets/img/${n}.webp`;
export const pic = (n, alt, x = '') => `<img src="${img(n)}" srcset="${img(n + '-s')} 960w, ${img(n)} 2000w" sizes="100vw" alt="${esc(alt)}" loading="lazy" decoding="async" ${x}>`;

// Same picture with a portrait plate for phones.
export const tall = (n, alt, x = '') => `<picture><source media="(max-width:820px)" srcset="${img(n + '-p')}">${pic(n, alt, x)}</picture>`;

// How firmly a statement can be relied on. Used across every page.
export const CLAIMS = {
  validated: ['Validated specification', 'Tested by us, with evidence we can send you.'],
  reference: ['Published standard', 'Set by an external standard, such as ISO container dimensions.'],
  target: ['Engineering target', 'What we are designing towards. Confirmed only in a quotation.'],
  proposed: ['Proposed capability', 'Planned scope, open to change with customer requirements.'],
  research: ['Research concept', 'Under study. It may change substantially or not proceed.'],
};
export const tag = (k, t) => `<span class="tag ${k}"><i aria-hidden="true"></i>${t || CLAIMS[k][0]}</span>`;
export const specs = rows => `<dl class="spec">${rows.map(([a, b, c]) => `<div><dt>${a}</dt><dd>${b}</dd><dd class="tag ${c}"><i aria-hidden="true"></i>${CLAIMS[c][0]}</dd></div>`).join('')}</dl>`;

// Small persistent store: survives reloads in this browser when storage is available.
const KEY = 'catalyst-pod-v1';
export const store = {
  read() { try { return JSON.parse(sessionStorage.getItem(KEY)) || window.claude?.hot?.data?.s || null; } catch { return window.claude?.hot?.data?.s || null; } },
  write(v) { this.last = v; try { sessionStorage.setItem(KEY, JSON.stringify(v)); } catch { /* storage unavailable: state lives for this visit only */ } },
};
