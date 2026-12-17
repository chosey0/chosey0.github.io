import { loginPage } from './ui.mjs';
// Server-side bearer-link exchange and per-request access control.
// OJT_TOKEN_SHA256 must be the lowercase SHA-256 of a random 32-byte base64url token.
const enc = new TextEncoder();
const cookieName = '__Host-ojt_session';
const ttl = 86400;
const hex = bytes => Array.from(new Uint8Array(bytes), x => x.toString(16).padStart(2, '0')).join('');
const validHash = value => typeof value === 'string' && /^[0-9a-f]{64}$/.test(value);
const safeEqual = (a, b) => {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  let mismatch = 0;
  for (let i = 0; i < a.length; i++) mismatch |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return mismatch === 0;
};
const digest = async value => hex(await crypto.subtle.digest('SHA-256', enc.encode(value)));
async function sign(value, secret) {
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return hex(await crypto.subtle.sign('HMAC', key, enc.encode('ojt-session-v1:' + value)));
}
async function sessionValid(request, secret) {
  const matches = (request.headers.get('Cookie') || '').split(';').map(x => x.trim()).filter(x => x.startsWith(cookieName + '='));
  if (matches.length !== 1) return false;
  const session = matches[0].slice(cookieName.length + 1);
  const match = /^(\d{10})\.([0-9a-f]{32})\.([0-9a-f]{64})$/.exec(session);
  if (!match) return false;
  const now = Math.floor(Date.now() / 1000);
  const expires = Number(match[1]);
  if (expires <= now || expires > now + ttl) return false;
  return safeEqual(match[3], await sign(match[1] + '.' + match[2], secret));
}
function protect(response, nonce) {
  const headers = new Headers(response.headers);
  headers.set('Cache-Control', 'private, no-store, max-age=0');
  headers.set('CDN-Cache-Control', 'no-store');
  headers.set('Cloudflare-CDN-Cache-Control', 'no-store');
  headers.set('X-Robots-Tag', 'noindex, nofollow, noarchive, nosnippet, noimageindex');
  headers.set('Referrer-Policy', 'no-referrer');
  headers.set('X-Content-Type-Options', 'nosniff');
  headers.set('X-Frame-Options', 'DENY');
  headers.set('Content-Security-Policy', "default-src 'none'; img-src 'self'; style-src 'self' 'unsafe-inline'; script-src " + (nonce ? "'nonce-" + nonce + "'" : "'none'") + "; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'");
  return new Response(response.body, {status: response.status, statusText: response.statusText, headers});
}
function denied(status = 401) {
  return protect(new Response('Access denied', {status, headers:{'Content-Type':'text/plain; charset=utf-8'}}));
}
function login({ exchange = false, head = false } = {}) {
  const nonce = exchange && !head ? hex(crypto.getRandomValues(new Uint8Array(16))) : undefined;
  const html = head ? null : loginPage(nonce);
  return protect(new Response(html,{status:401,headers:{'Content-Type':'text/html; charset=utf-8'}}),nonce);
}
export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const method = request.method;
    if (url.protocol !== 'https:') return denied(403);
    if (url.pathname === '/robots.txt' && (method === 'GET' || method === 'HEAD')) {
      return protect(new Response(method === 'HEAD' ? null : 'User-agent: *\nDisallow: /\n', {headers:{'Content-Type':'text/plain; charset=utf-8'}}));
    }
    const secret = env.OJT_TOKEN_SHA256;
    if (!validHash(secret)) return denied(503); // fail closed, including assets
    if (url.pathname === '/_access') {
      if (method !== 'POST' || request.headers.get('Origin') !== url.origin) return denied(403);
      if (!/^text\/plain(?:;|$)/i.test(request.headers.get('Content-Type') || '')) return denied(415);
      const length = Number(request.headers.get('Content-Length') || 0);
      if (length > 128) return denied(413);
      const reader = request.body?.getReader();
      if (!reader) return denied();
      const bytes = new Uint8Array(128); let used = 0;
      while (true) {
        const {done,value} = await reader.read();
        if (done) break;
        if (used + value.length > bytes.length) { await reader.cancel(); return denied(413); }
        bytes.set(value,used); used += value.length;
      }
      const token = new TextDecoder().decode(bytes.subarray(0,used));
      if (!/^[A-Za-z0-9_-]{43}$/.test(token) || !safeEqual(await digest(token),secret)) return denied();
      const exp = Math.floor(Date.now()/1000) + ttl;
      const payload = exp + '.' + hex(crypto.getRandomValues(new Uint8Array(16)));
      const cookie = cookieName + '=' + payload + '.' + await sign(payload,secret) + '; Path=/; Max-Age=' + ttl + '; Secure; HttpOnly; SameSite=Strict';
      return protect(new Response(null,{status:204,headers:{'Set-Cookie':cookie}}));
    }
    if (method !== 'GET' && method !== 'HEAD') return denied(405);
    if (!(await sessionValid(request,secret))) {
      // All document paths show the same generic denial; do not reveal whether a chapter exists.
      // SVG and other asset requests keep a plain denial, never an HTML payload.
      const last = url.pathname.split('/').at(-1);
      const documentPath = !last.includes('.') || last.endsWith('.html');
      if (documentPath) {
        const exchange = url.pathname === '/' || url.pathname === '/category/06-ojt/';
        return login({exchange, head: method === 'HEAD'});
      }
      return denied();
    }
    if (url.pathname === '/') return protect(new Response(null,{status:302,headers:{Location:'/category/06-ojt/'}}));
    // Do not forward cookies or arbitrary client headers to the asset service.
    const asset = await env.ASSETS.fetch(new Request(url.origin + url.pathname, {method}));
    return protect(asset);
  }
};
