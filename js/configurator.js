import { ENVS, APPS, QUESTIONS, DEPLOY, GROUPS, NEXT_STEPS, freshState, heal, applyPreset, defaultsFor, advised, modelOptions, changeNote, conflicts, openItems, summary, quantity, countries } from './data.js';
import { submitRequest, quote } from './commerce.js';
import { Viewer, viewTools } from './viewer.js';
import { openBrief } from './brief.js';
import { $, $$, esc, img, say, store, tag, calm } from './util.js';

const saved = store.read();
export const state = heal(Object.assign(freshState(), saved || {}));
export const persist = () => store.write(state);
let resumed = !!saved && state.max >= 2 && !!state.env; // answers found from an earlier page load
export const restart = () => { Object.assign(state, freshState()); resumed = false; persist(); };
const STEPS = ['Select environment', 'Select application', 'Configure infrastructure', 'Deployment requirements', 'Review configuration', 'Submit preorder request'];
const SHORT = ['Where', 'Workload', 'Configure', 'Site', 'Review', 'Submit'];
const research = () => !!state.env && state.env !== 'earth';
const stepName = i => (i === 5 && research() ? 'Register interest' : STEPS[i]), stepShort = i => (i === 5 && research() ? 'Register' : SHORT[i]);
const low = t => (/^[A-Z][a-z]/.test(t) ? t[0].toLowerCase() + t.slice(1) : t); // sentence case inside a sentence, acronyms kept
const same = (a, b) => JSON.stringify(Array.isArray(a) ? [...a].sort() : a) === JSON.stringify(Array.isArray(b) ? [...b].sort() : b);
// Each environment keeps its own answers and its own progress.
function switchEnv(v) { if (state.env) state.maxBy[state.env] = state.max; state.env = v; state.max = Math.max(1, state.maxBy[v] || 0); state.ret = null; if (state.max < 2) resumed = false; applyPreset(state, v); }
// Open the questions with an industry's starting answers (Solutions page). They count as unconfirmed until the visitor changes them.
export function startFrom(v, app, answers) {
  if (state.env !== v) switchEnv(v); state.app = app; const c = state.cfg[v], t = state.touched[v], d = defaultsFor(v);
  for (const id in d) if (!t[id]) c[id] = d[id]; // whatever an earlier starting point left behind
  for (const id in answers) { c[id] = structuredClone(answers[id]); delete t[id]; }
  state.pre[v] = structuredClone(answers); state.ret = null; state.step = 2; state.max = Math.max(2, state.max); resumed = false; persist();
}

