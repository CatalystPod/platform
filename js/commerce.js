// Same-origin request API. No prices or payments are offered.
export async function quote() { return {status:'unpriced'}; }
async function send(path,payload) {
  if(navigator.onLine===false) throw Error('You appear to be offline. Reconnect and try again.');
  const body=JSON.stringify(payload), digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(body))),n=>n.toString(16).padStart(2,'0')).join('');
  const storeKey='catalyst-request-'+path; let previous;
  try {previous=JSON.parse(sessionStorage.getItem(storeKey)||'null');} catch{}
  const key=previous?.digest===digest?previous.key:crypto.randomUUID();
  try {sessionStorage.setItem(storeKey,JSON.stringify({digest,key}));} catch{}
  let result;
  try {result=await fetch(path,{method:'POST',headers:{'content-type':'application/json','idempotency-key':key},body,signal:AbortSignal.timeout(20000)});}
  catch{throw Error('We could not confirm receipt. Your details are still here. Please retry.');}
  const data=await result.json().catch(()=>null);
  if(!result.ok||!data?.reference||data.simulated!==false) throw Error(data?.error||'We could not confirm receipt. Please retry.');
  return data;
}
export async function submitRequest(s) {
  return send('/api/preorders',{env:s.env,app:s.app,configuration:s.cfg[s.env],deployment:s.dep[s.env],who:s.who,rfq:!!s.rfq});
}
export async function sendMessage(p) {return send('/api/contact',p);}
export const payment=null;
