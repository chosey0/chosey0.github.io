import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, readdirSync, writeFileSync, copyFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { marked } from 'marked';
import { escape, indexPage, articlePage } from './ui.mjs';
const here = dirname(fileURLToPath(import.meta.url));
const root = join(here,'..');
const content = join(here,'content');
const assets = join(here,'assets');
const chapterDir = join(content,'posts');
const imageDir = join(content,'images');
const args = process.argv.slice(2);
const write = (path, value) => { mkdirSync(dirname(path),{recursive:true}); writeFileSync(path,value); };
const git = (...argv) => execFileSync('git',argv,{cwd:root,maxBuffer:10*1024*1024});
if (args[0] === '--recover') {
  if (args.length !== 2 || !/^[0-9a-f]{40}$/.test(args[1])) throw Error('Provide the exact historical commit SHA.');
  if (existsSync(content)) throw Error('Private source already exists; refusing to overwrite.');
  const paths = git('ls-tree','-r','--name-only',args[1],'--','src/content/posts/06-ojt','public/images/ojt').toString().trim().split('\n');
  const postPaths=paths.filter(p=>/^src\/content\/posts\/06-ojt\/[\w-]+\.md$/.test(p));
  const imagePaths=paths.filter(p=>/^public\/images\/ojt\/[\w-]+\.svg$/.test(p));
  if(postPaths.length!==11 || imagePaths.length!==19) throw Error('Recovery snapshot is incomplete.');
  for(const p of [...postPaths,...imagePaths]) write(join(content,p.startsWith('src/')?'posts':'images',p.split('/').at(-1)),git('show',args[1]+':'+p));
} else if (args.length) throw Error('Unknown option');
// Private source is passed only to this build step. Never print or commit it.
if(process.env.REQUIRE_REVISED_POST==='1'){
  const source=process.env.OJT_REVISED_POST_01;
  if(!source || !source.trim())throw Error('Required repository secret OJT_REVISED_POST_01 is missing; deployment stopped before replacing the live site.');
  if(Buffer.byteLength(source,'utf8')>48*1024)throw Error('Revised source exceeds allowed size.');
  write(join(chapterDir,'revised-01.md'),source.replace(/^\uFEFF/,'').replace(/\r\n/g,'\n').trimEnd()+'\n');
  delete process.env.OJT_REVISED_POST_01;
}
if(existsSync(assets)) throw Error('Remove or move the old private build directory before regenerating.');
const chapters=readdirSync(chapterDir).filter(x=>/^(?:\d+-[\w-]+|revised-\d+)\.md$/.test(x)).map(name=>{
  const source=readFileSync(join(chapterDir,name),'utf8');
  const match=/^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/.exec(source);
  if(!match)throw Error('Missing metadata: '+name);
  const meta=key=>{const found=match[1].split(/\r?\n/).find(line=>line.startsWith(key+':'));try{return found?JSON.parse(found.slice(key.length+1).trim()):undefined;}catch{throw Error('Invalid private metadata: '+key);}};
  const title=meta('title');
  const id=name.slice(0,-3);
  const series=id.startsWith('revised-')?'revised':'original';
  const number=Number(id.split('-')[series==='revised'?1:0]);
  const label=String(number).padStart(2,'0');
  const description=meta('description'),publishedAt=meta('publishedAt'),updatedAt=meta('updatedAt'),tags=meta('tags');
  if(typeof title!=='string'||!title.startsWith(series==='revised'?'[Splunk OJT #'+number+'] ':'[OJT '+label+'] ')||typeof description!=='string'||!Number.isFinite(Date.parse(publishedAt))||!Array.isArray(tags)||tags.some(t=>typeof t!=='string'))throw Error('Invalid chapter metadata: '+name);
  return {title,id,series,number,label,shortTitle:title.replace(/^\[(?:Splunk OJT #|OJT )\d+\] /,''),description,publishedAt,updatedAt,tags,body:match[2]};
}).sort((a,b)=>b.number-a.number);
if(!chapters.length||new Set(chapters.map(c=>c.series+':'+c.number)).size!==chapters.length)throw Error('Missing or duplicate chapters');
const known=new Set(chapters.map(c=>c.id));
const images=readdirSync(imageDir).filter(x=>/^[\w-]+\.svg$/.test(x));
const imageNames=new Set(images);
for(const c of chapters){
  for(const match of c.body.matchAll(/\]\(\/posts\/06-ojt\/([^/)]+)\/\)/g)) if(!known.has(match[1]))throw Error('Broken chapter link: '+match[1]);
  for(const match of c.body.matchAll(/\]\(\/images\/ojt\/([^/)]+)\)/g)) if(!imageNames.has(match[1]))throw Error('Missing image: '+match[1]);
  // Render Markdown without visitor-controlled HTML or client-side dependencies.
  const toc=[];
  const renderer=new marked.Renderer();
  const baseTable=renderer.table, baseParagraph=renderer.paragraph;
  renderer.html=token=>escape(token.text);
  renderer.heading=function(token){
    const id='section-'+(toc.length+1);
    toc.push({id,depth:token.depth,text:token.text.replace(/`|\*\*/g,'')});
    return '<h'+token.depth+' id="'+id+'">'+this.parser.parseInline(token.tokens)+'</h'+token.depth+'>\n';
  };
  renderer.code=function(token){
    const language=(token.lang||'text').trim().split(/\s+/)[0];
    return '<div class="code-block"><div class="code-label">'+escape(language.toUpperCase())+'</div><pre tabindex="0"><code>'+escape(token.text)+'</code></pre></div>\n';
  };
  renderer.table=function(token){return '<div class="table-scroll" tabindex="0" role="region" aria-label="표">'+baseTable.call(this,token)+'</div>\n';};
  renderer.paragraph=function(token){
    const p=baseParagraph.call(this,token);
    return /^\*\*기본 절차/.test(token.raw)?'<div class="procedure">'+p+'</div>':p;
  };
  let html;try{html=marked.parse(c.body,{renderer});}catch{throw Error('Private Markdown render failed.');}
  write(join(assets,'posts','06-ojt',c.id,'index.html'),articlePage(c,chapters,html,toc));
}
write(join(assets,'category','06-ojt','index.html'),indexPage(chapters,images.length));
mkdirSync(join(assets,'images','ojt'),{recursive:true});
for(const name of images)copyFileSync(join(imageDir,name),join(assets,'images','ojt',name));
console.log('Prepared '+chapters.length+' private chapters and '+images.length+' private SVGs.');
