import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = path => readFileSync(new URL('../dist/' + path, import.meta.url), 'utf8');
const sitemap = read('sitemap.xml');
const postImages = new Set();
const migration = JSON.parse(readFileSync(new URL('../src/constants/category-migration.json', import.meta.url), 'utf8'));
function verifyPng(url) {
  const image = new URL(url);
  assert.equal(image.origin, 'https://chosey0.github.io');
  const data = readFileSync(new URL('../dist' + image.pathname, import.meta.url));
  assert.equal(data.subarray(0, 8).toString('hex'), '89504e470d0a1a0a', url);
  assert.equal(data.toString('ascii', 12, 16), 'IHDR', url);
  assert.equal(data.readUInt32BE(16), 1200, url);
  assert.equal(data.readUInt32BE(20), 630, url);
  assert.ok(data.length > 1000, url);
}
const urls = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map(m => m[1]);
assert.ok(urls.includes('https://chosey0.github.io/'));
assert.ok(urls.some(url => url.includes('/posts/')));
assert.equal(new Set(urls).size, urls.length);
assert.match(read('robots.txt'), /Sitemap: https:\/\/chosey0\.github\.io\/sitemap\.xml/);
for (const url of urls) {
  const parsed = new URL(url);
  assert.equal(parsed.origin, 'https://chosey0.github.io');
  assert.ok(parsed.pathname.endsWith('/'));
  const html = read(parsed.pathname.slice(1) + 'index.html');
  assert.ok(html.includes('rel="canonical"') && html.includes('href="' + url + '"'), url);
  assert.doesNotMatch(html, /<meta[^>]*name="robots"[^>]*content="noindex"/, url);
  assert.match(html, /<meta[^>]*name="description"[^>]*content="[^"]+"/, url);
  assert.match(html, /<meta[^>]*property="og:title"/, url);
  const imageMatch = html.match(/<meta[^>]*property="og:image"[^>]*content="([^"]+)"/);
  assert.ok(imageMatch, 'Missing OG image: ' + url);
  const imageUrl = imageMatch[1];
  verifyPng(imageUrl);
  assert.match(html, /name="twitter:card"[^>]*content="summary_large_image"/);
  assert.ok(html.includes('name="twitter:image" content="' + imageUrl + '"'), url);
  if (parsed.pathname.startsWith('/posts/')) {
    assert.equal(imageUrl, parsed.origin + '/og' + parsed.pathname.slice(0, -1) + '.png');
    assert.ok(!postImages.has(imageUrl), 'Duplicate article OG image: ' + url);
    postImages.add(imageUrl);
    const match = html.match(/<script[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/);
    assert.ok(match, 'Missing article JSON-LD: ' + url);
    const article = JSON.parse(match[1]);
    assert.equal(article['@type'], 'BlogPosting');
    assert.equal(article.url, url);
    assert.equal(article.image, imageUrl);
    assert.ok(article.headline && article.datePublished);
  } else {
    assert.equal(imageUrl, parsed.origin + '/og/default.png');
  }
}
assert.match(read('404.html'), /name="robots"[^>]*content="noindex"/);
assert.ok(!urls.includes('https://chosey0.github.io/privacy/'));
for (const [kind, mapping] of [['category', migration.categories], ['posts', migration.posts]]) {
  for (const [from, to] of Object.entries(mapping)) {
    const oldPath = '/' + kind + '/' + from + '/';
    const target = '/' + kind + '/' + to + '/';
    assert.ok(!urls.includes('https://chosey0.github.io' + oldPath), oldPath);
    const redirect = read(oldPath.slice(1) + 'index.html');
    assert.ok(redirect.includes(target), 'Missing redirect target: ' + oldPath);
    assert.ok(read(target.slice(1) + 'index.html').includes('rel="canonical"'), target);
    if (kind === 'posts') {
      assert.ok(urls.includes('https://chosey0.github.io' + target), target);
      verifyPng('https://chosey0.github.io/og/posts/' + from + '.png');
    }
  }
}
console.log('Verified sitemap, canonical URLs, OG images and legacy redirects for ' + urls.length + ' pages.');
