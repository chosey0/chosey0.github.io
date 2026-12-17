// Static, server-authenticated training UI. No external fonts, scripts, or analytics.
export const escape = value => String(value).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export const categoryUrl = '/category/06-ojt/';
export const chapterUrl = chapter => '/posts/06-ojt/' + chapter.id + '/';
export const css = `
:root{color-scheme:light dark;--bg:#fff;--text:#242424;--muted:#666;--line:#e5e5e5;--soft:#f6f6f6;--accent:#047857}
@media(prefers-color-scheme:dark){:root{--bg:#141414;--text:#e5e5e5;--muted:#a3a3a3;--line:#353535;--soft:#1e1e1e;--accent:#6ee7b7}}
*{box-sizing:border-box}
html{scroll-padding-top:24px}
body{margin:0;background:var(--bg);color:var(--text);font:16px/1.75 Pretendard,"Noto Sans KR","Malgun Gothic",system-ui,sans-serif;word-break:keep-all;overflow-wrap:anywhere}
a{color:inherit;text-decoration:none}a:hover{color:var(--accent)}a:focus-visible,summary:focus-visible,[tabindex]:focus-visible{outline:2px solid var(--accent);outline-offset:4px}
::selection{background:var(--soft);color:var(--text)}
.skip{position:fixed;top:8px;left:8px;transform:translateY(-200%);background:var(--bg);padding:8px;z-index:10}.skip:focus{transform:none}
.topbar{border-bottom:1px solid var(--line)}
.top-inner{max-width:800px;margin:auto;min-height:60px;padding:0 24px;display:flex;align-items:center;justify-content:space-between;gap:16px}
.brand{font-weight:650;font-size:15px;letter-spacing:-.02em}.brand span{font-weight:400;color:var(--muted);margin-left:8px}
.top-actions{display:flex;align-items:center;gap:18px;font-size:13px;color:var(--muted)}
.main{max-width:800px;margin:0 auto;padding:48px 24px 40px;min-width:0}
h1{font-size:clamp(26px,4vw,34px);font-weight:700;line-height:1.35;letter-spacing:-.035em;margin:0}
.index-head{margin-bottom:30px}.index-head p,.summary{color:var(--muted);font-size:15px;margin:10px 0 0}
.list-meta{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;font-size:13px;color:var(--muted);margin-bottom:6px}.list-meta a{color:var(--accent)}
.chapter-list{list-style:none;padding:0;margin:0;border-top:1px solid var(--line)}
.chapter-row{display:grid;grid-template-columns:29px minmax(0,1fr);gap:14px;padding:17px 0;border-bottom:1px solid var(--line);align-items:baseline}
.chapter-num,.eyebrow{font-family:ui-monospace,Consolas,monospace;font-variant-numeric:tabular-nums;color:var(--muted);font-size:13px}
.chapter-row h2{font-size:17px;line-height:1.45;letter-spacing:-.02em;font-weight:650;margin:0 0 4px}.chapter-row:hover h2{color:var(--accent)}
.chapter-row p{margin:0;font-size:13.5px;color:var(--muted);line-height:1.6}
.back{display:inline-block;font-size:13px;color:var(--muted);margin-bottom:24px}.back:hover{color:var(--accent)}
.article-head{padding-bottom:24px;border-bottom:1px solid var(--line);margin-bottom:24px}.eyebrow{margin:0 0 8px}
.article-meta{display:flex;flex-wrap:wrap;gap:6px 14px;font-size:12px;color:var(--muted);margin:14px 0 0}
.tags{display:flex;flex-wrap:wrap;gap:4px 10px;list-style:none;margin:8px 0 0;padding:0}.tag{font-size:12px;color:var(--muted)}
.toc{margin:0 0 28px;border-bottom:1px solid var(--line);padding-bottom:16px}.toc summary{cursor:pointer;font-size:14px;font-weight:600;color:var(--muted);padding:3px 0}
.toc-list{list-style:none;padding:10px 0 0 16px;margin:0;display:grid;gap:4px}.toc-list a{font-size:13px;color:var(--muted)}.toc-list a:hover{color:var(--accent)}.toc-list .sub{padding-left:16px}
.prose{font-size:16px;line-height:1.8}
.prose h2{margin:2em 0 .65em;font-size:23px;line-height:1.4;letter-spacing:-.025em}.prose>h2:first-child{margin-top:0}
.prose h3{margin:1.65em 0 .6em;font-size:19px;line-height:1.45;letter-spacing:-.02em}.prose h4{font-size:16px}
.prose p{margin:0 0 1.1em}.prose ul,.prose ol{padding-left:1.45em;margin:0 0 1.2em}.prose li{margin:.25em 0}
.prose a{color:var(--accent);text-decoration:underline;text-underline-offset:3px}
.prose code{font:.86em/1.6 ui-monospace,Consolas,monospace;padding:.14em .28em;background:var(--soft);border-radius:3px;word-break:break-all}
.code-block{margin:1.25em 0 1.5em;background:var(--soft);border:1px solid var(--line);border-radius:5px;overflow:hidden}
.code-label{padding:7px 14px 0;font:11px/1.5 ui-monospace,Consolas,monospace;color:var(--muted)}
.prose pre{margin:0;padding:12px 14px;overflow:auto;white-space:pre;tab-size:4;max-width:100%}
.prose pre code{background:none;padding:0;color:var(--text);font-size:13px;word-break:normal;overflow-wrap:normal}
.prose img{display:block;width:auto;max-width:100%;height:auto;margin:20px auto;background:#fff}
.prose .table-scroll{overflow-x:auto;margin:1.2em 0 1.5em}.prose table{width:100%;border-collapse:collapse;font-size:14px;line-height:1.65}
.prose th,.prose td{padding:10px 12px;text-align:left;vertical-align:top;border-bottom:1px solid var(--line)}.prose th{font-weight:650;border-bottom:2px solid var(--line)}
.prose blockquote,.prose .procedure{margin:1.25em 0;padding:5px 0 5px 15px;border-left:2px solid var(--line);color:var(--muted)}
.prose .procedure p,.prose blockquote p:last-child{margin:0}.prose .procedure strong{color:var(--text)}
.prose hr{border:0;border-top:1px solid var(--line);margin:28px 0}
.pager{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:20px;margin:36px 0 0;border-top:1px solid var(--line);padding-top:20px}
.pager a{min-width:0}.pager .next{text-align:right}.pager small{display:block;margin-bottom:4px;font-size:12px;color:var(--muted)}.pager strong{font-size:14px;line-height:1.5;font-weight:600;display:block}
.footer{margin-top:40px;padding-top:14px;border-top:1px solid var(--line);display:flex;justify-content:space-between;gap:12px;font-size:12px;color:var(--muted)}
@media(max-width:600px){.top-inner{padding:0 20px;min-height:54px}.top-actions{gap:10px}.main{padding:30px 20px}.chapter-row{padding:14px 0;gap:9px;grid-template-columns:24px minmax(0,1fr)}.chapter-row h2{font-size:16px}.prose{font-size:15.5px}.prose h2{font-size:21px}.prose h3{font-size:18px}.pager{gap:12px}}
@media print{.topbar,.toc,.pager,.footer,.skip,.back{display:none}.main{max-width:none;padding:0}.prose{font-size:11pt}.prose img,.prose pre,.table-scroll{break-inside:avoid}}
`;

