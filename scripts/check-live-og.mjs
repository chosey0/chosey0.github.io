import assert from 'node:assert/strict';
import { expectedCategoryCounts, verifyCategoryNavigation } from './check-category-nav.mjs';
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
  assert.ok(!sitemap.includes('/06-ojt/'), 'Restricted sitemap entry');
  for (const path of ['/category/06-ojt/', '/posts/06-ojt/01-linux-preinstallation/', '/images/ojt/01-os-settings.svg', '/og/posts/06-ojt/01-linux-preinstallation.png']) {
    const response = await fetch(versioned(origin + path), { signal: AbortSignal.timeout(20000), cache: 'no-store' });
    assert.ok([404, 410].includes(response.status), 'Restricted legacy URL still served: ' + path);
  }
  for (const [from, to] of Object.entries(migration.posts)) {
    assert.ok(posts.includes(origin + '/posts/' + to + '/'), 'Missing migrated post: ' + to);
    assert.ok(!posts.includes(origin + '/posts/' + from + '/'), 'Legacy post is still canonical: ' + from);
    const old = await (await get(origin + '/posts/' + from + '/')).text();
    assert.ok(old.includes('/posts/' + to + '/'), 'Missing live redirect: ' + from);
    const response = await get(origin + '/og/posts/' + from + '.png');
    assert.match(response.headers.get('content-type') ?? '', /^image\/png\b/i);
  }
  const expectedCounts = expectedCategoryCounts(posts);
  const manifest = await (await get(origin + '/category-counts.json')).json();
  assert.deepEqual(manifest.counts, expectedCounts, 'Live category counts manifest differs from sitemap');
  if (process.env.GITHUB_SHA) assert.equal(manifest.revision, process.env.GITHUB_SHA, 'Live counts manifest belongs to an older deployment');
  for (const slug of Object.keys(expectedCounts)) {
    const pathname = '/category/' + slug + '/';
    verifyCategoryNavigation(await (await get(origin + pathname)).text(), pathname, expectedCounts);
  }
  console.log('Verified both sidebars across every live category: ' + JSON.stringify(expectedCounts));
  const learningPath = '/category/00-splunk-learning/';
  const learningHtml = await (await get(origin + learningPath)).text();
  const expectedLearning = posts.map(url => new URL(url).pathname).filter(path => path.startsWith('/posts/00-splunk-learning/'));
  assert.doesNotMatch(learningHtml, /\[Splunk\s+\d+\.\d+\]/, 'Unexpected numbered title prefix');
  assert.equal([...learningHtml.matchAll(/<h2[^>]*id="chapter-\d{2}-title"[^>]*>#\d{2}\. /g)].length, 7, 'Live chapter heading format');
  const learningLinks = new Set([...learningHtml.matchAll(/href="(\/posts\/00-splunk-learning\/[^"]+\/)"/g)].map(match => match[1]));
  assert.deepEqual(learningLinks, new Set(expectedLearning), 'Live learning category is missing posts');
  const chapterOne = learningHtml.match(/<section\b[^>]*id="chapter-01"[^>]*>([\s\S]*?)<\/section>/)?.[1];
  assert.ok(chapterOne, 'Missing live chapter 01');
  assert.deepEqual([...chapterOne.matchAll(/href="(\/posts\/00-splunk-learning\/ch01-1-[^"]+\/)"/g)].map(match => match[1]), expectedLearning.filter(path => path.includes('/ch01-1-')).sort(), 'Live chapter 01 articles are missing or out of order');
  console.log('Verified live Splunk Learning category: ' + learningLinks.size + ' published posts');
  const pages = [origin + '/', ...posts];
  const tagResults = new Map();
  for (const page of pages) {
    const html = await (await get(page)).text();
    verifyCategoryNavigation(html, new URL(page).pathname, expectedCounts);
    if (page !== origin + '/') {
      const header = html.match(/<header\b[^>]*class="(?:[^"]*\s)?article-header(?:\s[^"]*)?"[^>]*>([\s\S]*?)<\/header>/)?.[1];
      assert.ok(header, 'Missing article header: ' + page);
      const badges = [...header.matchAll(/<a\b[^>]*class="(?:[^"]*\s)?tag-badge(?:\s[^"]*)?"[^>]*>/g)];
      const hasTags = html.includes('property="article:tag"');
      assert.ok(!hasTags || badges.length, 'Missing live header tag badges: ' + page);
      for (const [badge] of badges) {
        const href = badge.match(/href="(\/tags\/[^"]+\/)"/)?.[1];
        assert.ok(href && /style="--tag-hue:\s*\d+;?"/.test(badge), 'Invalid live tag badge: ' + page);
        const expectedPosts = tagResults.get(href) ?? new Set();
        expectedPosts.add(new URL(page).pathname);
        tagResults.set(href, expectedPosts);
      }
    }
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
  for (const [href, expectedPosts] of tagResults) {
    const html = await (await get(origin + href)).text();
    verifyCategoryNavigation(html, href, expectedCounts);
    const found = new Set([...html.matchAll(/href="(\/posts\/[^"]+\/)"/g)].map(match => match[1]));
    assert.deepEqual(found, expectedPosts, 'Incorrect live tag search results: ' + href);
  }
  console.log('Verified live article header badges and ' + tagResults.size + ' tag result pages.');
}
for (let attempt = 1; ; attempt++) {
  try { await check(); break; }
  catch (error) {
    if (attempt >= 5) throw error;
    console.warn('Live OG check attempt ' + attempt + ': ' + error.message);
    await new Promise(resolve => setTimeout(resolve, 10000));
  }
}
