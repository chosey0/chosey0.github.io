import type { Pagefind, SearchResult } from '../types/pagefind';
let pending: Promise<Pagefind> | undefined;
function getPagefind(): Promise<Pagefind> {
  const moduleUrl = new URL('/pagefind/pagefind.js', window.location.origin).href;
  pending ??= import(/* @vite-ignore */ moduleUrl).then((module: Pagefind) => module).catch((error: unknown) => {
    pending = undefined;
    throw error;
  });
  return pending;
}
export async function searchPosts(query: string) {
  const pagefind = await getPagefind();
  const response = await pagefind.search(query);
  const results: SearchResult[] = await Promise.all(response.results.slice(0, 12).map(result => result.data()));
  return { results, total: response.results.length };
}
export function plainExcerpt(excerpt: string): string {
  const body = new DOMParser().parseFromString(excerpt, 'text/html').body;
  const firstMatch = body.querySelector('mark')?.textContent;
  const text = body.textContent ?? '';
  // Keep the matched passage in view even with a two-line mobile preview.
  const start = firstMatch ? text.indexOf(firstMatch) - 18 : 0;
  return start > 0 ? '…' + text.slice(start) : text;
}
