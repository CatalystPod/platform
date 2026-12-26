// Project brief: drawn page by page on canvas, shown in a dialog, and saved as a PDF.
import { ENVS, summary, openItems } from './data.js';
import { $, esc, say } from './util.js';
const W = 1240, H = 1754, M = 96, INK = '#0d0e0f', MUTE = '#54575a', PAPER = '#fbf9f5', ORG = '#ff5512';
const F = (w, s, st = 100) => `${w} ${s}px Archivo, Arial, sans-serif`;
const NOTE = { start: 'Starting value, not confirmed' };
const CONTACT = [['Name', 'name'], ['Company', 'company'], ['Work email', 'email'], ['Telephone', 'phone'], ['Project description', 'about']];
const today = () => new Date().toLocaleDateString('en', { year: 'numeric', month: 'long', day: 'numeric' });
const terms = s => [['Price', s.env === 'earth' ? 'Not quoted. Pricing is provided only in a written quotation.' : 'None. No price exists for this research program.'], ['Delivery', s.env === 'earth' ? 'Not quoted. Your timeline is a preference, not a commitment by either party.' : 'None. Your timeline is a preference, not a commitment by either party.'], ['Status', s.env === 'earth' ? 'A preorder request is non-binding. No payment has been taken.' : 'Registration of interest in a research program. No product is on sale and no payment has been taken.']];
export async function pagesFor(s, picture) {
  await document.fonts?.ready; const pages = []; let c, x, y;
  const mark = (px, py, k) => { x.fillStyle = INK; x.beginPath(); [[0, 0], [10, 0], [10, 3], [7.8, 3], [7.8, 2.2], [2.2, 2.2], [2.2, 7.8], [7.8, 7.8], [7.8, 7], [10, 7], [10, 10], [0, 10]].forEach(([a, b], i) => x[i ? 'lineTo' : 'moveTo'](px + a * k, py + b * k)); x.fill(); x.fillStyle = ORG; x.fillRect(px + 4 * k, py + 4 * k, 6 * k, 2 * k); };
  const page = () => { c = document.createElement('canvas'); c.width = W; c.height = H; x = c.getContext('2d'); x.fillStyle = PAPER; x.fillRect(0, 0, W, H); x.textBaseline = 'alphabetic'; try { x.fontStretch = 'semi-expanded'; } catch { /* optional */ } mark(M, 72, 3.6); x.fillStyle = INK; x.font = F(640, 26); x.fillText('Catalyst Pod', M + 52, 100); try { x.fontStretch = 'normal'; } catch { /* optional */ } x.font = F(400, 20); x.fillStyle = MUTE; x.textAlign = 'right'; x.fillText('Project brief' + (s.order ? '  ' + s.order.reference + (s.order.simulated ? ' (simulated)' : '') : ''), W - M, 98); x.textAlign = 'left'; pages.push(c); y = 160; };
  const wrap = (t, w) => { const out = []; for (const para of String(t).split('\n')) { let l = ''; for (const word of para.split(' ')) { let cand = l ? l + ' ' + word : word; if (x.measureText(cand).width > w) { if (l) out.push(l); l = word; while (x.measureText(l).width > w) { let k = l.length; while (x.measureText(l.slice(0, k)).width > w) k--; out.push(l.slice(0, k)); l = l.slice(k); } } else l = cand; } out.push(l); } return out; };
  const need = h => { if (y + h > H - 120) page(); };
  const head = t => { need(120); y += 34; x.fillStyle = INK; x.font = F(600, 28); x.fillText(t, M, y); y += 16; x.fillRect(M, y, W - 2 * M, 3); y += 6; };
  const row = (a, b, c) => { x.font = F(400, 21); const A = wrap(a, 370); x.font = F(500, 21); const L = wrap(b, 640); if (L.length > 45) { for (let k = 0; k < L.length; k += 45) row(k ? '' : a, L.slice(k, k + 45).join('\n')); return; } /* longer than a page */ if (c) { x.font = F(400, 19); L.push(...wrap(c, 640).map(t => [t])); } const n = Math.max(A.length, L.length); need(n * 29 + 24); y += 32; x.font = F(400, 21); x.fillStyle = MUTE; A.forEach((l, i) => x.fillText(l, M, y + i * 29)); L.forEach((l, i) => { const note = Array.isArray(l); x.font = note ? F(400, 19) : F(500, 21); x.fillStyle = note ? MUTE : INK; x.fillText(note ? l[0] : l, M + 400, y + i * 29); }); y += (n - 1) * 29 + 14; x.fillStyle = '#0d0e0f26'; x.fillRect(M, y, W - 2 * M, 1); };
  page(); const E = ENVS[s.env];
  x.fillStyle = INK; try { x.fontStretch = 'expanded'; } catch { /* optional */ } x.font = F(580, 68); x.fillText(E.name, M - 3, y + 74); try { x.fontStretch = 'normal'; } catch { /* optional */ } y += 112; x.font = F(400, 24); x.fillStyle = MUTE; x.fillText(E.status + '. Prepared ' + today() + '.', M, y); y += 28;
  if (picture) { const w = W - 2 * M, h = Math.round((w * picture.height) / picture.width); x.drawImage(picture, M, y, w, h); y += h + 26; x.font = F(400, 18); x.fillStyle = MUTE; x.fillText('Concept visualization of the requested configuration. Not to scale and not a specification.', M, y); y += 8; }
  for (const g of summary(s)) { head(g.title); g.rows.forEach(r => row(r[0], r[1], NOTE[r[2]?.src])); y += 18; }
  head('Outstanding engineering questions'); openItems(s).forEach(k => row(k.label, k.text)); y += 18;
  if (s.who.name || s.who.company) { head('Contact'); for (const [a, k] of CONTACT) if (s.who[k]) row(a, s.who[k]); y += 18; }
  head('Commercial terms'); terms(s).forEach(r => row(...r));
  pages.forEach((p, i) => { const g = p.getContext('2d'); g.font = F(400, 18); g.fillStyle = MUTE; g.fillText('Project brief. Requested values come from the customer and are not validated product specifications.', M, H - 60); g.textAlign = 'right'; g.fillText(`${i + 1} / ${pages.length}`, W - M, H - 60); g.textAlign = 'left'; });
  return pages;
}
// The same document as the PDF, as plain text: date, reference, answers, open questions, contact and terms.
export function asText(s) {
  const who = s.who.name || s.who.company ? ['Contact', ...CONTACT.filter(r => s.who[r[1]]).map(r => `- ${r[0]}: ${s.who[r[1]]}`), ''] : [];
  return [`Catalyst Pod project brief: ${ENVS[s.env].name}`, `${ENVS[s.env].status}. Prepared ${today()}.`, ...(s.order ? [`Reference: ${s.order.reference}${s.order.simulated ? " (simulated)" : ""}`] : []), '', ...summary(s).flatMap(g => [g.title, ...g.rows.map(r => `- ${r[0]}: ${r[1]}${NOTE[r[2]?.src] ? ` (${NOTE[r[2].src].toLowerCase()})` : ''}`), '']), 'Outstanding engineering questions', ...openItems(s).map(k => `- ${k.label}: ${k.text}`), '', ...who, 'Commercial terms', ...terms(s).map(r => `- ${r[0]}: ${r[1]}`), '', 'Project brief. Requested values come from the customer and are not validated product specifications.'].join('\n');
}
// Readable version of the brief for narrow screens, where the page images are too small to read.
const asHtml = s => `${summary(s).map(g => `<h3>${g.title}</h3><dl class="sum">${g.rows.map(r => `<div><dt>${esc(r[0])}</dt><dd>${esc(r[1])}${NOTE[r[2]?.src] ? ` <span class="small mute src">${NOTE[r[2].src]}</span>` : ''}</dd></div>`).join('')}</dl>`).join('')}<h3>Outstanding engineering questions</h3><dl class="sum">${openItems(s).map(k => `<div><dt>${esc(k.label)}</dt><dd>${esc(k.text)}</dd></div>`).join('')}</dl>${s.who.name || s.who.company ? `<h3>Contact</h3><dl class="sum">${CONTACT.filter(r => s.who[r[1]]).map(r => `<div><dt>${r[0]}</dt><dd>${esc(s.who[r[1]])}</dd></div>`).join('')}</dl>` : ''}<h3>Commercial terms</h3><dl class="sum">${terms(s).map(r => `<div><dt>${r[0]}</dt><dd>${r[1]}</dd></div>`).join('')}</dl>`;
export function toPdf(pages) { // each page is one JPEG
  const enc = new TextEncoder(), parts = [], off = []; let n = 0; const put = d => { const b = typeof d === 'string' ? enc.encode(d) : d; parts.push(b); n += b.length; }; const obj = (i, f) => { off[i] = n; put(`${i} 0 obj\n`); f(); put('\nendobj\n'); };
  put('%PDF-1.4\n'); const N = pages.length, kid = i => 3 + i * 3;
  obj(1, () => put('<</Type/Catalog/Pages 2 0 R>>')); obj(2, () => put(`<</Type/Pages/Count ${N}/Kids[${pages.map((_, i) => kid(i) + ' 0 R').join(' ')}]>>`));
  pages.forEach((p, i) => { const k = kid(i), j = Uint8Array.from(atob(p.toDataURL('image/jpeg', 0.9).split(',')[1]), q => q.charCodeAt(0)), cs = 'q 595 0 0 842 0 0 cm /I Do Q';
    obj(k, () => put(`<</Type/Page/Parent 2 0 R/MediaBox[0 0 595 842]/Resources<</XObject<</I ${k + 2} 0 R>>>>/Contents ${k + 1} 0 R>>`)); obj(k + 1, () => put(`<</Length ${cs.length}>>stream\n${cs}\nendstream`)); obj(k + 2, () => { put(`<</Type/XObject/Subtype/Image/Width ${p.width}/Height ${p.height}/ColorSpace/DeviceRGB/BitsPerComponent 8/Filter/DCTDecode/Length ${j.length}>>stream\n`); put(j); put('\nendstream'); }); });
  const xr = n, T = 3 + N * 3; put(`xref\n0 ${T}\n0000000000 65535 f \n${off.slice(1).map(o => String(o).padStart(10, '0') + ' 00000 n \n').join('')}trailer<</Size ${T}/Root 1 0 R>>\nstartxref\n${xr}\n%%EOF`);
  return new Blob(parts, { type: 'application/pdf' });
}
async function save(blob, filename) {
  if (window.claude?.use) { const d = await window.claude.use('downloads').catch(() => null); if (!d) throw Error('unavailable'); await d.save({ filename, data: blob }); return; }
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = filename; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
export async function openBrief(s, picture) {
  const pages = await pagesFor(s, picture), d = document.createElement('dialog'), opener = document.activeElement; d.setAttribute('aria-labelledby', 'brief-t');
  const narrow = innerWidth <= 600; d.className = narrow ? 'brief narrow' : 'brief';
  d.innerHTML = `<div class="dlg-h"><h2 id="brief-t" style="font-size:24px">Project brief</h2><div class="btns"><button type="button" class="btn sm" data-a="pdf">Download PDF</button><button type="button" class="btn sm ghost" data-a="copy">Copy as text</button>${narrow ? '<button type="button" class="btn sm ghost dlg-x" data-a="x" aria-label="Close">×</button>' : '<button type="button" class="btn sm ghost" data-a="x">Close</button>'}</div><p class="small" role="status" style="flex-basis:100%"></p></div><div class="pages"></div>`;
  pages.forEach((p, i) => { if (narrow && i) return; const m = new Image(); m.src = p.toDataURL('image/jpeg', 0.85); m.alt = i ? `Brief page ${i + 1}` : `Brief page 1: ${ENVS[s.env].name}`; $('.pages', d).append(m); });
  if (narrow) $('.pages', d).insertAdjacentHTML('beforeend', `<p class="small mute">PDF preview, ${pages.length} page${pages.length > 1 ? 's' : ''}. The same content follows as text.</p><div class="btext">${asHtml(s)}</div>`);
  const note = t => { $('[role=status]', d).textContent = t; say(t); };
  d.addEventListener('click', async e => { const a = e.target.closest('[data-a]')?.dataset.a; if (e.target === d || a === 'x') d.close();
    if (a === 'pdf') { try { await save(toPdf(pages), `catalyst-pod-brief-${s.order?.reference || s.env}.pdf`); note('Brief saved.'); } catch { note('The download did not start here. Use “Copy as text” instead.'); } }
    if (a === 'copy') { try { await navigator.clipboard.writeText(asText(s)); note('Brief copied.'); } catch { note('Copying is blocked in this browser.'); } } });
  d.addEventListener('close', () => { d.remove(); opener?.focus?.(); }); document.body.append(d); d.showModal(); $('[data-a=pdf]', d).focus();
}
