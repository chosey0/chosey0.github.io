import assert from 'node:assert/strict';
import { expectedCategoryCounts, verifyCategoryNavigation } from './check-category-nav.mjs';
import { readFileSync, existsSync } from 'node:fs';
import { tagUrl, uniqueTags } from '../src/utils/tags.ts';

const read = path => readFileSync(new URL('../dist/' + path, import.meta.url), 'utf8');
const sitemap = read('sitemap.xml');
const postImages = new Set();
const migration = JSON.parse(readFileSync(new URL('../src/constants/category-migration.json', import.meta.url), 'utf8'));

function verifyArticleEmphasis(html, url) {
  const article = html.match(/<article\b[^>]*data-pagefind-body[^>]*>([\s\S]*?)<\/article>/i)?.[1];
  assert.ok(article, 'Missing article content: ' + url);
  // A closing delimiter after punctuation can remain literal before a Korean particle.
  // Check rendered prose only, leaving Markdown examples and wildcard paths alone.
  const prose = article
    .replace(/<(pre|code|script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, '\n')
    .replace(/<[^>]*>/g, '\n');
  const bold = /(?<!\*)\*\*(?![\s*/\\])[^*\n]+(?<![\s/\\])\*\*(?!\*)/;
  const italic = /(?<!\*)\*(?![\s*])[^*\n]*[\p{P}\p{S}]\*(?=\p{Script=Hangul})/u;
  const unrendered = prose.match(bold) ?? prose.match(italic);
  if (unrendered) assert.fail('Unrendered Markdown emphasis at ' + url + ': ' + unrendered[0]);
}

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
    verifyArticleEmphasis(html, url);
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
  const header = html.match(/<header\b[^>]*class="(?:[^"]*\s)?article-header(?:\s[^"]*)?"[^>]*>([\s\S]*?)<\/header>/)?.[1];
  assert.ok(header, 'Missing article header: ' + pathname);
  const articleJson = html.match(/<script[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/)?.[1];
  const labels = uniqueTags(JSON.parse(articleJson).keywords ?? []);
  const tags = links(header, 'tags');
  assert.deepEqual(tags, new Set(labels.map(tagUrl)), 'Incorrect article header tag destinations: ' + pathname);
  const badges = [...header.matchAll(/<a\b[^>]*class="(?:[^"]*\s)?tag-badge(?:\s[^"]*)?"[^>]*>/g)];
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
const readPostCards = path => [...read(path).matchAll(/<article\b[^>]*class="(?:[^"]*\s)?post-card(?:\s[^"]*)?"[^>]*>([\s\S]*?)<\/article>/g)].map(match => {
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

// Restricted content must never enter the public Pages artifact.
for (const path of ['category/06-ojt', 'posts/06-ojt', 'images/ojt', 'og/posts/06-ojt']) {
  assert.ok(!existsSync(new URL('../dist/' + path, import.meta.url)), 'Restricted output: ' + path);
}
for (const path of ['src/content/posts/06-ojt', 'public/images/ojt']) {
  assert.ok(!existsSync(new URL('../' + path, import.meta.url)), 'Restricted source in public build: ' + path);
}
assert.ok(!urls.some(url => /\/06-ojt(?:\/|$)|\/images\/ojt\//.test(url)), 'Restricted sitemap entry');
assert.ok(!homeCards.some(card => card.href.startsWith('/posts/06-ojt/')), 'Restricted homepage entry');
for (const [tag, expected] of expectedTags) {
  assert.deepEqual(readPostCards(tag.slice(1) + 'index.html'), homeCards.filter(card => expected.has(card.href)), 'Tag listing order differs from homepage: ' + tag);
}
console.log('Verified restricted content is excluded from public build paths and listings.');

// The learning category has seven stable, ordered chapter sections, even when empty.
const learningPath = '/category/00-splunk-learning/';
const learningHtml = read(learningPath.slice(1) + 'index.html');
const expectedChapters = ['Splunk Summary', 'Server Configuration & Instance Architecture', 'Data Collection & Parsing', 'Splunk Storage', 'Splunk Configuration', 'SPL', 'Dashboard'];
const actualChapters = [...learningHtml.matchAll(/<h2[^>]*id="chapter-(\d{2})-title"[^>]*>#\d{2}\. ([\s\S]*?)<\/h2>/g)];
assert.deepEqual(actualChapters.map(match => match[1]), expectedChapters.map((_, i) => String(i + 1).padStart(2, '0')));
assert.deepEqual(actualChapters.map(match => match[2].replace(/&amp;/g, '&').trim()), expectedChapters);
for (const [id] of actualChapters.map(match => [match[1]])) {
  assert.ok(learningHtml.includes('href="' + learningPath + '#chapter-' + id + '"'));
  assert.ok(learningHtml.includes('id="chapter-' + id + '"'));
}
assert.ok(read('index.html').includes('href="' + learningPath + '"'), 'Missing learning category navigation');
assert.deepEqual(links(learningHtml, 'posts'), new Set(publishedPaths.filter(path => path.startsWith('/posts/00-splunk-learning/'))));
console.log('Verified all seven Splunk Learning chapters and published learning links.');

// Verify all navigation instances against the same published post collection.
const expectedCounts = expectedCategoryCounts(publishedPaths);
const manifest = JSON.parse(read('category-counts.json'));
assert.deepEqual(manifest.counts, expectedCounts, 'Incorrect category counts manifest');
const sections = [...learningHtml.matchAll(/<section\b[^>]*id="chapter-(\d+)"[^>]*>([\s\S]*?)<\/section>/g)];
assert.equal(sections.length, expectedChapters.length);
const lessons = [];
for (const [, id, content] of sections) {
  const chapterLinks = [...content.matchAll(/href="(\/posts\/00-splunk-learning\/[^"]+\/)"/g)].map(match => match[1]);
  assert.equal(manifest.chapterCounts[Number(id)], chapterLinks.length, 'Incorrect count for chapter ' + id);
  const label = chapterLinks.length ? chapterLinks.length + '편' : '준비 중';
  assert.ok(content.includes('>' + label + '</p>'), 'Missing chapter status: ' + id);
  for (const path of chapterLinks) {
    const html = read(path.slice(1) + 'index.html');
    const selected = [...html.matchAll(/<a\b[^>]*class="(?:[^"]*\s)?learning-sidebar-chapter(?:\s[^"]*)?"[^>]*>/g)]
      .filter(([tag]) => tag.includes('aria-current="location"'));
    assert.equal(selected.length, 2, 'Expected one selected chapter in each menu: ' + path);
    assert.ok(selected.every(([tag]) => tag.includes('#chapter-' + id + '"')), 'Incorrect chapter: ' + path);
  }
  lessons.push(...chapterLinks);
}
assert.equal(lessons.length, expectedCounts['00-splunk-learning']);
assert.equal(learningHtml.match(/class="(?:[^"]*\s)?start-learning(?:\s[^"]*)?"[^>]*href="([^"]+)"/)?.[1], lessons[0]);
console.log('Verified lesson entry point, chapter counts and selected navigation links.');
const categoryPages = Object.keys(expectedCounts).map(slug => '/category/' + slug + '/');
const navPages = new Set(['/', '/about/', ...categoryPages, ...urls.map(url => new URL(url).pathname), ...expectedTags.keys()]);
for (const pathname of navPages) verifyCategoryNavigation(read(pathname.slice(1) + 'index.html'), pathname, expectedCounts);
console.log('Verified both sidebars on ' + navPages.size + ' pages: ' + JSON.stringify(expectedCounts));

// Chapter 01 must list its published articles immediately in learning order.
const chapterOne = learningHtml.match(/<section\b[^>]*id="chapter-01"[^>]*>([\s\S]*?)<\/section>/)?.[1];
assert.ok(chapterOne, 'Missing chapter 01');
const chapterOneLinks = [...chapterOne.matchAll(/href="(\/posts\/00-splunk-learning\/ch01-1-[^"]+\/)"/g)].map(match => match[1]);
const expectedChapterOne = publishedPaths.filter(path => /\/posts\/00-splunk-learning\/ch01-1-/.test(path)).sort();
assert.deepEqual(chapterOneLinks, expectedChapterOne, 'Chapter 01 posts missing or out of order');
assert.ok(!/class="(?:[^"]*\s)?learning-chapter-nav(?:\s[^"]*)?"/.test(learningHtml), 'Duplicate chapter navigation');
console.log('Verified immediate Chapter 01 post listing.');

// Learning titles and in-series link labels do not carry numbered Splunk prefixes.
for (const path of publishedPaths.filter(path => path.startsWith('/posts/00-splunk-learning/'))) {
  const html = read(path.slice(1) + 'index.html');
  const heading = html.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/)?.[1];
  assert.ok(heading, 'Missing learning article title: ' + path);
  assert.doesNotMatch(heading, /\[Splunk\s+\d+\.\d+\]/, path);
}
assert.doesNotMatch(learningHtml, /\[Splunk\s+\d+\.\d+\]/);
