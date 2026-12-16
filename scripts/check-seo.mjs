import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { tagUrl, uniqueTags } from '../src/utils/tags.ts';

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

// Validate that each tag link reaches a static page containing every and only
// the published articles carrying that tag. No Pagefind limit or text match.
const expectedTags = new Map();
const links = (html, kind) => new Set([...html.matchAll(new RegExp('href="(/' + kind + '/[^"]+/)"', 'g'))].map(match => match[1]));
for (const url of urls.filter(url => new URL(url).pathname.startsWith('/posts/'))) {
  const pathname = new URL(url).pathname;
  const html = read(pathname.slice(1) + 'index.html');
  const header = html.match(/<header\b[^>]*class="article-header"[^>]*>([\s\S]*?)<\/header>/)?.[1];
  assert.ok(header, 'Missing article header: ' + pathname);
  const articleJson = html.match(/<script[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/)?.[1];
  const labels = uniqueTags(JSON.parse(articleJson).keywords ?? []);
  const tags = links(header, 'tags');
  assert.deepEqual(tags, new Set(labels.map(tagUrl)), 'Incorrect article header tag destinations: ' + pathname);
  const badges = [...header.matchAll(/<a\b[^>]*class="tag-badge"[^>]*>/g)];
  assert.equal(badges.length, labels.length, 'Missing interactive header badges: ' + pathname);
  for (const [badge] of badges) {
    assert.match(badge, /style="--tag-hue:\s*\d+;?"/, pathname);
    assert.match(badge, /href="\/tags\/[^"]+\/"[\s>]/, pathname);
  }
  for (const tag of tags) {
    const posts = expectedTags.get(tag) ?? new Set();
    posts.add(pathname);
    expectedTags.set(tag, posts);
  }
}
for (const [tag, expected] of expectedTags) {
  const html = read(tag.slice(1) + 'index.html');
  assert.deepEqual(links(html, 'posts'), expected, 'Incorrect tag results: ' + tag);
  assert.match(html, /name="robots"[^>]*content="noindex"/, tag);
  assert.ok(html.includes('href="https://chosey0.github.io' + tag + '"'), tag);
  assert.ok(!urls.includes('https://chosey0.github.io' + tag), tag);
}
console.log('Verified exact tag search results for ' + expectedTags.size + ' tags.');

// Ensure the homepage lists every published post in descending publication order.
const readPostCards = path => [...read(path).matchAll(/<article\b[^>]*class="post-card"[^>]*>([\s\S]*?)<\/article>/g)].map(match => {
  const card = match[1];
  const href = card.match(/href="(\/posts\/[^"]+\/)"/)?.[1];
  const date = card.match(/<time\b[^>]*datetime="([^"]+)"/)?.[1];
  assert.ok(href && date && Number.isFinite(Date.parse(date)), 'Invalid homepage post card');
  return { href, date: Date.parse(date) };
});
const homeCards = readPostCards('index.html');
const publishedPaths = urls.filter(url => new URL(url).pathname.startsWith('/posts/')).map(url => new URL(url).pathname);
assert.equal(homeCards.length, publishedPaths.length, 'Incorrect homepage post count');
assert.deepEqual(new Set(homeCards.map(card => card.href)), new Set(publishedPaths), 'Incorrect homepage post membership');
for (let i = 1; i < homeCards.length; i++) {
  assert.ok(homeCards[i - 1].date >= homeCards[i].date, 'Homepage posts are not newest-first: ' + homeCards[i].href);
}
console.log('Verified newest-first homepage order for ' + homeCards.length + ' posts.');

// Batch-published OJT chapters must appear newest chapter first on every listing.
const ojtChapter = href => Number(href.match(/^\/posts\/06-ojt\/(\d+)-/)?.[1] ?? 0);
const ojtCards = homeCards.filter(card => card.href.startsWith('/posts/06-ojt/'));
assert.ok(ojtCards.length, 'Missing OJT series');
for (let i = 1; i < ojtCards.length; i++) {
  const previous = ojtCards[i - 1];
  const current = ojtCards[i];
  if (previous.date === current.date) {
    assert.ok(ojtChapter(previous.href) >= ojtChapter(current.href), 'OJT chapter tie-breaker is not descending: ' + current.href);
  }
}
assert.deepEqual(readPostCards('category/06-ojt/index.html'), ojtCards, 'OJT category order differs from homepage');
for (const [tag, expected] of expectedTags) {
  assert.deepEqual(readPostCards(tag.slice(1) + 'index.html'), homeCards.filter(card => expected.has(card.href)), 'Tag listing order differs from homepage: ' + tag);
}
console.log('Verified OJT chapter order and consistent tag listing order.');
