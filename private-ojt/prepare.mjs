import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, readdirSync, writeFileSync, copyFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { marked } from 'marked';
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
if(existsSync(assets)) throw Error('Remove or move the old private build directory before regenerating.');
const escape = s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const chapters=readdirSync(chapterDir).filter(x=>/^\d+-[\w-]+\.md$/.test(x)).sort().reverse().map(name=>{
  const source=readFileSync(join(chapterDir,name),'utf8');
  const match=/^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/.exec(source);
  if(!match)throw Error('Missing metadata: '+name);
  const title=JSON.parse(/^title:\s*(.+)$/m.exec(match[1])[1]);
  const id=name.slice(0,-3);
  return {title,id,body:match[2]};
});
if(!chapters.length)throw Error('No chapters found');
const css=':root{color-scheme:light dark}body{font:16px/1.75 system-ui,sans-serif;max-width:860px;margin:2rem auto;padding:0 1.2rem}h1,h2,h3{line-height:1.35}a{color:#16836a}pre{overflow:auto;padding:1rem;background:#182539;color:#f1f5f9;border-radius:8px}code{overflow-wrap:anywhere}pre code{overflow-wrap:normal}img{max-width:100%;height:auto}table{border-collapse:collapse;display:block;overflow:auto}td,th{padding:.5rem;border:1px solid #8994a2}nav{border-bottom:1px solid #8994a2;padding-bottom:1rem}li{margin:.5rem 0}';
const page=(title,body)=>'<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow,noarchive"><meta name="referrer" content="no-referrer"><title>'+escape(title)+'</title><style>'+css+'</style></head><body><nav><a href="/category/06-ojt/">OJT</a></nav><main><h1>'+escape(title)+'</h1>'+body+'</main></body></html>';
const known=new Set(chapters.map(c=>c.id));
const images=readdirSync(imageDir).filter(x=>/^[\w-]+\.svg$/.test(x));
const imageNames=new Set(images);
for(const c of chapters){
  for(const match of c.body.matchAll(/\]\(\/posts\/06-ojt\/([^/)]+)\/\)/g)) if(!known.has(match[1]))throw Error('Broken chapter link: '+match[1]);
  for(const match of c.body.matchAll(/\]\(\/images\/ojt\/([^/)]+)\)/g)) if(!imageNames.has(match[1]))throw Error('Missing image: '+match[1]);
  // The input is trusted owner-authored Markdown; never accept visitor HTML.
  const renderer = new marked.Renderer();
  renderer.html = token => escape(token.text);
  write(join(assets,'posts','06-ojt',c.id,'index.html'),page(c.title,marked.parse(c.body,{renderer})));
}
write(join(assets,'category','06-ojt','index.html'),page('OJT', '<ol>'+chapters.map(c=>'<li><a href="/posts/06-ojt/'+c.id+'/">'+escape(c.title)+'</a></li>').join('')+'</ol>'));
mkdirSync(join(assets,'images','ojt'),{recursive:true});
for(const name of images)copyFileSync(join(imageDir,name),join(assets,'images','ojt',name));
console.log('Prepared '+chapters.length+' private chapters and '+images.length+' private SVGs.');
