import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import worker from '../dist/_worker.js';
import {defaultsFor} from '../js/data.js';
const db=new DatabaseSync(':memory:');
db.exec(readFileSync(new URL('../migrations/0001_requests.sql',import.meta.url),'utf8'));
const binding={
  prepare(sql){return {bind(...params){return {first:async()=>db.prepare(sql).get(...params),run:async()=>db.prepare(sql).run(...params),all:async()=>({results:db.prepare(sql).all(...params)})};},all:async()=>({results:db.prepare(sql).all()})};},
  async batch(statements){return Promise.all(statements.map(s=>s.all()));}
};
const env={REQUESTS:binding,RATE_LIMIT_KEY:'test-secret'};
const origin='https://catalystpod.com';
const contact={name:'Synthetic Test',email:'qa@example.invalid',topic:'earth',message:'Synthetic end to end request test.'};
const post=(path,p,key=crypto.randomUUID(),opts={})=>worker.fetch(new Request(origin+path,{method:'POST',headers:{origin,'content-type':'application/json','idempotency-key':key,'cf-connecting-ip':'192.0.2.1',...opts},body:JSON.stringify(p)}),env);
test('health and private read endpoints',async()=>{
  assert.equal((await worker.fetch(new Request(origin+'/api/health'),env)).status,200);
  assert.equal((await worker.fetch(new Request(origin+'/api/contact'),env)).status,405);
});
test('contact saved exactly once, retries safe and changed key conflict',async()=>{
  const key=crypto.randomUUID(),first=await post('/api/contact',contact,key);
  assert.equal(first.status,201);const data=await first.json();assert.equal(data.simulated,false);
  const retry=await post('/api/contact',contact,key);assert.equal(retry.status,200);assert.equal((await retry.json()).reference,data.reference);
  assert.equal((await post('/api/contact',{...contact,message:'Changed synthetic message.'},key)).status,409);
  assert.equal(db.prepare('SELECT count(*) n FROM requests').get().n,1);
});
test('preorders and research interest store selected configuration',async()=>{
  for(const envName of ['earth','ocean','space']){
    const p={env:envName,app:'ai',configuration:defaultsFor(envName),deployment:{...defaultsFor(envName,true),country:'Finland',ready:'search',when:'explore'},who:{name:contact.name,email:contact.email,company:'Test',phone:'',about:contact.message},rfq:true};
    const r=await post('/api/preorders',p);assert.equal(r.status,201,await r.clone().text());
    const row=db.prepare('SELECT * FROM requests WHERE reference=?').get((await r.json()).reference);
    assert.equal(row.kind,envName==='earth'?'preorder':'research_interest');assert.equal(JSON.parse(row.payload).rfq,envName==='earth');
    assert.equal((await post('/api/preorders',{...p,configuration:{...p.configuration,count:999}})).status,400);
  }
});
test('reject invalid, cross-site, oversized and missing database',async()=>{
  assert.equal((await post('/api/contact',{...contact,email:'bad'})).status,400);
  assert.equal((await post('/api/contact',contact,crypto.randomUUID(),{origin:'https://different.example'})).status,403);
  assert.equal((await post('/api/contact',{...contact,message:'x'.repeat(25000)})).status,413);
  const req=new Request(origin+'/api/contact',{method:'POST',headers:{origin,'content-type':'application/json','idempotency-key':crypto.randomUUID()},body:JSON.stringify(contact)});
  assert.equal((await worker.fetch(req,{})).status,503);
});
test('rate limit blocks excessive submissions',async()=>{
  let r;for(let i=0;i<16;i++)r=await post('/api/contact',contact,crypto.randomUUID(),{'cf-connecting-ip':'192.0.2.9'});
  assert.equal(r.status,429);
});
