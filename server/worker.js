// The build prepends SCHEMA, derived from the actual configurator catalog.
const JSON_HEADERS = {'content-type':'application/json; charset=utf-8','cache-control':'no-store','x-content-type-options':'nosniff'};
const response = (status, data, headers={}) => new Response(JSON.stringify(data), {status, headers:{...JSON_HEADERS,...headers}});
const fail = (status,message) => { throw Object.assign(new Error(message), {status}); };
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const field = (value, label, min, max) => {
  if(typeof value !== 'string' || value.trim().length < min || value.trim().length > max) fail(400, 'Check '+label+'.');
  return value.trim();
};
const email = v => { const s=field(v,'email',3,254); if(!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(s)) fail(400,'Enter a valid email address.'); return s; };
const choices = (value, qs, label) => {
  if(!object(value)) fail(400,'Check '+label+'.');
  return Object.fromEntries(qs.map(q=>{
    const v=value[q.id], invalid=()=>fail(400,'Check '+label+': '+q.id+'.');
    if(q.type==='number') { if(!Number.isInteger(v)||v<q.options[0]||v>q.options[1]) invalid(); }
    else if(q.type==='multi') { if(!Array.isArray(v)||v.length>q.options.length||new Set(v).size!==v.length||!v.every(x=>q.options.includes(x))) invalid(); }
    else if(q.type==='choice') { if(!q.options.includes(v)&&!(v===''&&!q.req)) invalid(); }
    else return [q.id,field(v,q.id,q.req?1:0,300)];
    return [q.id,v];
  }));
};
function validate(path,p) {
  if(!object(p)) fail(400,'Expected a request object.');
  if(path==='/api/contact') {
    if(!['earth','ocean','space','research','invest','other'].includes(p.topic)) fail(400,'Choose a contact topic.');
    return {kind:'contact',name:field(p.name,'name',2,160),email:email(p.email),topic:p.topic,message:field(p.message,'message',20,4000)};
  }
  if(!Object.hasOwn(SCHEMA.environments,p.env)||!SCHEMA.apps.includes(p.app)||!object(p.who)||typeof p.rfq!=='boolean') fail(400,'Check environment, application and request details.');
  const q=SCHEMA.environments[p.env], name=field(p.who.name,'name',2,160), company=field(p.who.company,'company',1,200);
  const phone=field(p.who.phone,'phone',0,80); if(phone&&!/^[+()\d\s.\-/x]{6,}$/i.test(phone)) fail(400,'Check phone number.');
  return {kind:p.env==='earth'?'preorder':'research_interest',env:p.env,app:p.app,name,company,email:email(p.who.email),phone,about:field(p.who.about,'project description',20,4000),rfq:p.env==='earth'&&p.rfq,configuration:choices(p.configuration,q.configuration,'configuration'),deployment:choices(p.deployment,q.deployment,'deployment')};
}
const hash = async s => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s))),b=>b.toString(16).padStart(2,'0')).join('');
async function readJson(r) {
  if(!/^application\/json(?:\s*;|$)/i.test(r.headers.get('content-type')||'')) fail(415,'Use application/json.');
  if(!r.body||Number(r.headers.get('content-length'))>24576) fail(413,'Request is too large.');
  const reader=r.body.getReader(); let total=0; const decoder=new TextDecoder('utf-8',{fatal:true});let s='';
  try {while(true){const {done,value}=await reader.read();if(done)break;total+=value.byteLength;if(total>24576){await reader.cancel();fail(413,'Request is too large.');}s+=decoder.decode(value,{stream:true});}s+=decoder.decode();return JSON.parse(s);}catch(e){if(e.status)throw e;fail(400,'Invalid JSON.');}
}
async function handle(request,env) {
  const url=new URL(request.url);
  if(!url.pathname.startsWith('/api/')) return env.ASSETS.fetch(request);
  if(url.pathname==='/api/health') {
    if(request.method!=='GET') return response(405,{error:'Method not allowed.'},{allow:'GET'});
    try {if(!env.REQUESTS||!env.RATE_LIMIT_KEY) throw Error();await env.REQUESTS.prepare('SELECT reference FROM requests LIMIT 0').all();return response(200,{status:'ok'});}catch{return response(503,{status:'unavailable'});}
  }
  if(!['/api/preorders','/api/contact'].includes(url.pathname)) return response(404,{error:'Not found.'});
  if(request.method!=='POST') return response(405,{error:'Method not allowed.'},{allow:'POST'});
  try {
    if(!['catalystpod.com','www.catalystpod.com','catalystpod-web.pages.dev','localhost','127.0.0.1'].includes(url.hostname)||request.headers.get('origin')!==url.origin) fail(403,'Submit from the Catalyst Pod website.');
    if(request.headers.get('sec-fetch-site')==='cross-site') fail(403,'Submit from the Catalyst Pod website.');
    const key=request.headers.get('idempotency-key');
    if(!/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(key||''))fail(400,'Missing or invalid request key.');
    const data=validate(url.pathname,await readJson(request));
    if(!env.REQUESTS||!env.RATE_LIMIT_KEY) fail(503,'Requests are temporarily unavailable. Please try again later.');
    const db=env.REQUESTS, payload=JSON.stringify(data), digest=await hash(payload);
    const replay=async()=>await db.prepare('SELECT reference,payload_hash,received_at FROM requests WHERE idempotency_key=?').bind(key).first();
    const result = (row,status) => row.payload_hash===digest?response(status,{reference:row.reference,receivedAt:row.received_at,simulated:false}):response(409,{error:'The request key was already used for different details.'});
    let prior=await replay(); if(prior) return result(prior,200);
    // Fixed-window limits use keyed hashes, never raw IP addresses. Expired buckets are removed.
    const now=Math.floor(Date.now()/1000), window=Math.floor(now/3600),expires=(window+1)*3600;
    const ip=request.headers.get('cf-connecting-ip')||'unknown';
    const bucket=await hash(env.RATE_LIMIT_KEY+'|'+window+'|'+ip);
    const [,limit]=await db.batch([db.prepare('DELETE FROM rate_limits WHERE expires<=?').bind(now),db.prepare('INSERT INTO rate_limits(bucket,expires,count) VALUES(?,?,1) ON CONFLICT(bucket) DO UPDATE SET count=count+1 RETURNING count').bind(bucket,expires)]);
    if(limit.results[0].count>15) return response(429,{error:'Too many requests. Please try again later.'},{'retry-after':String(expires-now)});
    const prefix=data.kind==='contact'?'CPC':{earth:'CPE',ocean:'CPO',space:'CPS'}[data.env];
    const reference=prefix+'-'+crypto.randomUUID().replaceAll('-','').slice(0,20).toUpperCase(),receivedAt=new Date().toISOString();
    await db.prepare('INSERT INTO requests(reference,idempotency_key,payload_hash,kind,received_at,name,email,company,environment,topic,payload) VALUES(?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(idempotency_key) DO NOTHING')
      .bind(reference,key,digest,data.kind,receivedAt,data.name,data.email,data.company||null,data.env||null,data.topic||null,payload).run();
    const stored=await replay();
    if(!stored)fail(503,'Requests are temporarily unavailable. Please try again later.');
    return result(stored,stored.reference===reference?201:200);
  }catch(e){return response(e.status||503,{error:e.status?e.message:'Requests are temporarily unavailable. Please try again later.'});}
}
export default {fetch:handle};