export function page(arg) {
  if (ENVS[arg]) { if (state.env !== arg) { switchEnv(arg); state.step = 1; } if (state.step === 0) state.step = 1; state.max = Math.max(state.max, state.step); }
  else if (arg === 'research' && !research()) { if (state.env) state.maxBy[state.env] = state.max; state.env = ''; state.step = state.max = 0; state.ret = null; } // from the research page: choose Ocean or Space, or carry on with one of them
  return `<div class="cfg" data-step="${state.step}"><section class="stage" aria-label="Product visualization"><div class="stage-top"><div><p class="st-name" id="st-name"></p><p class="small" id="st-sub"></p><p class="small" id="st-change"><span aria-live="polite"></span></p></div></div><div id="cfg-view"></div><div class="stage-tools" id="cfg-tools"></div></section>
  <section class="panel" aria-label="Configurator"><nav class="steps" aria-label="Configuration steps"><ol>${STEPS.map((s, i) => `<li><button type="button" data-go="${i}" aria-label="Step ${i + 1}: ${stepShort(i)}. ${stepName(i)}"><i></i><span class="stl">${stepShort(i)}</span></button></li>`).join('')}</ol><p id="st-now"></p></nav><form class="pbody" id="cfg-body" novalidate></form><div class="pfoot" id="cfg-foot"></div></section></div>`;
}
export function mount(root, nav) {
  const body = $('#cfg-body', root), foot = $('#cfg-foot', root), stage = $('.stage', root), box = $('.cfg', root); let errs = {}, busy = false, gone = false, tools, lastKey = '', lastOpts = null, lastEnv = '', seen = new Set();
  const env = () => state.env || 'earth', phone = () => innerWidth <= 820;
  const viewer = new Viewer($('#cfg-view', root), { env: env(), opts: modelOptions(state), labels: null, poster: null, pad: phone() ? 1.12 : 1, aria: 'Your configuration in 3D. Use arrow keys to rotate, plus and minus to zoom.' });
  tools = viewTools($('#cfg-tools', root), viewer, { modes: ['Exterior', 'Cutaway', 'Exploded'] });
  /* ---- stage: name, quantity line and a caption saying what the last answer did to the model ---- */
  const subline = () => { const e = env(), c = state.cfg[e]; return e === 'earth' ? `${c.count} × ${c.size}-foot module${c.count > 1 ? 's' : ''}` : `${quantity(e, c.count)}, research concept`; };
  const caption = (text, cut) => { const p = $('#st-change', root); p.firstElementChild.textContent = text || ''; $('button', p)?.remove(); if (text && cut && viewer.r && tools.mode === 'Exterior') p.insertAdjacentHTML('beforeend', ' <button type="button" class="chg" data-act="cut">Show cutaway</button>'); };
  const sync = id => {
    const e = env(), o = modelOptions(state), key = e + JSON.stringify(o); stage.className = 'stage ' + { earth: 'paper2', ocean: 'sea', space: 'dark' }[e];
    $('#st-name', root).textContent = ENVS[e].name; $('#st-sub', root).textContent = state.env ? subline() : 'Choose an environment to begin';
    if (key !== lastKey) viewer.load(e, o, viewer.o.env !== e);
    if (lastEnv !== e) caption(''); else if (id && lastOpts) { const n = changeNote(e, id, lastOpts, o, state); caption(n.text, n.inside); }
    lastKey = key; lastOpts = o; lastEnv = e;
  };
  /* ---- question rendering ---- */
  const val = (g, id) => (g === 'cfg' ? state.cfg : state.dep)[state.env][id];
  const Q = id => QUESTIONS[state.env].find(x => x.id === id);
  const unit = (x, v) => (x.unit ? x.unit[v > 1 ? 1 : 0] : '');
  const field = (g, x) => {
    const v = val(g, x.id), n = `${g}-${x.id}`, er = errs[n], ev = er ? `<p class="err" id="${n}-e">${esc(er)}</p>` : '', note = x.note ? `<p class="small mute">${x.note}</p>` : '', cn = g === 'cfg' ? `<p class="small cnote" id="${n}-n" hidden></p>` : '', desc = [g === 'cfg' ? `${n}-n` : '', er ? `${n}-e` : ''].filter(Boolean).join(' ');
    if (x.type === 'country' || x.type === 'text') return `<div class="field" data-q="${n}"><label for="${n}">${x.title}${x.req ? '' : ' <span class="mute" style="font-weight:400">(optional)</span>'}</label>${x.type === 'country' ? `<select id="${n}" name="${n}" autocomplete="country-name" ${er ? `aria-invalid="true" aria-describedby="${n}-e"` : ''}><option value="">Select a country</option>${countries().map(c => `<option ${c === v ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select>` : `<input id="${n}" name="${n}" maxlength="120" value="${esc(v)}">`}${x.hint ? `<p class="hint">${x.hint}</p>` : ''}${ev}</div>`;
    if (x.type === 'number') return `<div class="q" data-q="${n}" role="group" aria-labelledby="${n}-l" ${desc ? `aria-describedby="${desc}"` : ''}><p class="qt" id="${n}-l">${x.title}</p><div class="stepper"><button type="button" data-n="${x.id}" data-d="-1" aria-label="Fewer" ${v <= x.options[0] ? 'disabled' : ''}>−</button><output aria-live="polite">${v}${x.unit ? ` <small>${unit(x, v)}</small>` : ''}</output><button type="button" data-n="${x.id}" data-d="1" aria-label="More" ${v >= x.options[1] ? 'disabled' : ''}>+</button></div>${cn}${help(x)}</div>`;
    const multi = x.type === 'multi'; return `<fieldset class="q" data-q="${n}" ${desc ? `aria-describedby="${desc}"` : ''}><legend>${x.title}${multi ? ' <span class="mute small" style="font-weight:400">Choose any</span>' : ''}</legend><div class="opt ${x.two ? 'two' : ''}">${x.options.map(o => `<label class="${o[0] === 'advise' ? 'advise' : ''}"><input type="${multi ? 'checkbox' : 'radio'}" name="${n}" value="${o[0]}" ${(multi ? v.includes(o[0]) : v === o[0]) ? 'checked' : ''}><span class="o">${o[1]}${o[2] ? `<small>${o[2]}</small>` : ''}</span></label>`).join('')}</div>${note}${cn}${ev}${help(x)}</fieldset>`;
  };
  const help = x => (x.help ? `<button type="button" class="help" data-help="${x.id}" aria-expanded="false">Help me decide</button><div class="helpbox" hidden><p>${x.help.text}</p><p class="small mute">Pick the line that fits best.</p>${x.help.rules.map((r, i) => `<button type="button" data-rule="${x.id}:${i}" aria-pressed="${same(val('cfg', x.id), r[1])}"><span>${r[0]}</span><b>${esc(label(x, r[1]))}</b></button>`).join('')}<p class="small hstat" data-hstat></p></div>` : '');
  const label = (x, v) => (x.type === 'number' ? `${v} ${unit(x, v)}`.trim() : Array.isArray(v) ? v.map(q => x.options.find(o => o[0] === q)[1]).join(' + ') : x.options.find(o => o[0] === v)[1]);
  /* ---- step 3 status: how much is left to engineering, and answers worth a second look ---- */
  const left = ids => { const a = advised(state).map(x => x.id); return ids ? ids.filter(i => a.includes(i)).length : a.length; };
  const leftLine = () => { const k = left(), m = QUESTIONS[state.env].length; return k ? `${k} of ${m} left to engineering.` : `None of ${m} left to engineering.`; };
  const digest = ids => { const k = left(ids); return k ? `${k} of ${ids.length} left to engineering` : 'Nothing left to engineering'; };
  const listed = l => l.join(', ').replace(/, ([^,]*)$/, (l.some(t => t.includes(' and ')) ? ', and ' : ' and ') + '$1');
  const started = () => { const e = state.env, p = state.pre[e] || {}, ids = Object.keys(p).filter(id => same(state.cfg[e][id], p[id]) && !state.touched[e][id]); return ids.length ? `Started from ${low(APPS.find(a => a[0] === state.app)?.[1] || 'your workload')}: ${listed(ids.map(id => low(Q(id).title)))} ${ids.length > 1 ? 'are' : 'is'} filled in as a starting point. Change anything.` : ''; };
  const now = () => { $('#st-now', root).textContent = `Step ${state.step + 1} of 6. ${stepName(state.step)}${state.step === 2 ? '. ' + leftLine() : ''}`; };
  const after = announce => { // refresh everything on step 3 that depends on other answers, without re-rendering the questions
    if (state.step !== 2) return; const cs = conflicts(state), by = {}; for (const c of cs) for (const id of c.ids) (by[id] ||= []).push(c.text);
    for (const x of QUESTIONS[state.env]) { const el = $(`[id="cfg-${x.id}-n"]`, body), t = by[x.id]?.join(' ') || ''; if (el) { el.textContent = t ? 'Worth a second look: ' + t : ''; el.hidden = !t; } $$(`[data-rule^="${x.id}:"]`, body).forEach((b, i) => b.setAttribute('aria-pressed', same(val('cfg', x.id), x.help.rules[i][1]))); }
    const fresh = cs.filter(c => !seen.has(c.text)); seen = new Set(cs.map(c => c.text)); if (announce && fresh.length) say('Worth a second look: ' + fresh[0].text);
    GROUPS[state.env].forEach((g, i) => { const d = $(`[data-dig="${i}"]`, body); if (d) d.textContent = digest(g[1]); }); const f = $('#cfg-from', body), t = started(); if (f) { f.textContent = t; f.hidden = !t; } const l = $('#cfg-left', body); if (l) l.textContent = leftLine(); now();
  };
  const TERMS = () => (state.env === 'earth' ? 'Price and delivery are not shown because none are confirmed. You receive them in a written quotation after engineering review.' : 'No price or delivery date exists for this program.');
  const rfqLine = () => (state.rfq ? 'A request for a written quotation is included.' : 'No quotation is requested with this preorder request.');
  const views = [
    () => `<div class="stack"><h1>Where will it run?</h1><p class="mute">Earth is open for non-binding preorder requests. Ocean and Space are research programs where you register interest.</p></div><fieldset class="q" data-q="env"><legend class="sr">Environment</legend>${errs.env ? `<p class="err">${errs.env}</p>` : ''}<div class="opt">${Object.entries(ENVS).map(([k, e]) => `<label class="envopt"><input type="radio" name="env" value="${k}" ${state.env === k ? 'checked' : ''}><span class="o"><img src="${img(e.img + '-s')}" alt=""><span>${e.label}: ${e.name}<small>${e.line}</small>${tag(e.claim, e.status)}</span></span></label>`).join('')}</div><p class="small mute" id="env-n" hidden></p></fieldset>`,
    () => `<div class="stack"><h1>What will it do?</h1><p class="mute">Choose the main workload. It sets a starting point for the next step, and you can describe the rest at the end.</p></div><fieldset class="q" data-q="app"><legend class="sr">Application</legend>${errs.app ? `<p class="err">${errs.app}</p>` : ''}<div class="opt">${APPS.map(a => `<label><input type="radio" name="app" value="${a[0]}" ${state.app === a[0] ? 'checked' : ''}><span class="o">${a[1]}<small>${a[2]}</small></span></label>`).join('')}</div></fieldset>`,
    () => { const t = started(); return `<div class="stack"><h1>${{ earth: 'Configure your pod', ocean: 'Outline your vessel', space: 'Outline your platform' }[state.env]}</h1><p class="mute">Nothing on this step is required. Anything left on “Let engineering advise” goes to engineering as an open question, so you can continue at any point. ${state.env === 'earth' ? 'The model shows a concept layout, not a rated product.' : 'This is a research program, so answers guide the study.'}</p><p class="small" id="cfg-from" ${t ? '' : 'hidden'}>${esc(t)}</p><p class="small cfgstat"><span id="cfg-left">${leftLine()}</span> <button type="button" class="chg" data-act="reset">Reset this step</button></p></div>${GROUPS[state.env].map(([title, ids], i, all) => `<div class="grph"><h2>${title}</h2><p class="small mute">Section ${i + 1} of ${all.length}. <span data-dig="${i}">${digest(ids)}</span></p></div>${ids.map(id => field('cfg', Q(id))).join('')}`).join('')}`; },
    () => `<div class="stack"><h1>Where and when?</h1><p class="mute">Only country, readiness and timeline are required.</p></div>${DEPLOY[state.env].map(x => field('dep', x)).join('')}`,
    () => { const items = openItems(state), chk = items.filter(k => k.kind === 'check'), rest = items.filter(k => k.kind !== 'check'), k = left(), m = QUESTIONS[state.env].length, earth = state.env === 'earth';
      return `<div class="stack"><h1>Review your configuration</h1>${tag(ENVS[state.env].claim, ENVS[state.env].status)}</div><div class="notice" id="terms"><b>Commercial terms</b><span>${TERMS()}</span></div>
      <p id="rev-adv">${k ? `Engineering advises on ${k} of ${m} items${earth ? ' and confirms them with you before any quotation.' : '. In a research program, your answers guide the study.'}` : `You answered all ${m} items. Engineering still reviews the configuration${earth ? ' before any quotation.' : '.'}`}</p>
      <div class="btns"><button type="button" class="btn ghost" data-act="brief">Project brief (PDF)</button>${earth ? '' : '<button type="button" class="btn ghost" data-act="talk">Discuss with engineering</button>'}</div>
      ${earth ? `<div class="stack rfq"><label class="check"><input type="checkbox" id="rev-rfq" name="rfq" aria-describedby="rev-rfq-h" ${state.rfq ? 'checked' : ''}><span>Request a written quotation</span></label><p class="small mute" id="rev-rfq-h">A quotation is where price and schedule are first stated. Nothing is binding until you accept it.</p></div>` : ''}
      ${chk.length ? `<div><div class="sumh"><h2 class="h3">Worth a second look</h2></div><ul class="oq chk">${chk.map(c => `<li><span>${esc(c.text)}</span> <button type="button" class="chg" data-go="2" data-focus="cfg-${c.ids[0]}" aria-label="Change ${esc(low(c.label))}">Change</button></li>`).join('')}</ul></div>` : ''}${sumHtml()}
      <div><div class="sumh"><h2 class="h3">What engineering will settle with you</h2></div><ul class="oq">${rest.map(q => `<li>${esc(q.text)}</li>`).join('') || '<li>Nothing from your answers. Engineering will still review the configuration.</li>'}</ul></div>`; },
    () => { const e = state.env, earth = e === 'earth', custom = state.app === 'custom', ns = NEXT_STEPS[earth ? 'earth' : 'research'], recap = [ENVS[e].name, earth ? subline() : quantity(e, state.cfg[e].count), APPS.find(a => a[0] === state.app)?.[1], state.dep[e].country].filter(Boolean).join(' · ');
      return `<div class="stack"><h1>${earth ? 'Submit your preorder request' : 'Register preorder interest'}</h1><p class="mute">${earth ? 'This is a non-binding request. It reserves nothing and costs nothing.' : 'This registers your interest in a research program. No product is on sale yet.'}</p></div>
      ${errs.form ? `<div class="notice warn" role="alert"><b>Not sent</b><span>${esc(errs.form)}</span></div>` : ''}
      <div class="sendinfo"><p class="small"><b>You are sending</b> <span id="who-recap">${esc(recap)}</span>${earth ? `. <span id="who-rfq-s">${rfqLine()}</span>` : ''} <button type="button" class="chg" data-go="4">Back to review</button></p><p class="small"><b>What happens next</b></p><ol class="nextl small">${ns.map(r => `<li>${r[0]}</li>`).join('')}</ol><p class="small mute">${earth ? 'Nothing is binding until you accept a quotation.' : 'Nothing here is an order or a commitment.'}</p></div>
      <div class="notice"><b>Request privacy</b><span>Submitting sends your selected configuration and contact details to Catalyst Pod for review. No payment is taken. <a href="#faq">Learn more</a>.</span></div>
      ${[['name', 'Full name', 'text', 'name', 1], ['company', 'Company', 'text', 'organization', 1], ['email', 'Work email', 'email', 'email', 1], ['phone', 'Telephone', 'tel', 'tel', 0]].map(([k, t, ty, ac, r]) => { const er = errs['who-' + k]; return `<div class="field"><label for="who-${k}">${t}${r ? '' : ' <span class="mute" style="font-weight:400">(optional)</span>'}</label><input id="who-${k}" name="who-${k}" type="${ty}" autocomplete="${ac}" enterkeyhint="next" maxlength="160" value="${esc(state.who[k])}" ${r ? 'aria-required="true"' : ''} ${er ? `aria-invalid="true" aria-describedby="who-${k}-e"` : ''}>${er ? `<p class="err" id="who-${k}-e">${er}</p>` : ''}</div>`; }).join('')}
      <div class="field"><label for="who-about">Project description</label><textarea id="who-about" name="who-about" maxlength="3000" aria-required="true" ${errs['who-about'] ? 'aria-invalid="true" aria-describedby="who-about-e"' : 'aria-describedby="who-about-h"'}>${esc(state.who.about)}</textarea><p class="hint" id="who-about-h">${custom ? 'You chose custom requirements, so tell us what the system should do.' : 'What should the system do, and who will use it?'} One or two sentences is enough.</p>${errs['who-about'] ? `<p class="err" id="who-about-e">${errs['who-about']}</p>` : ''}</div>`; },
  ];
  // Review tables: one Change link per row; answers left to engineering fold into one row per table.
  const sumHtml = () => summary(state).map(g => { const adv = g.rows.filter(r => r[2].src === 'advise'), chg = (r, t = r[0]) => (r[2].q ? `<button type="button" class="chg" data-go="${r[2].step}" data-focus="${r[2].q}" aria-label="Change ${esc(low(t))}">Change</button>` : '');
    return `<div><div class="sumh"><h2 class="h3">${g.title}</h2></div><dl class="sum">${g.rows.filter(r => r[2].src !== 'advise').map(r => `<div><dt>${esc(r[0])}</dt><dd>${esc(r[1])}${r[2].src === 'start' ? ' <span class="small mute src">Starting value, not confirmed</span>' : ''}</dd>${chg(r)}</div>`).join('')}${adv.length ? `<div class="adv"><dt>Engineering to advise</dt><dd>${esc(adv.map(r => r[0]).join(', '))}</dd>${chg(adv[0], 'answers left to engineering')}</div>` : ''}</dl></div>`; }).join('');
  const bar = () => { $$('.steps li', root).forEach((l, i) => { l.className = i === state.step ? 'now' : i < state.step ? 'done' : ''; const b = l.firstChild; b.disabled = i > state.max; i === state.step ? b.setAttribute('aria-current', 'step') : b.removeAttribute('aria-current'); if (i === 5) { b.setAttribute('aria-label', `Step 6: ${stepShort(5)}. ${stepName(5)}`); b.lastChild.textContent = stepShort(5); } }); now(); };
  const feet = () => { const s = state.step, ret = state.ret != null && s < 4;
    foot.innerHTML = `<div class="pprog" aria-hidden="true">${STEPS.map((_, i) => `<i class="${i < s ? 'done' : i === s ? 'now' : ''}"></i>`).join('')}</div><p class="small mute pstep" aria-hidden="true">${s + 1} of 6 · ${stepName(s)}</p>${s ? '<button type="button" class="btn ghost sm" data-act="back">Back</button>' : '<span class="small mute">No payment. Nothing binding. Answers are saved in this browser tab.</span>'}${s === 5 ? `<button type="button" class="btn sm" data-act="submit" aria-busy="${busy}">${busy ? '<i class="spin" aria-hidden="true"></i> Sending' : ENVS[state.env].submit}</button>` : ret ? '<button type="button" class="btn sm" data-act="ret">Save and return to review</button>' : `<button type="button" class="btn sm" data-act="next">${s === 4 ? (state.env === 'earth' ? 'Continue to preorder' : 'Continue to registration') : 'Continue'}</button>`}`; };
  const paint = (focus = true) => {
    box.dataset.step = state.step; bar();
    body.innerHTML = (resumed && state.env ? `<div class="notice resume" id="resume"><b>Continuing your saved configuration</b><span>Your ${ENVS[state.env].name} answers are still here, saved in this browser tab.</span><div class="btns"><button type="button" class="chg" data-act="over">Start over</button></div></div>` : '') + views[state.step](); feet();
    if (state.step === 2) { seen = new Set(); after(false); }
    if (state.step === 4) quote(state).then(r => { const t = $('#terms span', root); if (t && r.status === 'priced') t.textContent = 'Pricing available.'; });
    if (focus) { const h = $('h1', body); h.tabIndex = -1; h.style.outline = 'none'; h.focus({ preventScroll: true }); const p = $('.panel', root), top = p.getBoundingClientRect().top + scrollY - (phone() ? 64 + stage.offsetHeight : 72); if (scrollY > top || phone()) scrollTo({ top: Math.max(0, phone() && state.step === 0 && scrollY < 10 ? 0 : top), behavior: 'instant' }); }
  };
  const problems = s => {
    const e = {}; if (s === 0 && !state.env) e.env = 'Select an environment to continue.'; if (s === 1 && !state.app) e.app = 'Select an application to continue.';
    if (s === 3 && state.env) for (const x of DEPLOY[state.env]) if (x.req && !String(state.dep[state.env][x.id]).trim()) e['dep-' + x.id] = { country: 'Select a country.', ready: 'Tell us how ready you are.', when: 'Choose a preferred timeline.' }[x.id];
    if (s === 5) { const w = state.who; if (w.name.trim().length < 2) e['who-name'] = 'Enter your full name.'; if (!w.company.trim()) e['who-company'] = 'Enter your company or institution.'; if (!w.email.trim()) e['who-email'] = 'Enter your work email.'; else if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(w.email.trim())) e['who-email'] = 'Enter an email like name@company.com.'; if (w.phone.trim() && !/^[+()\d\s.\-/x]{6,}$/i.test(w.phone.trim())) e['who-phone'] = 'Use digits, spaces and + only, or leave it empty.'; if (w.about.trim().length < 20) e['who-about'] = 'Describe the project in a sentence or two (at least 20 characters).'; }
    return e;
  };
  // Check steps from..to. On the first one with a missing answer, show that step with its errors.
  const check = (from, to) => {
    for (let s = from; s <= to; s++) { const e = problems(s), k = Object.keys(e); if (!k.length) continue; const moved = s !== state.step; state.step = s; errs = e; persist(); paint(false);
      const el = $(`[id="${k[0]}"]`, body) || $(`[data-q="${k[0]}"] input`, body) || $('input', body); el?.focus({ preventScroll: true }); el?.scrollIntoView({ block: 'center', behavior: calm() ? 'auto' : 'smooth' });
      say(moved ? `Step ${s + 1} needs attention before you can continue. ${e[k[0]]}` : k.length > 1 ? `${k.length} answers need attention. ${e[k[0]]}` : e[k[0]]); return false; }
    errs = {}; return true;
  };
  const focusQ = q => { const el = $(`[data-q="${q}"]`, body); if (!el) return; (el.querySelector('input:checked') || el.querySelector('input,select,button:not(:disabled)'))?.focus({ preventScroll: true }); el.scrollIntoView({ block: 'center', behavior: 'auto' }); };
  const go = (i, foc) => { if (i > state.max || i < 0) return; if (i > state.step && !check(0, i - 1)) return; state.step = i; if (i >= 4) state.ret = null; errs = {}; resumed = false; persist(); caption(''); paint(); if (foc) focusQ(foc); };
  const next = () => { if (!check(state.step, state.step)) return; state.max = Math.max(state.max, state.step + 1); go(state.step + 1); };
  const back = () => { if (!check(state.step, state.step)) return; const r = state.ret; state.max = Math.max(state.max, r); go(r); }; // "Save and return to review"
  const pictureOf = () => viewer.snapshot(1600, 800, '#e4dfd4');
  const submit = async () => {
    if (busy || !check(0, 5)) return; busy = true; $$('input,textarea', body).forEach(e => (e.disabled = true)); const b = $('[data-act=submit]', foot); b.setAttribute('aria-busy', 'true'); b.innerHTML = '<i class="spin" aria-hidden="true"></i> Sending'; say('Sending your request');
    try { const r = await submitRequest(JSON.parse(JSON.stringify(state))); if (gone) return; state.order = { ...r, snap: JSON.parse(JSON.stringify({ env: state.env, app: state.app, cfg: state.cfg, dep: state.dep, who: state.who, rfq: state.rfq, touched: state.touched, pre: state.pre })) }; try { state.order.pic = pictureOf()?.toDataURL('image/jpeg', 0.8); } catch { /* picture is optional */ } state.step = 0; persist(); busy = false; nav('confirmation'); } // a new visit to the configurator starts at the first step, answers kept
    catch (e) { if (gone) return; busy = false; errs = { form: e.message || 'Something went wrong. Please try again.' }; paint(false); $('[role=alert]', body)?.scrollIntoView({ block: 'center' }); }
  };
  const touch = id => { state.touched[state.env][id] = true; };
  root.addEventListener('submit', e => { e.preventDefault(); state.step === 5 ? submit() : state.ret != null && state.step < 4 ? back() : next(); });
  root.addEventListener('click', async e => {
    const t = e.target.closest('button'); if (!t) return; const d = t.dataset;
    if (d.go !== undefined) { if (d.focus && state.step === 4) state.ret = 4; go(+d.go, d.focus); }
    if (d.act === 'next') next(); if (d.act === 'back') go(state.step - 1); if (d.act === 'ret') back(); if (d.act === 'submit') submit();
    if (d.act === 'brief') { t.setAttribute('aria-busy', 'true'); await openBrief({ ...state, order: null }, pictureOf()); t.removeAttribute('aria-busy'); }
    if (d.act === 'talk') nav('contact-' + state.env);
    if (d.act === 'cut') { tools.run('Cutaway'); t.remove(); say('Cutaway view shown'); }
    if (d.act === 'reset') { const en = state.env; state.cfg[en] = defaultsFor(en); state.touched[en] = {}; state.pre[en] = {}; persist(); paint(false); sync(); caption(''); $('[data-act=reset]', body)?.focus({ preventScroll: true }); say('Answers on this step are reset.'); }
    if (d.act === 'over') { t.parentElement.innerHTML = '<span class="small">Clear all answers?</span><button type="button" class="chg" data-act="over-yes">Clear answers</button><button type="button" class="chg" data-act="over-no">Keep them</button>'; $('[data-act=over-no]', body)?.focus(); }
    if (d.act === 'over-yes') { restart(); errs = {}; sync(); paint(); say('Answers cleared.'); }
    if (d.act === 'over-no') { resumed = false; $('#resume', body)?.remove(); $('h1', body)?.focus({ preventScroll: true }); }
    if (d.help) { const x = t.nextElementSibling; x.hidden = !x.hidden; t.setAttribute('aria-expanded', !x.hidden); }
    if (d.rule) { const [id, i] = d.rule.split(':'), x = Q(id), v = x.help.rules[i][1]; state.cfg[state.env][id] = structuredClone(v); touch(id); redo('cfg', x, `[data-rule="${d.rule}"]`, x.type === 'multi' ? `Replaced your selection with ${label(x, v)}.` : `Set to ${label(x, v)}. You can change it above.`); say(`${x.title}: ${label(x, v)}`); after(true); }
    if (d.n) { const x = Q(d.n), c = state.cfg[state.env]; c[d.n] = Math.min(x.options[1], Math.max(x.options[0], c[d.n] + +d.d)); touch(d.n); redo('cfg', x, `[data-d="${d.d}"]`); after(true); }
  });
  // Re-render one question in place. An open help panel stays open and focus stays on the control that was used.
  const redo = (g, x, foc = 'input:checked,button', stat = '') => { const old = $(`[data-q="${g}-${x.id}"]`, body), open = old.querySelector('.helpbox')?.hidden === false, t = document.createElement('div'); t.innerHTML = field(g, x); const nw = t.firstElementChild; if (open) { nw.querySelector('.helpbox').hidden = false; nw.querySelector('.help').setAttribute('aria-expanded', 'true'); } if (stat) nw.querySelector('[data-hstat]').textContent = stat; old.replaceWith(nw); (nw.querySelector(foc + ':not(:disabled)') || nw.querySelector('button:not(:disabled),input'))?.focus({ preventScroll: true }); persist(); sync(x.id); };
  body.addEventListener('input', e => {
    const n = e.target.name || '', [g, id] = [n.split('-')[0], n.slice(n.indexOf('-') + 1)], v = e.target.value;
    if (n === 'env') { const old = state.env; if (old !== v) { switchEnv(v); const nt = $('#env-n', body); if (nt) { nt.textContent = old ? `Changing environment starts a new set of questions. Your ${ENVS[old].name} answers are kept.` : ''; nt.hidden = !old; } bar(); feet(); } }
    else if (n === 'app') { state.app = v; const set = applyPreset(state); sync(); caption(set.length ? `Starting point set for ${low(APPS.find(a => a[0] === v)[1])}. Change anything on the next step.` : ''); }
    else if (n === 'rfq') state.rfq = e.target.checked;
    else if (g === 'who') state.who[id] = v;
    else if (g === 'cfg' || g === 'dep') { const o = (g === 'cfg' ? state.cfg : state.dep)[state.env]; if (e.target.type === 'checkbox') { let a = $$(`[name="${n}"]:checked`, body).map(q => q.value); if (id === 'infra' && a.includes('none') && a.length > 1) { a = v === 'none' ? ['none'] : a.filter(q => q !== 'none'); $$(`[name="${n}"]`, body).forEach(q => (q.checked = a.includes(q.value))); } o[id] = a; } else o[id] = v; if (g === 'cfg') touch(id); }
    if (errs[n]) { delete errs[n]; e.target.closest('.field,.q')?.querySelectorAll('.err').forEach(q => q.remove()); e.target.removeAttribute('aria-invalid'); }
    persist(); if (n === 'env') sync(); if (g === 'cfg') { sync(id); const hs = e.target.closest('.q')?.querySelector('[data-hstat]'); if (hs) hs.textContent = ''; after(true); }
  });
  // Email and telephone are checked when the visitor leaves the field, in place.
  body.addEventListener('focusout', e => {
    const el = e.target, n = el.id; if (n !== 'who-email' && n !== 'who-phone') return; const msg = el.value.trim() ? problems(5)[n] : '', f = el.closest('.field'); f.querySelectorAll('.err').forEach(q => q.remove());
    if (msg) { errs[n] = msg; el.setAttribute('aria-invalid', 'true'); el.setAttribute('aria-describedby', n + '-e'); f.insertAdjacentHTML('beforeend', `<p class="err" id="${n}-e">${msg}</p>`); } else { delete errs[n]; el.removeAttribute('aria-invalid'); el.removeAttribute('aria-describedby'); }
  });
  if (state.step > 0 && !state.env) state.step = 0; if (state.step > state.max) state.step = state.max; sync(); paint(false);
  return () => { gone = true; viewer.destroy(); }; // leaving while a request is being sent drops it: the answers stay on this step
}
