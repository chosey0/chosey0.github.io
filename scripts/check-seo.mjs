import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = path => readFileSync(new URL('../dist/' + path, import.meta.url), 'utf8');
const sitemap = read('sitemap.xml');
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
  if (parsed.pathname.startsWith('/posts/')) {
    const match = html.match(/<script[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/);
    assert.ok(match, 'Missing article JSON-LD: ' + url);
    const article = JSON.parse(match[1]);
    assert.equal(article['@type'], 'BlogPosting');
    assert.equal(article.url, url);
    assert.ok(article.headline && article.datePublished);
  }
}
assert.match(read('404.html'), /name="robots"[^>]*content="noindex"/);
assert.ok(!urls.includes('https://chosey0.github.io/privacy/'));
console.log('Verified sitemap, canonical URLs and metadata for ' + urls.length + ' pages.');
