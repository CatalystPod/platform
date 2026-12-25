// Commercial adapter. The interface only calls these four functions, so a real
// order service, price list and payment provider can replace this file.
//
//   quote(config)          -> { status: 'unpriced' | 'priced', lines?, currency?, total? }
//   submitRequest(payload) -> { reference, simulated, receivedAt }
//   sendMessage(payload)   -> { simulated }
//   payment                -> null, or { createSession(reference) } once deposits exist
//
// In this prototype nothing leaves the browser.
const wait = ms => new Promise(r => setTimeout(r, ms));
const online = () => { if (navigator.onLine === false) throw new Error('You appear to be offline. Your answers are still here: reconnect, then submit again.'); };
export async function quote() { return { status: 'unpriced' }; }
export async function submitRequest(p) {
  await wait(1300); online();
  const a = crypto.getRandomValues(new Uint8Array(6)), abc = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
  return { reference: `${{ earth: 'CPE', ocean: 'CPO', space: 'CPS' }[p.env]}-${[...a].map(x => abc[x % 32]).join('')}`, simulated: true, receivedAt: new Date().toISOString() };
}
export async function sendMessage() { await wait(900); online(); return { simulated: true }; }
export const payment = null;
