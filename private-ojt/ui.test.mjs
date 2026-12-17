import test from 'node:test';
import assert from 'node:assert/strict';
import { indexPage, articlePage, loginPage, chapterUrl } from './ui.mjs';
const chapters=[1,2,3,5,8,9,11].map(n=>({id:String(n).padStart(2,'0')+'-fixture',number:n,label:String(n).padStart(2,'0'),title:'[OJT '+n+'] Fixture',shortTitle:'Fixture '+n,description:'Example <description>',tags:['OJT','SPL'],publishedAt:'2026-12-16T16:10:26+09:00'}));
test('category renders descending cards and distinct ascending learning navigation',()=>{
  const html=indexPage(chapters,19);
  const cards=[...html.matchAll(/class="chapter-card" href="([^"]+)"/g)].map(m=>m[1]);
  assert.deepEqual(cards,[...chapters].reverse().map(chapterUrl));
  const side=html.match(/<aside class="sidebar"[\s\S]*?<\/aside>/)[0];
  assert.ok(side.indexOf(chapterUrl(chapters[0]))<side.indexOf(chapterUrl(chapters.at(-1))));
  assert.match(html,/Example &lt;description&gt;/);
  assert.match(html,/name="robots" content="noindex,nofollow,noarchive"/);
  assert.doesNotMatch(html,/<script\b|<link[^>]+rel="stylesheet"/);
});
test('article uses active chapter, TOC, learning navigation and no external resources',()=>{
  const c=chapters[2];
  const html=articlePage(c,chapters,'<h2 id="section-1">Sample heading</h2>',[{id:'section-1',text:'Sample heading',depth:2}]);
  assert.match(html,new RegExp('href="'+chapterUrl(c)+'" aria-current="page"'));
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
