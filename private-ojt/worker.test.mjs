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

test('anonymous document requests have a generic HTML 401 while SVG and API remain plain',async()=>{
  const existing=await worker.fetch(req('/posts/06-ojt/example/'),env);
  const unknown=await worker.fetch(req('/not-an-existing-document/'),env);
  assert.equal(existing.status,401);
  assert.equal(unknown.status,401);
  assert.match(existing.headers.get('content-type'),/^text\/html/);
  assert.match(existing.headers.get('content-security-policy'),/script-src 'none'/);
  const html=await existing.text();
  assert.equal(html,await unknown.text());
  assert.match(html,/<h1>Access denied<\/h1>/);
  assert.doesNotMatch(html,/<script\b|PROTECTED CONTENT/);
  const head=await worker.fetch(req('/posts/06-ojt/example/',{method:'HEAD'}),env);
  assert.equal(head.status,401);
  assert.equal(await head.text(),'');
  const svg=await worker.fetch(req('/images/ojt/example.svg'),env);
  assert.match(svg.headers.get('content-type'),/^text\/plain/);
  assert.equal(await svg.text(),'Access denied');
  const api=await worker.fetch(req('/_access',{method:'POST',headers:{Origin:origin,'Content-Type':'text/plain'},body:'invalid'}),env);
  assert.equal(api.status,401);
  assert.match(api.headers.get('content-type'),/^text\/plain/);
  const root=await worker.fetch(req('/'),env);
  assert.match(await root.text(),/class="error-code"/);
  assert.match(root.headers.get('content-security-policy'),/script-src 'nonce-/);
});
