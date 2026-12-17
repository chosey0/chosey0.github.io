import test from 'node:test';
import assert from 'node:assert/strict';
import { indexPage, articlePage, loginPage, chapterUrl } from './ui.mjs';
const chapters=[1,2,3,5,8,9,11].map(n=>({id:String(n).padStart(2,'0')+'-fixture',number:n,label:String(n).padStart(2,'0'),title:'[OJT '+n+'] Fixture',shortTitle:'Fixture '+n,description:'Example <description>',tags:['OJT','SPL'],publishedAt:'2026-12-16T16:10:26+09:00'}));
test('category renders a minimal descending list with a start link',()=>{
  const html=indexPage(chapters,19);
  const cards=[...html.matchAll(/class="chapter-row" href="([^"]+)"/g)].map(m=>m[1]);
  assert.deepEqual(cards,[...chapters].reverse().map(chapterUrl));
  assert.ok(html.includes('href="'+chapterUrl(chapters[0])+'">01부터 학습하기'));
  assert.doesNotMatch(html,/class="(?:sidebar|hero|stats|chapter-card)"/);
  assert.match(html,/data-layout="minimal"/);
  assert.match(html,/Example &lt;description&gt;/);
  assert.match(html,/name="robots" content="noindex,nofollow,noarchive"/);
  assert.doesNotMatch(html,/<script\b|<link[^>]+rel="stylesheet"/);
});
test('article uses a single reading column, collapsible TOC and learning navigation',()=>{
  const c=chapters[2];
  const html=articlePage(c,chapters,'<h2 id="section-1">Sample heading</h2>',[{id:'section-1',text:'Sample heading',depth:2}]);
  assert.match(html,/<details class="toc">/);
  assert.match(html,/data-layout="minimal"/);
  assert.doesNotMatch(html,/class="(?:sidebar|toc-side)"/);
  assert.match(html,/href="#section-1"/);
  assert.match(html,/class="pager"/);
  assert.ok(html.includes(chapterUrl(chapters[1]))&&html.includes(chapterUrl(chapters[3])));
  assert.doesNotMatch(html,/<script\b|<link[^>]+rel="stylesheet"/);
});
test('unauthenticated login exposes no chapter metadata or protected assets',()=>{
  const html=loginPage('test-nonce');
  assert.match(html,/nonce="test-nonce"/);
  assert.match(html,/history\.replaceState/);
  assert.doesNotMatch(html,/Fixture|\/posts\/06-ojt\/|\/images\/ojt\//);
});

test('generic denial document uses a prominent 401 and does not expose routes or scripts',()=>{
  const html=loginPage();
  assert.match(html,/<div class="error-code" aria-label="HTTP 401">401<\/div>/);
  assert.match(html,/<h1>Access denied<\/h1>/);
  assert.match(html,/name="referrer" content="no-referrer"/);
  assert.doesNotMatch(html,/<script\b|\/posts\/06-ojt\/|\/images\/ojt\/|Fixture/);
  assert.match(html,/prefers-color-scheme:dark/);
});

test('revised series starts separately and preserves original learning links',()=>{
  const revised={...chapters[0],id:'revised-01',series:'revised',title:'[Splunk OJT #1] Fixture revised'};
  const all=[...chapters,revised];
  const index=indexPage(all);
  const rows=[...index.matchAll(/class="chapter-row" href="([^"]+)"/g)].map(m=>m[1]);
  assert.deepEqual(rows,[chapterUrl(revised),...chapters.slice().reverse().map(chapterUrl)]);
  assert.ok(index.includes('href="'+chapterUrl(revised)+'">01부터 학습하기'));
  const article=articlePage(revised,all,'<h2 id="section-1">Fixture</h2>',[{id:'section-1',text:'Fixture',depth:2}]);
  assert.ok(article.includes('<h1>[Splunk OJT #1] Fixture revised</h1>'));
  assert.ok(!article.includes(chapterUrl(chapters[1])));
  const original=articlePage(chapters[0],all,'<h2>Fixture</h2>',[]);
  assert.ok(original.includes(chapterUrl(chapters[1])));
  assert.ok(!original.includes(chapterUrl(revised)));
});
