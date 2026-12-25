import { ENVS, APPS, QUESTIONS, DEPLOY, freshState, modelOptions, openQuestions, summary, countries } from './data.js';
import { submitRequest, quote } from './commerce.js';
import { Viewer, viewTools } from './viewer.js';
import { openBrief } from './brief.js';
import { $, $$, esc, img, say, store, tag, calm } from './util.js';

export const state = Object.assign(freshState(), store.read() || {});
export const persist = () => store.write(state);
export const restart = () => { Object.assign(state, freshState()); persist(); };
const STEPS = ['Select environment', 'Select application', 'Configure infrastructure', 'Deployment requirements', 'Review configuration', 'Submit'];

export function page(arg) {
  if (ENVS[arg]) { if (state.env !== arg) { state.env = arg; state.max = Math.max(state.max, 1); } if (state.step === 0) state.step = 1; state.max = Math.max(state.max, state.step); }
  return `<div class="cfg"><section class="stage" aria-label="Product visualization"><div class="stage-top"><div><h2 id="st-name"></h2><p class="small" id="st-sub"></p></div></div><div id="cfg-view"></div><div class="stage-tools" id="cfg-tools"></div></section>
  <section class="panel" aria-label="Configurator"><nav class="steps" aria-label="Configuration steps"><ol>${STEPS.map((s, i) => `<li><button type="button" data-go="${i}" aria-label="Step ${i + 1}: ${s}"><i></i></button></li>`).join('')}</ol><p id="st-now"></p></nav><form class="pbody" id="cfg-body" novalidate></form><div class="pfoot" id="cfg-foot"></div></section></div>`;
}
export function mount(root, nav) {
  const body = $('#cfg-body', root), foot = $('#cfg-foot', root), stage = $('.stage', root); let errs = {}, busy = false, sending = '', tools, lastKey = '';
  const env = () => state.env || 'earth';
  const viewer = new Viewer($('#cfg-view', root), { env: env(), opts: modelOptions(state), labels: null, poster: null, aria: 'Your configuration in 3D. Use arrow keys to rotate, plus and minus to zoom.' });
  tools = viewTools($('#cfg-tools', root), viewer, { modes: ['Exterior', 'Cutaway', 'Exploded'] });
  const sync = () => {
    const e = env(), key = e + JSON.stringify(modelOptions(state)); stage.className = 'stage ' + { earth: 'paper2', ocean: 'sea', space: 'dark' }[e];
    $('#st-name', root).textContent = ENVS[e].name; const c = state.cfg[e]; $('#st-sub', root).textContent = !state.env ? 'Choose an environment to begin' : e === 'earth' ? `${c.count} × ${c.size}-foot module${c.count > 1 ? 's' : ''}` : e === 'ocean' ? `${c.count} vessel${c.count > 1 ? 's' : ''}, research concept` : `${c.count} payload module${c.count > 1 ? 's' : ''}, research concept`;
    if (key !== lastKey) { const newEnv = viewer.o.env !== e, grew = !newEnv; lastKey = key; viewer.load(e, modelOptions(state), newEnv); }
  };
  /* ---- question rendering ---- */
  const val = (g, id) => (g === 'cfg' ? state.cfg : state.dep)[state.env][id];
  const field = (g, x) => {
    const v = val(g, x.id), n = `${g}-${x.id}`, er = errs[n], ev = er ? `<p class="err" id="${n}-e">${esc(er)}</p>` : '', note = x.note ? `<p class="small mute">${x.note}</p>` : '';
    if (x.type === 'country' || x.type === 'text') return `<div class="field" data-q="${n}"><label for="${n}">${x.title}${x.req ? '' : ' <span class="mute" style="font-weight:400">(optional)</span>'}</label>${x.type === 'country' ? `<select id="${n}" name="${n}" autocomplete="country-name" ${er ? `aria-invalid="true" aria-describedby="${n}-e"` : ''}><option value="">Select a country</option>${countries().map(c => `<option ${c === v ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select>` : `<input id="${n}" name="${n}" maxlength="120" value="${esc(v)}">`}${x.hint ? `<p class="hint">${x.hint}</p>` : ''}${ev}</div>`;
    if (x.type === 'number') return `<div class="q" data-q="${n}" role="group" aria-labelledby="${n}-l"><p class="qt" id="${n}-l">${x.title}</p><div class="stepper"><button type="button" data-n="${x.id}" data-d="-1" aria-label="Fewer" ${v <= x.options[0] ? 'disabled' : ''}>−</button><output aria-live="polite">${v}</output><button type="button" data-n="${x.id}" data-d="1" aria-label="More" ${v >= x.options[1] ? 'disabled' : ''}>+</button></div>${help(x)}</div>`;
    const multi = x.type === 'multi'; return `<fieldset class="q" data-q="${n}" ${er ? `aria-describedby="${n}-e"` : ''}><legend>${x.title}${multi ? ' <span class="mute small" style="font-weight:400">Choose any</span>' : ''}</legend><div class="opt ${x.two ? 'two' : ''}">${x.options.map(o => `<label class="${o[0] === 'advise' ? 'advise' : ''}"><input type="${multi ? 'checkbox' : 'radio'}" name="${n}" value="${o[0]}" ${(multi ? v.includes(o[0]) : v === o[0]) ? 'checked' : ''}><span class="o">${o[1]}${o[2] ? `<small>${o[2]}</small>` : ''}</span></label>`).join('')}</div>${note}${ev}${help(x)}</fieldset>`;
  };
  const help = x => (x.help ? `<button type="button" class="help" data-help="${x.id}" aria-expanded="false">Help me decide</button><div class="helpbox" hidden><p>${x.help.text}</p>${x.help.rules.map((r, i) => `<button type="button" data-rule="${x.id}:${i}"><span>${r[0]}</span><b>${esc(label(x, r[1]))}</b></button>`).join('')}</div>` : '');
  const label = (x, v) => (x.type === 'number' ? v : Array.isArray(v) ? v.map(q => x.options.find(o => o[0] === q)[1]).join(' + ') : x.options.find(o => o[0] === v)[1]);
  const views = [
    () => `<div class="stack"><h1>Where will it run?</h1><p class="mute">Each environment has its own product and its own questions.</p></div><fieldset class="q" data-q="env"><legend class="sr">Environment</legend><div class="opt">${Object.entries(ENVS).map(([k, e]) => `<label class="envopt"><input type="radio" name="env" value="${k}" ${state.env === k ? 'checked' : ''}><span class="o"><img src="${img(e.img + '-s')}" alt=""><span>${e.label}: ${e.name}<small>${e.line}</small>${tag(e.claim, e.status)}</span></span></label>`).join('')}</div>${errs.env ? `<p class="err">${errs.env}</p>` : ''}</fieldset>`,
    () => `<div class="stack"><h1>What will it do?</h1><p class="mute">Choose the main workload. You can describe the rest at the end.</p></div><fieldset class="q" data-q="app"><legend class="sr">Application</legend><div class="opt">${APPS.map(a => `<label><input type="radio" name="app" value="${a[0]}" ${state.app === a[0] ? 'checked' : ''}><span class="o">${a[1]}<small>${a[2]}</small></span></label>`).join('')}</div>${errs.app ? `<p class="err">${errs.app}</p>` : ''}</fieldset>`,
    () => `<div class="stack"><h1>${{ earth: 'Configure your pod', ocean: 'Outline your vessel', space: 'Outline your platform' }[state.env]}</h1><p class="mute">Tell us what you need. Where you are unsure, leave it to engineering. ${state.env === 'earth' ? 'The model shows a concept layout, not a rated product.' : 'This is a research program, so answers guide the study.'}</p></div>${QUESTIONS[state.env].map(x => field('cfg', x)).join('')}`,
    () => `<div class="stack"><h1>Where and when?</h1><p class="mute">Only country, readiness and timeline are required.</p></div>${DEPLOY[state.env].map(x => field('dep', x)).join('')}`,
    () => { const oq = openQuestions(state); return `<div class="stack"><h1>Review your configuration</h1>${tag(ENVS[state.env].claim, ENVS[state.env].status)}</div>${sumHtml(true)}<div><div class="sumh"><h3>Outstanding engineering questions</h3></div><ul class="oq">${oq.map(q => `<li>${esc(q)}</li>`).join('') || '<li>None from your answers. Engineering will still review the configuration.</li>'}</ul></div>
      <div class="notice" id="terms"><b>Commercial terms</b><span>Checking for confirmed pricing…</span></div><div class="btns"><button type="button" class="btn ghost" data-act="brief">Project brief (PDF)</button>${state.env === 'earth' ? '<button type="button" class="btn ghost" data-act="rfq">Request a quotation</button>' : '<button type="button" class="btn ghost" data-act="talk">Discuss with engineering</button>'}</div>`; },
    () => `<div class="stack"><h1>${state.env === 'earth' ? (state.rfq ? 'Request a quotation' : 'Submit your preorder request') : 'Register preorder interest'}</h1><p class="mute">${state.env === 'earth' ? 'This is a non-binding request. It reserves nothing and costs nothing.' : 'This registers your interest in a research program. No product is on sale yet.'}</p></div>
      ${errs.form ? `<div class="notice warn" role="alert"><b>Not sent</b><span>${esc(errs.form)}</span></div>` : ''}
      ${[['name', 'Full name', 'text', 'name', 1], ['company', 'Company', 'text', 'organization', 1], ['email', 'Work email', 'email', 'email', 1], ['phone', 'Telephone', 'tel', 'tel', 0]].map(([k, t, ty, ac, r]) => { const e = errs['who-' + k]; return `<div class="field"><label for="who-${k}">${t}${r ? '' : ' <span class="mute" style="font-weight:400">(optional)</span>'}</label><input id="who-${k}" name="who-${k}" type="${ty}" autocomplete="${ac}" maxlength="160" value="${esc(state.who[k])}" ${r ? 'aria-required="true"' : ''} ${e ? `aria-invalid="true" aria-describedby="who-${k}-e"` : ''}>${e ? `<p class="err" id="who-${k}-e">${e}</p>` : ''}</div>`; }).join('')}
      <div class="field"><label for="who-about">Project description</label><textarea id="who-about" name="who-about" maxlength="3000" aria-required="true" ${errs['who-about'] ? 'aria-invalid="true" aria-describedby="who-about-e"' : 'aria-describedby="who-about-h"'}>${esc(state.who.about)}</textarea><p class="hint" id="who-about-h">What should the system do, who will use it, and what would make it a success?</p>${errs['who-about'] ? `<p class="err" id="who-about-e">${errs['who-about']}</p>` : ''}</div>
      ${state.env === 'earth' ? `<label class="check"><input type="checkbox" id="who-rfq" name="rfq" ${state.rfq ? 'checked' : ''}><span>Include a request for quotation</span></label>` : ''}
      <div class="notice"><b>This is a prototype</b><span>Your details stay in this browser tab. Nothing is sent, and the reference number you receive is simulated.</span></div>`,
  ];
  const sumHtml = edit => summary(state).map(g => `<div><div class="sumh"><h3>${g.title}</h3>${edit ? `<button type="button" data-go="${g.step}" aria-label="Edit ${g.title.toLowerCase()}">Edit</button>` : ''}</div><dl class="sum">${g.rows.map(r => `<div><dt>${esc(r[0])}</dt><dd>${esc(r[1])}</dd></div>`).join('')}</dl></div>`).join('');
  const paint = (focus = true) => {
    $$('.steps li', root).forEach((l, i) => { l.className = i === state.step ? 'now' : i < state.step ? 'done' : ''; const b = l.firstChild; b.disabled = i > state.max; i === state.step ? b.setAttribute('aria-current', 'step') : b.removeAttribute('aria-current'); });
    const last = state.env && state.env !== 'earth' ? 'Register interest' : 'Submit preorder'; $('#st-now', root).textContent = `Step ${state.step + 1} of 6. ${state.step === 5 ? last : STEPS[state.step]}`;
    body.innerHTML = views[state.step](); foot.innerHTML = `${state.step ? '<button type="button" class="btn ghost sm" data-act="back">Back</button>' : '<span class="small mute">No payment. Nothing binding.</span>'}${state.step === 5 ? `<button type="button" class="btn sm" data-act="submit" aria-busy="${busy}">${busy ? '<i class="spin" aria-hidden="true"></i> Sending' : ENVS[state.env].submit}</button>` : `<button type="button" class="btn sm" data-act="next">${state.step === 4 ? (state.env === 'earth' ? 'Continue to preorder' : 'Continue to registration') : 'Continue'}</button>`}`;
    if (state.step === 4) quote(state).then(r => { const t = $('#terms span', root); if (t) t.textContent = r.status === 'priced' ? 'Pricing available.' : state.env === 'earth' ? 'Price, deposit and delivery are not shown because none are confirmed. You receive them in a written quotation after engineering review.' : 'No price, deposit or delivery date exists for this program.'; });
    if (focus) { const h = $('h1', body); h.tabIndex = -1; h.style.outline = 'none'; h.focus({ preventScroll: true }); const p = $('.panel', root), top = p.getBoundingClientRect().top + scrollY - (innerWidth <= 820 ? 64 + stage.offsetHeight : 72); if (scrollY > top || innerWidth <= 820) scrollTo({ top: Math.max(0, innerWidth <= 820 && state.step === 0 && scrollY < 10 ? 0 : top), behavior: 'instant' }); }
  };
  const validate = () => {
    errs = {}; const s = state.step; if (s === 0 && !state.env) errs.env = 'Select an environment to continue.'; if (s === 1 && !state.app) errs.app = 'Select an application to continue.';
    if (s === 3) for (const x of DEPLOY[state.env]) if (x.req && !String(val('dep', x.id)).trim()) errs['dep-' + x.id] = { country: 'Select a country.', ready: 'Tell us how ready you are.', when: 'Choose a preferred timeline.' }[x.id];
    if (s === 5) { const w = state.who; if (w.name.trim().length < 2) errs['who-name'] = 'Enter your full name.'; if (!w.company.trim()) errs['who-company'] = 'Enter your company or institution.'; if (!w.email.trim()) errs['who-email'] = 'Enter your work email.'; else if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(w.email.trim())) errs['who-email'] = 'Enter an email like name@company.com.'; if (w.phone.trim() && !/^[+()\d\s.\-/x]{6,}$/i.test(w.phone.trim())) errs['who-phone'] = 'Use digits, spaces and + only, or leave it empty.'; if (w.about.trim().length < 20) errs['who-about'] = 'Describe the project in a sentence or two (at least 20 characters).'; }
    const k = Object.keys(errs); if (k.length) { paint(false); const el = $(`#${k[0]}`, body) || $(`[data-q="${k[0]}"] input`, body) || $('input', body); el?.focus({ preventScroll: true }); el?.scrollIntoView({ block: 'center', behavior: calm() ? 'auto' : 'smooth' }); say(k.length > 1 ? `${k.length} answers need attention. ${errs[k[0]]}` : errs[k[0]]); return false; } return true;
  };
  const go = i => { if (i > state.max) return; state.step = i; errs = {}; persist(); paint(); };
  const next = () => { if (!validate()) return; state.max = Math.max(state.max, state.step + 1); go(state.step + 1); };
  const pictureOf = () => viewer.snapshot(1600, 800, '#e4dfd4');
  const submit = async () => {
    if (busy || !validate()) return; busy = true; $$('input,textarea', body).forEach(e => (e.disabled = true)); const b = $('[data-act=submit]', foot); b.setAttribute('aria-busy', 'true'); b.innerHTML = '<i class="spin" aria-hidden="true"></i> Sending'; say('Sending your request');
    try { const r = await submitRequest(JSON.parse(JSON.stringify(state))); state.order = { ...r, snap: JSON.parse(JSON.stringify({ env: state.env, app: state.app, cfg: state.cfg, dep: state.dep, who: state.who, rfq: state.rfq })) }; try { state.order.pic = pictureOf()?.toDataURL('image/jpeg', 0.8); } catch { /* picture is optional */ } persist(); busy = false; nav('confirmation'); }
    catch (e) { busy = false; errs = { form: e.message || 'Something went wrong. Please try again.' }; paint(false); $('[role=alert]', body)?.scrollIntoView({ block: 'center' }); }
  };
  root.addEventListener('submit', e => { e.preventDefault(); state.step === 5 ? submit() : next(); });
  root.addEventListener('click', async e => {
    const t = e.target.closest('button'); if (!t) return; const d = t.dataset;
    if (d.go !== undefined) go(+d.go);
    if (d.act === 'next') next(); if (d.act === 'back') go(state.step - 1); if (d.act === 'submit') submit();
    if (d.act === 'brief') { t.setAttribute('aria-busy', 'true'); await openBrief({ ...state, order: null }, pictureOf()); t.removeAttribute('aria-busy'); }
    if (d.act === 'rfq') { state.rfq = true; next(); } if (d.act === 'talk') nav('contact');
    if (d.help) { const x = t.nextElementSibling; x.hidden = !x.hidden; t.setAttribute('aria-expanded', !x.hidden); }
    if (d.rule) { const [id, i] = d.rule.split(':'), x = QUESTIONS[state.env].find(q => q.id === id); state.cfg[state.env][id] = structuredClone(x.help.rules[i][1]); redo('cfg', x); say(`${x.title}: ${label(x, x.help.rules[i][1])}`); }
    if (d.n) { const x = QUESTIONS[state.env].find(q => q.id === d.n), c = state.cfg[state.env]; c[d.n] = Math.min(x.options[1], Math.max(x.options[0], c[d.n] + +d.d)); redo('cfg', x, `[data-d="${d.d}"]`); }
  });
  const redo = (g, x, foc = 'input:checked,button') => { const old = $(`[data-q="${g}-${x.id}"]`, body), t = document.createElement('div'); t.innerHTML = field(g, x); const nw = t.firstElementChild; old.replaceWith(nw); (nw.querySelector(foc + ':not(:disabled)') || nw.querySelector('button:not(:disabled),input'))?.focus({ preventScroll: true }); persist(); sync(); };
  body.addEventListener('input', e => {
    const n = e.target.name || '', [g, id] = [n.split('-')[0], n.slice(n.indexOf('-') + 1)], v = e.target.value;
    if (n === 'env') { state.env = v; state.max = 1; } else if (n === 'app') state.app = v; else if (n === 'rfq') state.rfq = e.target.checked; else if (g === 'who') state.who[id] = v;
    else if (g === 'cfg' || g === 'dep') { const o = (g === 'cfg' ? state.cfg : state.dep)[state.env]; if (e.target.type === 'checkbox') { let a = $$(`[name="${n}"]:checked`, body).map(q => q.value); if (id === 'infra' && a.includes('none') && a.length > 1) { a = v === 'none' ? ['none'] : a.filter(q => q !== 'none'); $$(`[name="${n}"]`, body).forEach(q => (q.checked = a.includes(q.value))); } o[id] = a; } else o[id] = v; }
    if (errs[n]) { delete errs[n]; e.target.closest('.field,.q')?.querySelectorAll('.err').forEach(q => q.remove()); e.target.removeAttribute('aria-invalid'); }
    persist(); if (n === 'env' || g === 'cfg') sync();
  });
  if (state.step > 1 && !state.env) state.step = 0; sync(); paint(false);
  return () => viewer.destroy();
}
