import { spawnSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { mkdtempSync, writeFileSync, rmSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import assert from 'node:assert/strict';

if (!process.env.CLOUDFLARE_API_TOKEN || !process.env.CLOUDFLARE_ACCOUNT_ID) {
  throw Error('Cloudflare deployment credentials are missing.');
}
const origin = process.env.OJT_ORIGIN;
if (!origin || !/^https:\/\/[a-z0-9-]+\.[a-z0-9-]+\.workers\.dev$/.test(origin)) {
  throw Error('Configure the actual HTTPS workers.dev origin.');
}
// After the first bootstrap, require the owner token so missing secrets cannot
// silently rotate the sharing link or replace the live Worker.
const token = process.env.OJT_ACCESS_TOKEN || '';
if (!/^[A-Za-z0-9_-]{43}$/.test(token)) {
  throw Error('OJT_ACCESS_TOKEN is required and must be a 43-character random base64url token.');
}
const directory = mkdtempSync(join(tmpdir(), 'ojt-secrets-'));
try {
  const secretsFile = join(directory, 'secrets.json');
  writeFileSync(secretsFile, JSON.stringify({
    OJT_TOKEN_SHA256: createHash('sha256').update(token).digest('hex')
  }), {mode: 0o600});
  const env = {...process.env};
  delete env.OJT_ACCESS_TOKEN;
  const deployed = spawnSync('npx', ['--no-install','wrangler','deploy','--secrets-file',secretsFile], {
    stdio: 'inherit', env
  });
  if (deployed.error || deployed.status !== 0) throw Error('Worker deployment failed.');
} finally {
  rmSync(directory, {recursive:true,force:true});
}
const request = (path, options = {}) => fetch(origin + path, {
  redirect: 'manual', cache: 'no-store', signal: AbortSignal.timeout(20000), ...options
});
const secure = res => {
  assert.match(res.headers.get('cache-control') || '', /no-store/i, 'Missing no-store');
  assert.match(res.headers.get('x-robots-tag') || '', /noindex/i, 'Missing noindex');
};
const chapters = readdirSync('assets/posts/06-ojt').map(name=>'/posts/06-ojt/'+name+'/');
const images = readdirSync('assets/images/ojt').map(name=>'/images/ojt/'+name);
assert.equal(chapters.length,11);
assert.equal(images.length,19);
const paths=['/category/06-ojt/', ...chapters, ...images];
let auth;
for(let i=0; i<8; i++) {
  try {
    const res=await request('/_access',{
      method:'POST',headers:{Origin:origin,'Content-Type':'text/plain'},body:token
    });
    if(res.status===204) { auth=res; break; }
  } catch {}
  if(i<7) await new Promise(resolve=>setTimeout(resolve,5000));
}
assert.ok(auth, 'New Worker did not accept the configured token.');
secure(auth);
const setCookie=auth.headers.get('set-cookie') || '';
assert.match(setCookie,/Secure; HttpOnly; SameSite=Strict/,'Invalid cookie attributes');
const cookie=setCookie.split(';')[0];
assert.ok(cookie.startsWith('__Host-ojt_session='),'Missing session cookie');
const bad=await request('/_access',{
  method:'POST',headers:{Origin:origin,'Content-Type':'text/plain'},body:randomBytes(32).toString('base64url')
});
assert.equal(bad.status,401,'Incorrect token was accepted');
for(const path of paths){
  for(const method of ['GET','HEAD']){
    const anonymous=await request(path,{method});
    assert.equal(anonymous.status,401,'Anonymous content request was not denied');
    secure(anonymous);
    await anonymous.body?.cancel();
  }
  const allowed=await request(path,{headers:{Cookie:cookie}});
  assert.equal(allowed.status,200,'Authenticated content request failed');
  secure(allowed);
  const body=await allowed.text();
  assert.ok(body.length>100,'Empty protected content');
  if(path.endsWith('.svg')) assert.match(body,/<svg\b/i);
  else {
    assert.match(body,/<html\b/i);
    assert.match(body,/class="topbar"/,'Missing shared UI');
    assert.doesNotMatch(body,/<script\b/i,'Unexpected script on protected content page');
    if(path==='/category/06-ojt/'){
      const cardLinks=[...body.matchAll(/class="chapter-card" href="([^"]+)"/g)].map(m=>m[1]);
      assert.deepEqual(cardLinks,[...chapters].sort().reverse(),'Incorrect latest-first chapter cards');
    } else {
      assert.match(body,/class="article-head"/);
      assert.match(body,/class="toc-side"/);
      assert.match(body,/class="pager"/);
      for(const [,id] of body.matchAll(/href="#(section-\d+)"/g)) assert.ok(body.includes('id="'+id+'"'),'Broken TOC link');
    }
  }
}
for(const path of ['/category/06-ojt/index.html',chapters[0]+'index.html',images[0]+'?cachebust=1']){
  const anonymous=await request(path);
  assert.equal(anonymous.status,401,'Alternate asset URL bypassed authentication');
  await anonymous.body?.cancel();
}
const tampered=cookie.slice(0,-1)+(cookie.endsWith('0')?'1':'0');
const rejected=await request(images[0],{headers:{Cookie:tampered}});
assert.equal(rejected.status,401,'Tampered session accepted');
const robots=await request('/robots.txt');
assert.equal(robots.status,200);
assert.match(await robots.text(),/Disallow: \/\s*$/);
console.log('Verified live authorization for all 31 protected content paths, anonymous GET/HEAD denial, alternate paths, token and cookie rejection, and security headers.');
console.log('Owner sharing token configured and verified.');