function page(title,body) {
  return '<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow,noarchive"><meta name="referrer" content="no-referrer"><title>'+escape(title)+' | chosey0 OJT</title><style>'+css+'</style></head><body id="top" data-layout="minimal"><a class="skip" href="#main">본문으로 건너뛰기</a><header class="topbar"><div class="top-inner"><a class="brand" href="'+categoryUrl+'">chosey0 <span>/ OJT</span></a><nav class="top-actions" aria-label="사이트 이동"><a href="https://chosey0.github.io/" rel="noreferrer">공개 블로그 ↗</a></nav></div></header><main class="main" id="main">'+body+'<footer class="footer"><span>chosey0</span><a href="#top">맨 위로 ↑</a></footer></main></body></html>';
}
export const seriesOf=c=>c.series||'original';
export const indexOrder=chapters=>[...chapters].sort((a,b)=>(seriesOf(b)==='revised')-(seriesOf(a)==='revised')||b.number-a.number);
export function indexPage(chapters) {
  const sorted=indexOrder(chapters);
  const first=sorted.filter(c=>seriesOf(c)===(sorted.some(c=>seriesOf(c)==='revised')?'revised':'original')).at(-1);
  const rows=sorted.map(c=>'<li><a class="chapter-row" href="'+chapterUrl(c)+'"><span class="chapter-num">'+(seriesOf(c)==='revised'?'#'+c.number:c.label)+'</span><div><h2>'+escape(seriesOf(c)==='revised'?c.title:c.shortTitle)+'</h2><p>'+escape(c.description)+'</p></div></a></li>').join('');
  return page('OJT','<header class="index-head"><h1>Splunk OJT</h1><p>신입 엔지니어 교육 및 학습 기록</p></header><div class="list-meta"><span>게시글 '+chapters.length+'편 · 최신순</span><a href="'+chapterUrl(first)+'">01부터 학습하기 →</a></div><ol class="chapter-list" aria-label="전체 게시글">'+rows+'</ol>');
}
const tags=c=>'<ul class="tags" aria-label="관련 태그">'+c.tags.filter(t=>t!=='OJT').map(t=>'<li class="tag">#'+escape(t)+'</li>').join('')+'</ul>';
const tocList=items=>'<ol class="toc-list">'+items.filter(h=>h.depth<=3).map(h=>'<li'+(h.depth===3?' class="sub"':'')+'><a href="#'+h.id+'">'+escape(h.text)+'</a></li>').join('')+'</ol>';
export function articlePage(chapter,chapters,html,toc) {
  const sorted=chapters.filter(c=>seriesOf(c)===seriesOf(chapter)).sort((a,b)=>a.number-b.number);
  const idx=sorted.findIndex(c=>c.id===chapter.id);
  const prev=sorted[idx-1],next=sorted[idx+1];
  const body='<a class="back" href="'+categoryUrl+'">← OJT 목록</a><header class="article-head"><p class="eyebrow">OJT '+chapter.label+'</p><h1>'+escape(seriesOf(chapter)==='revised'?chapter.title:chapter.shortTitle)+'</h1><p class="summary">'+escape(chapter.description)+'</p><div class="article-meta"><span>발행 <time datetime="'+escape(chapter.publishedAt)+'">'+escape(chapter.publishedAt.slice(0,10))+'</time></span>'+(chapter.updatedAt?'<span>수정 <time datetime="'+escape(chapter.updatedAt)+'">'+escape(chapter.updatedAt.slice(0,10))+'</time></span>':'')+'</div>'+tags(chapter)+'</header>'+(toc.length?'<details class="toc"><summary>목차</summary>'+tocList(toc)+'</details>':'')+'<article class="prose">'+html+'</article><nav class="pager" aria-label="이전 및 다음 학습">'+(prev?'<a href="'+chapterUrl(prev)+'"><small>← 이전 학습 · '+prev.label+'</small><strong>'+escape(prev.shortTitle)+'</strong></a>':'<a href="'+categoryUrl+'"><small>← 교육 과정</small><strong>전체 게시글</strong></a>')+(next?'<a class="next" href="'+chapterUrl(next)+'"><small>다음 학습 · '+next.label+' →</small><strong>'+escape(next.shortTitle)+'</strong></a>':'<a class="next" href="'+categoryUrl+'"><small>교육 과정 →</small><strong>전체 게시글</strong></a>')+'</nav>';
  return page(chapter.title,body);
}

