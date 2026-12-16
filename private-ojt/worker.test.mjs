import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash,randomBytes} from 'node:crypto';
import worker from './worker.mjs';
const origin='https://private.example.com';
const token=randomBytes(32).toString('base64url');
const secret=createHash('sha256').update(token).digest('hex');
let accesses=0;
const env={OJT_TOKEN_SHA256:secret,ASSETS:{fetch:async()=>{accesses++;return new Response('PROTECTED CONTENT');}}};
const req=(path,options={})=>new Request(origin+path,options);
test('unauthorized article, SVG, HEAD, and missing secret are denied before asset lookup',async()=>{
  const initial=accesses;
  for(const path of ['/posts/06-ojt/example/','/images/ojt/example.svg','/category/06-ojt/index.html']){
    for(const method of ['GET','HEAD']) assert.equal((await worker.fetch(req(path,{method}),env)).status,401);
  }
  const login=await worker.fetch(req('/'),env);
  assert.equal(login.status,401);
  assert.doesNotMatch(await login.text(),/PROTECTED CONTENT/);
  assert.equal((await worker.fetch(req('/images/ojt/example.svg'),{})).status,503);
  assert.equal(accesses,initial);
});
test('valid exchange grants access; bad token, cross-origin, tampered and rotated sessions fail',async()=>{
  const options=t=>({method:'POST',headers:{Origin:origin,'Content-Type':'text/plain'},body:t});
  assert.equal((await worker.fetch(req('/_access',options('x'.repeat(43))),env)).status,401);
  assert.equal((await worker.fetch(req('/_access',{...options(token),headers:{Origin:'https://wrong.example','Content-Type':'text/plain'}}),env)).status,403);
  const result=await worker.fetch(req('/_access',options(token)),env);
  assert.equal(result.status,204);
  const set=result.headers.get('set-cookie');
  assert.match(set,/Secure; HttpOnly; SameSite=Strict/);
  const cookie=set.split(';')[0];
  for(const path of ['/category/06-ojt/','/posts/06-ojt/example/','/images/ojt/example.svg']){
    const response=await worker.fetch(req(path,{headers:{Cookie:cookie}}),env);
    assert.equal(response.status,200);
    assert.equal(await response.text(),'PROTECTED CONTENT');
    assert.match(response.headers.get('cache-control'),/no-store/);
    assert.match(response.headers.get('x-robots-tag'),/noindex/);
  }
  const changed=cookie.slice(0,-1)+(cookie.endsWith('0')?'1':'0');
  assert.equal((await worker.fetch(req('/images/ojt/example.svg',{headers:{Cookie:changed}}),env)).status,401);
  assert.equal((await worker.fetch(req('/images/ojt/example.svg',{headers:{Cookie:cookie}}),{...env,OJT_TOKEN_SHA256:'0'.repeat(64)})).status,401);
});
