import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile,readdir } from 'node:fs/promises';
import { cookie, fromCook, geldig } from '../netlify/shared/gast-auth.mjs';
import { gastWeergave, nieuweScore } from '../netlify/shared/gast-scores.mjs';
import toegang from '../netlify/functions/gast-toegang.mjs';
import poort from '../netlify/edge-functions/a2b-poort.js';
const host='https://autonomie.invalid';
const code='a'.repeat(32), digest=createHash('sha256').update(code).digest('hex');
process.env.ANHL_GAST_CODE_SHA256=digest;
globalThis.Netlify={env:{get:key=>process.env[key]}};
test('gastcode blijft geldig totdat de opgeslagen code wordt vervangen',async()=>{
 assert(await geldig(code,digest));assert(!await geldig(code,undefined));assert(!await geldig(code,'f'.repeat(64)));
 assert.match(cookie(code),/HttpOnly; Secure; SameSite=Strict/);
 assert.equal(fromCook(new Request(host,{headers:{cookie:cookie(code).split(';')[0]}})),code);
});
test('gast via eigen toegangspagina, geen algemene portfoliotoegang',async()=>{
 const p=(code,origin)=>new Request(host+'/gast/inloggen',{method:'POST',headers:{origin,'content-type':'application/x-www-form-urlencoded'},body:new URLSearchParams({code})});
 assert.equal((await toegang(p(code,host))).status,303);
 assert.equal((await toegang(p('ongeldig',host))).status,403);
 assert.equal((await toegang(p(code,'https://ander.invalid'))).status,403);
 const headers={cookie:cookie(code).split(';')[0],accept:'text/html'};
 const ctx={cookies:{get:()=>undefined},next:()=>new Response('bestaande app')};
 assert.equal((await poort(new Request(host+'/gast/',{headers}),ctx)).status,200);
 assert.equal((await poort(new Request(host+'/gast/'),ctx)).headers.get('location'),'/gast/inloggen');
 assert.equal((await poort(new Request(host+'/',{headers}),ctx)).status,302);
 assert.equal((await poort(new Request(host+'/api/restore-backup',{method:'POST',headers}),ctx)).status,401);
});
test('alle applicaties beschikbaar, uitsluitend scorevelden schrijfbaar, geen persoonlijke notities',()=>{
 const apps=[{id:'p1',name:'Testportaal',cat:'Test',scores:{A1:1},notes:{A1:'Blijft eigenaar'},owner:'Eigenaar'}, {id:'p2',name:'Tweedetest',scores:{}}];
 const r=nieuweScore(apps,{id:'p1',key:'A1',vorig:1,value:3});
 assert.equal(r.status,200);assert.equal(r.apps[0].scores.A1,3);
 assert.deepEqual(r.apps[0].notes,apps[0].notes);assert.deepEqual(r.apps[1],apps[1]);assert.equal(apps[0].scores.A1,1);
 assert.equal(nieuweScore(apps,{id:'p1',key:'A1',vorig:2,value:3}).status,409);
 assert.equal(nieuweScore(apps,{id:'p1',key:'A1',vorig:1,value:6}).status,400);
 assert.deepEqual(gastWeergave(apps)[0],{id:'p1',name:'Testportaal',cat:'Test',scores:{A1:1}});
 assert.equal(gastWeergave(apps).length,2);
});
test('het voorbeeld voor de productiecredential staat alleen in de eigenaarsbundel',async()=>{
 const all=async path=>(await Promise.all((await readdir(path)).filter(a=>a.endsWith('.js')).map(f=>readFile(path+'/'+f,'utf8')))).join('');
 assert(!(await all('dist/gast/assets')).includes('LOCAL_BUILD_SENTINEL'));
 assert((await all('dist/assets')).includes('LOCAL_BUILD_SENTINEL'));
});
