import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const migration = JSON.parse(readFileSync(new URL('../src/constants/category-migration.json', import.meta.url), 'utf8'));
const origin = 'https://chosey0.github.io';
const revision = process.env.GITHUB_SHA ?? String(Date.now());
const versioned = url => {
  const target = new URL(url);
  target.searchParams.set('og-check', revision);
  return target;
};
async function get(url) {
  const response = await fetch(versioned(url), { signal: AbortSignal.timeout(20000), cache: 'no-store' });
  assert.equal(response.status, 200, url);
  return response;
}
async function check() {
  const sitemap = await (await get(origin + '/sitemap.xml')).text();
  const posts = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)]
    .map(match => match[1]).filter(url => new URL(url).pathname.startsWith('/posts/'));
  assert.ok(posts.length, 'No posts in live sitemap');
  for (const [from, to] of Object.entries(migration.posts)) {
    assert.ok(posts.includes(origin + '/posts/' + to + '/'), 'Missing migrated post: ' + to);
    assert.ok(!posts.includes(origin + '/posts/' + from + '/'), 'Legacy post is still canonical: ' + from);
    const old = await (await get(origin + '/posts/' + from + '/')).text();
    assert.ok(old.includes('/posts/' + to + '/'), 'Missing live redirect: ' + from);
    const response = await get(origin + '/og/posts/' + from + '.png');
    assert.match(response.headers.get('content-type') ?? '', /^image\/png\b/i);
  }
  const pages = [origin + '/', ...posts];
  for (const page of pages) {
    const html = await (await get(page)).text();
    const expected = page === origin + '/' ? origin + '/og/default.png' : origin + '/og' + new URL(page).pathname.slice(0, -1) + '.png';
    const image = html.match(/<meta[^>]*property="og:image"[^>]*content="([^"]+)"/)?.[1];
    assert.equal(image, expected, page);
    const response = await get(image);
    assert.match(response.headers.get('content-type') ?? '', /^image\/png\b/i, image);
    const png = Buffer.from(await response.arrayBuffer());
    assert.equal(png.subarray(0, 8).toString('hex'), '89504e470d0a1a0a', image);
    assert.equal(png.readUInt32BE(16), 1200, image);
    assert.equal(png.readUInt32BE(20), 630, image);
    console.log('Verified live OG: ' + image);
  }
}
for (let attempt = 1; ; attempt++) {
  try { await check(); break; }
  catch (error) {
    if (attempt >= 5) throw error;
    console.warn('Live OG check attempt ' + attempt + ': ' + error.message);
    await new Promise(resolve => setTimeout(resolve, 10000));
  }
}
