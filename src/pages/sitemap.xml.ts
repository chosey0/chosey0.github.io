import type { APIRoute } from 'astro';
import { site } from '../constants/site';
import { groupPosts, postUrl } from '../utils/posts';

const xmlEntities: Record<string, string> = {
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;',
};
const escapeXml = (value: string) => value.replace(/[&<>"']/g, ch => xmlEntities[ch] ?? ch);

export const GET: APIRoute = async () => {
  const groups = await groupPosts();
  const pages: { path: string; lastmod?: string }[] = [
    { path: '/' }, { path: '/about/' },
  ];
  for (const group of groups) {
    if (!group.posts.length) continue;
    pages.push({ path: '/category/' + group.slug + '/' });
    for (const post of group.posts) {
      pages.push({
        path: postUrl(post),
        lastmod: (post.data.updatedAt ?? post.data.publishedAt).toISOString(),
      });
    }
  }
  const body = pages.map(({ path, lastmod }) =>
    '  <url><loc>' + escapeXml(new URL(path, site.url).href) + '</loc>' +
    (lastmod ? '<lastmod>' + escapeXml(lastmod) + '</lastmod>' : '') + '</url>',
  ).join('\n');
  return new Response('<?xml version="1.0" encoding="UTF-8"?>\n' +
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' + body + '\n</urlset>\n',
    { headers: { 'Content-Type': 'application/xml; charset=utf-8' } });
};
