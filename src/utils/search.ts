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
export async function searchPosts(query: string): Promise<SearchResult[]> {
  const pagefind = await getPagefind();
  const response = await pagefind.search(query);
  return Promise.all(response.results.slice(0, 12).map(result => result.data()));
}
export function plainExcerpt(excerpt: string): string {
  return new DOMParser().parseFromString(excerpt, 'text/html').body.textContent ?? '';
}