// Minimal error document inspired by GitHub Pages' centered error layout.
export const loginCss = `
:root{color-scheme:light dark;--bg:#f6f8fa;--text:#1f2328;--muted:#59636e;--line:#d1d9e0;--link:#0969da}
@media(prefers-color-scheme:dark){:root{--bg:#0d1117;--text:#e6edf3;--muted:#9198a1;--line:#30363d;--link:#58a6ff}}
*{box-sizing:border-box}
body{margin:0;min-height:100vh;min-height:100dvh;padding:clamp(64px,14vh,126px) 24px 40px;background:var(--bg);color:var(--text);font:16px/1.65 -apple-system,BlinkMacSystemFont,"Segoe UI","Malgun Gothic",system-ui,sans-serif;text-align:center;word-break:keep-all}
.error-page{max-width:600px;margin:0 auto}
.error-code{margin:0 0 18px;font-size:clamp(76px,15vw,112px);line-height:1.1;font-weight:200;letter-spacing:-.065em;font-variant-numeric:tabular-nums}
h1{margin:0 0 16px;font-size:20px;font-weight:600;letter-spacing:-.02em}
p{margin:0 auto 12px;max-width:44ch;color:var(--muted);font-size:15px}
.status{min-height:25px;margin-top:6px;font-size:14px}
.error-links{display:flex;justify-content:center;align-items:center;gap:14px;flex-wrap:wrap;border-top:1px solid var(--line);margin:30px auto 0;padding-top:23px;font-size:13px;color:var(--muted);max-width:390px}
a{color:var(--link);text-decoration:none}a:hover{text-decoration:underline}a:focus-visible{outline:2px solid var(--link);outline-offset:4px}
.brand-link{display:inline-flex;align-items:center;gap:7px;color:var(--muted);font-weight:600}.brand-link span{font:700 17px/1 ui-monospace,Consolas,monospace}
@media(max-width:420px){body{padding-inline:18px}.error-links{gap:10px}}
`;
export function loginPage(nonce) {
  const script = nonce ? '<script nonce="'+escape(nonce)+'">(async()=>{const p=new URLSearchParams(location.hash.slice(1));const t=p.get("token");history.replaceState(null,"",location.pathname);if(!t)return;const s=document.getElementById("status");s.textContent="접근 권한을 확인하는 중입니다…";try{const r=await fetch("/_access",{method:"POST",headers:{"Content-Type":"text/plain"},body:t,credentials:"same-origin",cache:"no-store"});if(r.ok){location.replace("/category/06-ojt/");return;}}catch{}s.textContent="유효하지 않은 링크이거나 접근 권한이 만료되었습니다.";})();</script>' : '';
  return '<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow,noarchive"><meta name="referrer" content="no-referrer"><title>Access denied</title><style>'+loginCss+'</style></head><body><main class="error-page"><div class="error-code" aria-label="HTTP 401">401</div><h1>Access denied</h1><p>이 페이지에 접근할 수 없습니다.</p><p class="status" id="status" role="status" aria-live="polite">제공받은 비밀 링크로 다시 접속해 주세요.</p><footer class="error-links"><a class="brand-link" href="https://chosey0.github.io/" rel="noreferrer"><span aria-hidden="true">&gt;_</span> chosey0</a><span aria-hidden="true">·</span><a href="https://chosey0.github.io/" rel="noreferrer">공개 블로그로 이동</a></footer></main>'+script+'</body></html>';
}
