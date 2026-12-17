import assert from 'node:assert/strict';
import { categories } from '../src/constants/categories.ts';

export function expectedCategoryCounts(postPaths) {
  const counts = Object.fromEntries(categories.map(({ slug }) => [slug, 0]));
  for (const path of postPaths) {
    const slug = new URL(path, 'https://chosey0.github.io').pathname.split('/')[2];
    assert.ok(Object.hasOwn(counts, slug), 'Unknown published category: ' + path);
    counts[slug] += 1;
  }
  return counts;
}

export function verifyCategoryNavigation(html, pathname, expected) {
  const clean = html.replace(/<!--[^]*?-->/g, '');
  const navs = [...clean.matchAll(/<nav\b[^>]*data-category-navigation="(desktop|mobile)"[^>]*>([\s\S]*?)<\/nav>/g)];
  assert.deepEqual(navs.map(match => match[1]).sort(), ['desktop', 'mobile'], 'Missing navigation: ' + pathname);
  const expanded = pathname === '/category/00-splunk-learning/' || pathname.startsWith('/posts/00-splunk-learning/');
  for (const [, id, body] of navs) {
    const rows = [...body.matchAll(/<small\b[^>]*data-category-count="([^"]+)"[^>]*>(\d+)<\/small>/g)];
    assert.equal(rows.length, categories.length, 'Missing category count: ' + pathname + ' ' + id);
    assert.deepEqual(Object.fromEntries(rows.map(match => [match[1], Number(match[2])])), expected, 'Incorrect category counts: ' + pathname + ' ' + id);
    const row = body.match(/<div\b[^>]*class="(?:[^"]*\s)?learning-sidebar-row(?:\s[^"]*)?"[^>]*>([\s\S]*?)<\/div>/)?.[1];
    assert.ok(row, 'Missing learning row: ' + pathname);
    assert.match(row, /<a\b[^>]*href="\/category\/00-splunk-learning\/"[^>]*>[\s\S]*?<\/a>\s*<button\b/, 'Disclosure must follow the category link');
    const button = row.match(/<button\b[^>]*class="(?:[^"]*\s)?learning-sidebar-toggle(?:\s[^"]*)?"[^>]*>/)?.[0];
    assert.ok(button, 'Missing separate disclosure button');
    assert.ok(button.includes('aria-expanded="' + expanded + '"'), 'Unexpected disclosure state: ' + pathname);
    assert.ok(button.includes('aria-controls="' + id + '-learning-chapters"'));
    const list = body.match(/<ul\b[^>]*class="(?:[^"]*\s)?learning-sidebar-chapters(?:\s[^"]*)?"[^>]*>/)?.[0];
    assert.ok(list?.includes('id="' + id + '-learning-chapters"'));
    assert.equal(/\bhidden(?:=""|\s|>)/.test(list), !expanded, 'Unexpected chapter visibility: ' + pathname);
    const links = [...body.matchAll(/href="\/category\/00-splunk-learning\/#chapter-(\d{2})"/g)].map(match => match[1]);
    assert.deepEqual(links, ['01','02','03','04','05','06','07']);
    const labels = [...body.matchAll(/<span[^>]*class="(?:[^"]*\s)?learning-sidebar-number(?:\s[^"]*)?"[^>]*>(#[0-9]{2})<\/span>/g)].map(match => match[1]);
    assert.deepEqual(labels, links.map(number => '#' + number));
  }
}
