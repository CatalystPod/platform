import { $, $$, say, store } from './util.js';
import * as home from './pages/home.js';
import { earth, ocean, space } from './pages/products.js';
import { technology } from './pages/technology.js';
import { solutions, research, deployment, sustainability, about, faq, contact, confirmation } from './pages/company.js';
import * as cfg from './configurator.js';

const PAGES = { home: { title: 'Modular data centers for Earth, ocean and orbit', ...home }, earth, ocean, space, technology, solutions, research, deployment, sustainability, about, faq, contact, confirmation, configure: { title: 'Configure your pod', html: cfg.page, mount: cfg.mount, bare: true } };
const MARK = '<svg viewBox="0 0 10 10" aria-hidden="true"><path fill="currentColor" d="M0 0h10v3H7.800v-.8H2.200v5.600h5.600V7H10v3H0z"/><path fill="#ff5512" d="M4 4h6v2H4z"/></svg>';
const MAIN = [['earth', 'Earth'], ['ocean', 'Ocean'], ['space', 'Space'], ['technology', 'Technology'], ['solutions', 'Solutions'], ['deployment', 'Deployment']];
const MORE = [['research', 'Research and development'], ['sustainability', 'Sustainability'], ['about', 'About Catalyst Pod'], ['faq', 'Questions'], ['contact', 'Contact engineering']];
const a = ([k, t], c = '') => `<a href="#${k}" ${c}>${t}</a>`;
$('#top').innerHTML = `<div class="wrap bar"><a class="logo" href="#home" aria-label="Catalyst Pod home">${MARK}<span>Catalyst Pod</span></a><nav class="nav" aria-label="Main">${MAIN.map(x => a(x)).join('')}<div class="has-drop"><button type="button" aria-expanded="false" aria-controls="drop">Company<span class="sr" id="co-here"></span> <svg viewBox="0 0 10 6" aria-hidden="true"><path d="M1 1l4 4 4-4" fill="none" stroke="currentColor" stroke-width="1.600"/></svg></button><div class="drop" id="drop">${MORE.map(x => a(x)).join('')}</div></div></nav><a class="btn sm" id="pre" href="#configure">Preorder a Pod</a><button class="burger" type="button" aria-label="Menu" aria-expanded="false" aria-controls="sheet"><i></i><i></i></button></div><nav class="sheet" id="sheet" aria-label="Mobile"><div class="wrap">${MAIN.map(x => a(x)).join('')}${MORE.map(x => a(x, 'class="lesser"')).join('')}</div></nav>`;
$('#foot').innerHTML = `<div class="wrap"><nav aria-label="Footer"><div class="stack foot-cta"><p class="h2">Put computing where the work is.</p><a class="btn" href="#configure">Preorder a Pod</a></div><h2 class="sr">Site map</h2><div><h3>Products</h3><ul>${[['earth', 'Catalyst Earth'], ['ocean', 'Catalyst Ocean'], ['space', 'Catalyst Space']].map(x => `<li>${a(x)}</li>`).join('')}</ul></div><div><h3>Engineering</h3><ul>${[['technology', 'Technology'], ['deployment', 'Deployment process'], ['research', 'Research and development'], ['sustainability', 'Sustainability']].map(x => `<li>${a(x)}</li>`).join('')}</ul></div><div><h3>Company</h3><ul>${[['solutions', 'Solutions and industries'], ['about', 'About'], ['faq', 'Questions'], ['contact', 'Contact engineering']].map(x => `<li>${a(x)}</li>`).join('')}</ul></div></nav><div class="legal"><p>Catalyst Pod is a project of Axal VC Group (Axal VC Management LLC and Axal VC Holdings, LLC).</p><p>All images are renderings of design concepts. Specifications are engineering targets, proposals or research concepts unless marked as validated. Preorder requests are non-binding.</p><p>Submitted requests are stored for review. No payment is taken.</p></div></div>`;

const root = $('#main'), top = $('#top'); let clean = null, now = null, view = null;
const nav = k => { if (location.hash === '#' + k) route(); else location.hash = k; };
// The page behind the open menu is out of reach for keyboard and screen readers.
const sheet = on => { document.body.classList.toggle('menu-open', on); root.inert = $('#foot').inert = on; $('.burger').setAttribute('aria-expanded', on); };
const closeMenus = () => { sheet(false); $('#drop').classList.remove('open'); $('.has-drop button').setAttribute('aria-expanded', 'false'); };
function route() {
  const [k, arg] = (location.hash.slice(1) || 'home').split('-'); const key = PAGES[k] ? k : 'home', p = PAGES[key]; closeMenus(); $$('dialog[open]').forEach(d => d.close());
  if (typeof clean === 'function') clean(); clean = null; view?.remove(); view = document.createElement('div'); view.innerHTML = p.html(arg); root.replaceChildren(view); // a fresh node drops the old page's listeners
  document.title = key === 'home' ? 'Catalyst Pod' : `${p.title} | Catalyst Pod`; top.dataset.solid = p.bare ? 1 : ''; $('#foot').hidden = !!p.bare;
  $$('#top a').forEach(l => (l.getAttribute('href') === '#' + key ? l.setAttribute('aria-current', 'page') : l.removeAttribute('aria-current'))); const pre = $('#pre'), own = ['earth', 'ocean', 'space'].includes(key); pre.setAttribute('href', own ? '#configure-' + key : '#configure'); // the button stays on every page; a product page opens its own product
  const co = MORE.some(m => m[0] === key); db.classList.toggle('here', co); $('#co-here').textContent = co ? ' (current section)' : ''; $('#foot').classList.toggle('no-cta', key === 'confirmation' || key === 'contact' || !!view.querySelector(':scope > section.band.graph:last-child'));
  scrollTo({ top: 0, behavior: 'instant' }); solid();
  clean = p.mount?.(view, nav, arg) || null; if (now) { root.focus({ preventScroll: true }); say(document.title); } now = key;
}
const solid = () => top.classList.toggle('solid', !!top.dataset.solid || scrollY > 40 || !view?.querySelector('.hero,.photo:first-child,.dark:first-child'));
addEventListener('scroll', solid, { passive: true }); addEventListener('hashchange', route);
$('.burger').onclick = () => sheet(!document.body.classList.contains('menu-open')); matchMedia('(min-width:1081px)').addEventListener('change', () => closeMenus()); // a turned tablet has no menu button to close it
const db = $('.has-drop button'); db.onclick = () => { const o = $('#drop').classList.toggle('open'); db.setAttribute('aria-expanded', o); };
$('.has-drop').addEventListener('focusout', e => { if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) { $('#drop').classList.remove('open'); db.setAttribute('aria-expanded', 'false'); } });
document.addEventListener('click', e => { if (!e.target.closest('.has-drop')) { $('#drop').classList.remove('open'); db.setAttribute('aria-expanded', 'false'); } const l = e.target.closest('a[href^="#"]'); if (l && l.getAttribute('href') === location.hash) { e.preventDefault(); route(); } if (e.target.closest('[data-skip]')) { e.preventDefault(); root.focus(); } });
document.addEventListener('keydown', e => { if (e.key === 'Escape') { const m = document.body.classList.contains('menu-open'), d = $('#drop').classList.contains('open'); closeMenus(); if (m) $('.burger').focus(); else if (d) db.focus(); } });
window.claude?.hot?.snapshot?.(() => ({ s: { ...cfg.state }, c: window.__contact || null }));
const boot = d => { if (d?.s) { Object.assign(cfg.state, d.s); store.write(cfg.state); } route(); };
window.claude?.hot?.ready ? window.claude.hot.ready(boot) : boot();
